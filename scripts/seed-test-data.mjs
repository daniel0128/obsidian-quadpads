#!/usr/bin/env node
/**
 * 阶段 1 固定测试数据脚本（幂等，只写 TEST- 前缀文件）。
 *
 *   node scripts/seed-test-data.mjs <vault-path> --profile pad|quadrant|combo
 *
 * 仅在含 .obsidian 目录的库里生成，绝不覆盖已有文件。
 */
import fs from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const target = args.find((a) => !a.startsWith("--"));
const idx = args.indexOf("--profile");
const profile = idx >= 0 ? args[idx + 1] : "combo";

if (!target || !["pad", "quadrant", "combo"].includes(profile)) {
	console.error(
		"用法: node scripts/seed-test-data.mjs <vault-path> --profile pad|quadrant|combo"
	);
	process.exit(1);
}

const vault = path.resolve(target);
if (!fs.existsSync(path.join(vault, ".obsidian"))) {
	console.error(`✗ 不是 Obsidian 库（缺少 .obsidian）：${vault}`);
	process.exit(1);
}

const yq = (s) => String(s).replace(/\\/g, "\\\\").replace(/"/g, '\\"');
const pad2 = (n) => String(n).padStart(2, "0");
const stamp = (i) =>
	`2026-12-23 ${pad2(9 + Math.floor(i / 60))}:${pad2(i % 60)}:${pad2(i % 60)}`;

let created = 0;
let skipped = 0;

function writeIfAbsent(dir, name, content) {
	fs.mkdirSync(path.join(vault, dir), { recursive: true });
	const file = path.join(vault, dir, name);
	if (fs.existsSync(file)) {
		skipped++;
		return;
	}
	fs.writeFileSync(file, content, "utf8");
	created++;
}

const specials = [
	'含"引号"和\\反斜杠',
	"冒号: 分号; 逗号, 括号()",
	"中文 + English + 123 + 🚀✨",
	"路径 / a/b | <tag> & #hash",
];
const quads = ["重要且紧急", "重要不紧急", "紧急不重要", "不重要不紧急"];
const longDetail = "这是一段用于测试折叠与滚动的超长详情。".repeat(160);

function seedPad(count) {
	for (let i = 0; i < count; i++) {
		const title =
			i === 0
				? "TEST-超长详情卡片"
				: i === 1
					? "TEST-特殊字符 " + specials[i % specials.length]
					: `TEST-随手记-${pad2(i)}-` + specials[i % specials.length];
		const detail =
			i === 0
				? longDetail
				: i === 2
					? "首行\r\n第二行\r\n第三行（CRLF）"
					: i % 7 === 0
						? ""
						: ["单行详情", "多行详情\n第二行\n第三行\n第四行\n第五行（测试折叠）"][i % 2];
		const content =
			"---\ntitle: " +
			yq(title) +
			"\ncreated: " +
			yq(stamp(i)) +
			"\n---\n\n" +
			detail +
			"\n";
		writeIfAbsent("05-随手记", `随手记-TEST-${pad2(i)}.md`, content);
	}
	// 无 frontmatter 裸文件
	writeIfAbsent(
		"05-随手记",
		"TEST-无frontmatter裸文件.md",
		"这是一条没有 frontmatter 的随手记，用于测试标题回退与编辑。\n"
	);
}

function seedQuadrant(count) {
	for (let i = 0; i < count; i++) {
		const q = i >= count - 5 ? "写错的象限值" : quads[i % 4];
		const title =
			i === 0
				? "TEST-超长描述条目"
				: `TEST-项目-${pad2(i)}-` + specials[i % specials.length];
		const desc = i === 0 ? longDetail.slice(0, 400) : `描述 ${i} · ${specials[i % specials.length]}`;
		const content =
			"---\ntitle: " +
			yq(title) +
			"\ndesc: " +
			yq(desc) +
			"\nquadrant: " +
			yq(q) +
			"\nstatus: 待启动\ndue: 2026-12-" +
			pad2(24 + (i % 6)) +
			"\ntags:\n  - 项目\n---\n\n" +
			desc +
			"\n";
		writeIfAbsent("20-项目", `TEST-项目-${pad2(i)}.md`, content);
	}
	// 缺 quadrant 字段
	writeIfAbsent(
		"20-项目",
		"TEST-缺象限字段.md",
		"---\ntitle: \"TEST-缺象限字段\"\ndesc: \"应落入未分类区\"\n---\n\n没有 quadrant 字段。\n"
	);
}

if (profile === "pad" || profile === "combo") seedPad(200);
if (profile === "quadrant" || profile === "combo") seedQuadrant(100);

console.log(`✓ ${profile} 测试数据完成：新建 ${created} 个，跳过 ${skipped} 个（幂等）`);
console.log(`  库：${vault}`);
