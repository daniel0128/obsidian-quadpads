#!/usr/bin/env node
/**
 * 把三套构建产物投递到三个卫星发布仓库，并创建同版本 GitHub Release。
 * 由 .github/workflows/release.yml 调用；本地执行需已登录 gh 且有 repo scope。
 *
 *   node scripts/deploy-downstream.mjs [--repo-owner daniel0128] [--dry-run]
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const ownerIdx = args.indexOf("--repo-owner");
const owner =
	ownerIdx >= 0 && args[ownerIdx + 1] ? args[ownerIdx + 1] : "daniel0128";
const dryRun = args.includes("--dry-run");

const variants = JSON.parse(
	fs.readFileSync(path.join(root, "variants.json"), "utf8")
);
const manifest = JSON.parse(
	fs.readFileSync(path.join(root, "manifest.json"), "utf8")
);
const versions = fs.readFileSync(path.join(root, "versions.json"), "utf8");
const license = fs.readFileSync(path.join(root, "LICENSE"), "utf8");
const version = manifest.version;
const branch = "main";

function gh(argsList, cwd = root) {
	return execFileSync("gh", argsList, {
		cwd,
		encoding: "utf8",
		stdio: ["ignore", "pipe", "pipe"],
	}).trim();
}

function api(endpoint, method, body) {
	const cmd = ["api", endpoint, "-X", method];
	if (body) cmd.push("--input", "-");
	if (dryRun) {
		console.log(`  [dry-run] gh ${cmd.join(" ")}`);
		return {};
	}
	return JSON.parse(
		execFileSync("gh", cmd, {
			input: body ? JSON.stringify(body) : undefined,
			encoding: "utf8",
			stdio: ["pipe", "pipe", "pipe"],
		})
	);
}

function putFile(repo, filePath, content, message) {
	const encoded = Buffer.from(content, "utf8").toString("base64");
	let sha;
	try {
		const existing = api(
			`/repos/${repo}/contents/${filePath}?ref=${branch}`,
			"GET"
		);
		sha = existing.sha;
	} catch {
		// 文件不存在，新建
	}
	const body = { message, content: encoded, branch };
	if (sha) body.sha = sha;
	api(`/repos/${repo}/contents/${filePath}`, "PUT", body);
}

function satelliteReadme(def) {
	const repo = `obsidian-${def.id}`;
	return `# ${def.name}

Release mirror of [${owner}/obsidian-quadpads](https://github.com/${owner}/obsidian-quadpads).
Plugin id: \`${def.id}\`. Version: \`${version}\`.

## Install

- BRAT: add \`${owner}/${repo}\`
- Manual: download \`main.js\`, \`manifest.json\`, \`styles.css\` from the latest release into \`.obsidian/plugins/${def.id}/\`

See the [main repository](https://github.com/${owner}/obsidian-quadpads) for documentation and source code.
`;
}

for (const def of Object.values(variants)) {
	const repo = `${owner}/obsidian-${def.id}`;
	const dir = path.join(root, "dist", "variants", def.id);
	console.log(`→ ${repo}@${version}`);

	for (const f of ["main.js", "manifest.json", "styles.css"]) {
		if (!fs.existsSync(path.join(dir, f))) {
			console.error(`  ✗ 缺少 ${dir}/${f}，先跑 npm run build`);
			process.exit(1);
		}
	}

	if (dryRun) {
		console.log("  [dry-run] 跳过远端写入与 release 创建");
		continue;
	}

	// 校验仓库存在（不自动建仓）
	try {
		gh(["repo", "view", repo, "--json", "name"]);
	} catch {
		console.error(`  ✗ 仓库不存在：${repo}（请先用 gh repo create 建空公开仓）`);
		process.exit(1);
	}

	const msg = `chore: release ${def.name} ${version}`;
	putFile(repo, "README.md", satelliteReadme(def), msg);
	putFile(repo, "LICENSE", license, msg);
	putFile(
		repo,
		"manifest.json",
		fs.readFileSync(path.join(dir, "manifest.json"), "utf8"),
		msg
	);
	putFile(repo, "versions.json", versions, msg);

	try {
		gh(["release", "view", version, "--repo", repo]);
		console.log(`  · release ${version} 已存在，跳过`);
	} catch {
		gh(
			[
				"release",
				"create",
				version,
				"--repo",
				repo,
				"--title",
				`${def.name} ${version}`,
				"--generate-notes",
				"main.js",
				"manifest.json",
				"styles.css",
			],
			dir
		);
		console.log(`  ✓ release ${version} 已发布`);
	}
}
