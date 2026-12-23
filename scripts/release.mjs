#!/usr/bin/env node
/**
 * 发布前检查：校验三套变体的 manifest / versions 一致性，构建所有产物。
 *
 *   node scripts/release.mjs
 */
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const manifest = JSON.parse(
	fs.readFileSync(path.join(root, "manifest.json"), "utf8")
);
const variants = JSON.parse(
	fs.readFileSync(path.join(root, "variants.json"), "utf8")
);
const versions = JSON.parse(
	fs.readFileSync(path.join(root, "versions.json"), "utf8")
);
const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));

const problems = [];

function checkManifest(m, label) {
	const p = [];
	if (!/^\d+\.\d+\.\d+$/.test(m.version)) p.push(`${label}: version 不是 x.y.z`);
	if (m.id.includes("obsidian")) p.push(`${label}: id 含 obsidian`);
	if (m.id.endsWith("plugin")) p.push(`${label}: id 以 plugin 结尾`);
	if (!/^[a-z0-9-]+$/.test(m.id)) p.push(`${label}: id 含非法字符`);
	if (/obsidian/i.test(m.name) || /plugin/i.test(m.name)) p.push(`${label}: name 违规`);
	if (/obsidian/i.test(m.description)) p.push(`${label}: description 含 Obsidian`);
	if (!/[.!?]$/.test(m.description)) p.push(`${label}: description 需以标点结尾`);
	if (m.description.length > 250) p.push(`${label}: description 超 250 字符`);
	if (/this (is a )?plugin/i.test(m.description)) p.push(`${label}: description 以 This plugin 开头`);
	if (m.version !== pkg.version) p.push(`${label}: 与 package.json 版本不一致`);
	if (versions[m.version] !== m.minAppVersion) p.push(`${label}: versions.json 映射不一致`);
	if (m.isDesktopOnly !== true) p.push(`${label}: isDesktopOnly 必须为 true`);
	return p;
}

problems.push(...checkManifest(manifest, "manifest.json"));
for (const [key, def] of Object.entries(variants)) {
	problems.push(
		...checkManifest(
			{
				...manifest,
				id: def.id,
				name: def.name,
				description: def.description,
			},
			`variants.${key}`
		)
	);
}
for (const f of ["README.md", "LICENSE", "variants.json"]) {
	if (!fs.existsSync(path.join(root, f))) problems.push(`缺少 ${f}`);
}

if (problems.length) {
	console.error("✗ 发布前检查未通过：");
	for (const p of problems) console.error("  - " + p);
	process.exit(1);
}

console.log("✓ manifest / variants / versions 检查通过");
console.log("→ 构建三套产物 …");
execSync("npm run build", { cwd: root, stdio: "inherit" });

console.log("");
console.log(`✓ 全部通过。tag ${manifest.version} 推送后，release.yml 会投递到三个卫星仓：`);
for (const def of Object.values(variants)) {
	const dir = path.join(root, "dist", "variants", def.id);
	const sizes = ["main.js", "manifest.json", "styles.css"]
		.map((f) => `${f} ${(fs.statSync(path.join(dir, f)).size / 1024).toFixed(1)} KB`)
		.join(" / ");
	console.log(`  daniel0128/obsidian-${def.id}  (${sizes})`);
}
