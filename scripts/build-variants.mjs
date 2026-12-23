#!/usr/bin/env node
/**
 * 一次构建三套发布产物（全量 / 四象限 / 随手记）。
 *
 *   node scripts/build-variants.mjs
 *
 * 输出：
 *   dist/variants/quadpads-full/{main.js,manifest.json,styles.css}
 *   dist/variants/quadpads-quadrant/{main.js,manifest.json,styles.css}
 *   dist/variants/quadpads-pad/{main.js,manifest.json,styles.css}
 *
 * 同时把 full 变体复制到仓库根目录的 main.js / manifest.json / styles.css，
 * 保持 npm run build、示例库脚本与本地开发路径不变。
 */
import esbuild from "esbuild";
import fs from "node:fs";
import path from "node:path";
import builtins from "builtin-modules";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const variants = JSON.parse(fs.readFileSync(path.join(root, "variants.json"), "utf8"));
const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
const versions = JSON.parse(fs.readFileSync(path.join(root, "versions.json"), "utf8"));
const baseManifest = JSON.parse(
	fs.readFileSync(path.join(root, "manifest.json"), "utf8")
);

const external = [
	"obsidian",
	"electron",
	"@codemirror/autocomplete",
	"@codemirror/collab",
	"@codemirror/commands",
	"@codemirror/language",
	"@codemirror/lint",
	"@codemirror/search",
	"@codemirror/state",
	"@codemirror/view",
	"@lezer/common",
	"@lezer/highlight",
	"@lezer/lr",
	...builtins,
];

const banner = `/*
${pkg.name} - workbench building blocks for your vault.
Source: https://github.com/daniel0128/obsidian-quadpads
*/`;

function checkManifest(m) {
	const problems = [];
	if (!/^\d+\.\d+\.\d+$/.test(m.version)) problems.push("version 格式错误");
	if (m.id.includes("obsidian")) problems.push("id 含 obsidian");
	if (m.id.endsWith("plugin")) problems.push("id 以 plugin 结尾");
	if (!/^[a-z0-9-]+$/.test(m.id)) problems.push("id 含非法字符");
	if (/obsidian/i.test(m.name) || /plugin/i.test(m.name)) problems.push("name 违规");
	if (/obsidian/i.test(m.description)) problems.push("description 含 Obsidian");
	if (m.description.length > 250) problems.push("description 超过 250 字符");
	if (!/[.!?]$/.test(m.description)) problems.push("description 缺结尾标点");
	if (/this (is a )?plugin/i.test(m.description)) problems.push("description 以 This plugin 开头");
	if (m.version !== pkg.version) problems.push("与 package.json 版本不一致");
	if (versions[m.version] !== m.minAppVersion) problems.push("versions.json 映射不一致");
	if (m.isDesktopOnly !== true) problems.push("isDesktopOnly 必须为 true");
	return problems;
}

const outRoot = path.join(root, "dist", "variants");
fs.rmSync(outRoot, { recursive: true, force: true });
fs.mkdirSync(outRoot, { recursive: true });

const styles = fs.readFileSync(path.join(root, "styles.css"), "utf8");
const forbidden = ["innerHTML", "fetch(", "dv.app", "app.plugins.plugins.dataview"];

let failed = false;
for (const [key, def] of Object.entries(variants)) {
	const manifest = {
		id: def.id,
		name: def.name,
		version: baseManifest.version,
		minAppVersion: baseManifest.minAppVersion,
		description: def.description,
		author: baseManifest.author,
		isDesktopOnly: true,
	};
	const problems = checkManifest(manifest);
	if (problems.length) {
		console.error(`✗ ${key} manifest 检查失败：`, problems);
		failed = true;
		continue;
	}

	const dir = path.join(outRoot, def.id);
	fs.mkdirSync(dir, { recursive: true });
	const outfile = path.join(dir, "main.js");

	await esbuild.build({
		banner: { js: banner },
		define: {
			__QUADPADS_VARIANT__: JSON.stringify(key),
			__QUADPADS_HAS_QUADRANT__: String(def.modules.includes("quadrant")),
			__QUADPADS_HAS_PAD__: String(def.modules.includes("pad")),
		},
		entryPoints: [path.join(root, "src", "main.ts")],
		bundle: true,
		external,
		format: "cjs",
		target: "es2018",
		logLevel: "warning",
		treeShaking: true,
		minify: true,
		outfile,
	});

	const code = fs.readFileSync(outfile, "utf8");
	for (const bad of forbidden) {
		if (code.includes(bad)) {
			console.error(`✗ ${key} main.js 含禁止调用：${bad}`);
			failed = true;
		}
	}

	fs.writeFileSync(
		path.join(dir, "manifest.json"),
		JSON.stringify(manifest, null, 2) + "\n",
		"utf8"
	);
	fs.writeFileSync(path.join(dir, "styles.css"), styles, "utf8");

	console.log(
		`✓ ${def.id.padEnd(20)} ${(Buffer.byteLength(code) / 1024).toFixed(1)} KB  modules=${def.modules.join("+")}`
	);
}

if (failed) process.exit(1);

// 同步全量包到根目录，供示例库脚本与本地开发使用
const fullDir = path.join(outRoot, variants.full.id);
for (const f of ["main.js", "manifest.json", "styles.css"]) {
	fs.copyFileSync(path.join(fullDir, f), path.join(root, f));
}
console.log("→ 已同步 full 变体到仓库根目录（main.js / manifest.json / styles.css）");
