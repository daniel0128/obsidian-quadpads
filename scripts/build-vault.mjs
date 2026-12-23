#!/usr/bin/env node
/**
 * 把插件打包成一个可直接打开的 Vault（B 方案）。
 *
 *   node scripts/build-vault.mjs [输出目录] [--name 库名] [--bare] [--no-build]
 *
 * 选项：
 *   --name <名称>  库目录名，默认 QuadPads-Vault
 *   --bare         空库：只建目录结构，不写示例项目和收件箱说明
 *   --no-build     跳过 npm run build，直接用现有产物
 *
 * 产物结构：
 *   <out>/<name>/
 *     .obsidian/plugins/quadpads-full/{main.js,manifest.json,styles.css}
 *     .obsidian/community-plugins.json   已启用 quadpads-full
 *     00-工作台/…  05-随手记/  10-收件箱/  20-项目/  90-模板/
 *     README.md
 */
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const skipBuild = args.includes("--no-build");
const bare = args.includes("--bare");

const nameIdx = args.indexOf("--name");
const vaultName =
	nameIdx >= 0 && args[nameIdx + 1] && !args[nameIdx + 1].startsWith("--")
		? args[nameIdx + 1]
		: "QuadPads-Vault";

// 位置参数：排除 --name 的值
const positional = args.filter(
	(a, i) => !a.startsWith("--") && !(nameIdx >= 0 && i === nameIdx + 1)
);
const outRoot = path.resolve(positional[0] ?? path.join(root, "dist"));
const vault = path.join(outRoot, vaultName);

const manifest = JSON.parse(
	fs.readFileSync(path.join(root, "manifest.json"), "utf8")
);
const pluginId = manifest.id;

function log(msg) {
	process.stdout.write(msg + "\n");
}

function write(file, content) {
	fs.mkdirSync(path.dirname(file), { recursive: true });
	fs.writeFileSync(file, content, "utf8");
}

// ---------- 1. 构建插件 ----------
if (!skipBuild) {
	log("→ 构建插件 …");
	execSync("npm run build", { cwd: root, stdio: "inherit" });
}

for (const f of ["main.js", "manifest.json", "styles.css"]) {
	const p = path.join(root, f);
	if (!fs.existsSync(p)) {
		console.error(`✗ 缺少 ${f}，先跑 npm run build`);
		process.exit(1);
	}
}

// ---------- 2. 清空并重建输出 ----------
log(`→ 生成 Vault：${vault}`);

// 安全闸：只允许覆盖「本脚本生成的库」或空目录，绝不删掉用户已有数据
if (fs.existsSync(vault)) {
	const marker = path.join(vault, ".obsidian", "plugins", pluginId, "manifest.json");
	const entries = fs.readdirSync(vault);
	if (entries.length > 0 && !fs.existsSync(marker)) {
		console.error(
			`✗ 目标目录已存在且不是本脚本生成的库，拒绝覆盖：\n  ${vault}\n` +
				"  换一个 --name，或先手动移走这个目录。"
		);
		process.exit(1);
	}
	if (entries.length > 0) log("  （检测到旧的生成结果，覆盖重建）");
}
fs.rmSync(vault, { recursive: true, force: true });
fs.mkdirSync(vault, { recursive: true });

// ---------- 3. 装入插件 ----------
const pluginDir = path.join(vault, ".obsidian", "plugins", pluginId);
fs.mkdirSync(pluginDir, { recursive: true });
for (const f of ["main.js", "manifest.json", "styles.css"]) {
	fs.copyFileSync(path.join(root, f), path.join(pluginDir, f));
}

// ---------- 4. Obsidian 配置 ----------
write(
	path.join(vault, ".obsidian", "community-plugins.json"),
	JSON.stringify([pluginId], null, 2) + "\n"
);

write(
	path.join(vault, ".obsidian", "app.json"),
	JSON.stringify(
		{
			attachmentFolderPath: "99-附件",
			newFileLocation: "folder",
			newFileFolderPath: "10-收件箱",
			useMarkdownLinks: false,
			showFrontmatter: true,
		},
		null,
		2
	) + "\n"
);

write(
	path.join(vault, ".obsidian", "appearance.json"),
	JSON.stringify({ baseFontSize: 16 }, null, 2) + "\n"
);

// ---------- 5. 目录结构 ----------
const folders = ["00-工作台", "05-随手记", "10-收件箱", "20-项目", "90-模板", "99-附件"];
for (const f of folders) {
	fs.mkdirSync(path.join(vault, f), { recursive: true });
}

// ---------- 6. 示例笔记 ----------
const sample = (title, quadrant, desc) => `---
title: ${JSON.stringify(title)}
desc: ${JSON.stringify(desc)}
quadrant: ${JSON.stringify(quadrant)}
status: 待启动
tags:
  - 项目
---

${desc}
`;

const samples = [
	["示例：周五前交季度复盘", "重要且紧急", "已经拖了两周，再不做就来不及了。"],
	["示例：把工作台整理成插件", "重要不紧急", "不急，但这是长期最有价值的一件事。"],
	["示例：回复非必要的群消息", "紧急不重要", "别人催得很紧，其实可以批量处理。"],
	["示例：刷一遍推荐流", "不重要不紧急", "纯粹消磨时间，可以直接删掉。"],
];

if (bare) {
	log("  （--bare：跳过示例项目，生成空库）");
} else {
	for (const [title, quadrant, desc] of samples) {
		write(
			path.join(vault, "20-项目", `${title}.md`),
			sample(title, quadrant, desc)
		);
	}

	write(
		path.join(vault, "10-收件箱", "收件箱.md"),
		`# 收件箱

随手记保存为笔记时，默认落在这里。每天清一次。
`
	);
}

write(
	path.join(vault, "00-工作台", "上手指南.md"),
	`# QuadPads Full 上手指南

## 两个视图

- **四象限**：左侧栏的网格图标，或命令面板搜「四象限」。
- **随手记**：左侧栏的笔记本图标，或命令面板搜「随手记」。

两个模块互相独立。设置 → 第三方插件 → QuadPads Full → **模块**，可以单独关掉任意一个，
关掉后对应的图标和视图立即消失，数据原样保留。

## 嵌进笔记正文

不想占侧栏的话，直接在笔记里写代码块：

    \`\`\`quadpads-quadrant
    \`\`\`

    \`\`\`quadpads-pad
    \`\`\`

四象限代码块内容留空即可。随手记代码块的内容由 QuadPads 接管，用来存没记完的草稿，别手写。
实时预览和阅读视图都能渲染。侧栏和正文读的是同一份数据，任一边改动另一边立刻刷新。

## 四象限

- **拖**：按住卡片拖到另一个象限，松手即改写笔记的 \`quadrant\` 字段。
- **点**：点卡片标题打开笔记。
- **删**：点右上角 \`×\` → 变红「确认删除？」→ 再点一次。走回收站，可恢复。
- **加**：用视图底部的表单。标题回车添加，描述 Ctrl+Enter 添加。
- 拖到底部「未分类」区会清空 \`quadrant\` 字段。

## 随手记

- 点「+」展开输入区。题目回车记录，详情 Ctrl+Enter 记录，Esc 取消。
- **不点「记录」不会产生任何文件**。嵌在正文里用时，草稿存在那篇笔记的代码块里，切走、关标签页、
  重启都不丢；侧栏里的草稿只在内存，关掉面板就没了。
- 鼠标移到卡片上，点内容右侧的 \`✎\`（没有详情时在标题行）可改题目和详情，其余 frontmatter 保留，文件名不动。
- 详情超过 4 行会折叠，点一下内容展开，再点收起。
- 「保存为笔记」把卡片转成正式笔记并归到选定目录，不额外写象限或项目字段。
- 「删除」两步确认，走回收站；确认期间编辑图标和「保存为笔记」会收起来。

## 目录约定

| 目录 | 用途 |
| --- | --- |
| \`00-工作台\` | 本指南 |
| \`05-随手记\` | 随手记卡片，插件自动维护，别手改 |
| \`10-收件箱\` | 随手记的默认归档地 |
| \`20-项目\` | 四象限读取的项目笔记 |
| \`90-模板\` / \`99-附件\` | 预留 |

## 设置

设置 → 第三方插件 → QuadPads Full。所有文件夹路径、象限取值、frontmatter 字段名都可改。
改完目录名记得同步改这里的设置项。
`
);

// 根目录 README 只在示例库里生成；空库不放，避免污染个人库根目录
if (!bare) {
	write(
		path.join(vault, "README.md"),
		`# QuadPads Vault

这是一个装好 QuadPads Full 插件的示例库，用来快速试用。

## 怎么用

1. 打开 Obsidian → **打开其他库** → 选中这个文件夹。
2. 弹出「是否信任此库的作者」时选**信任**（插件已随库附带）。
3. 左侧栏会出现两个图标：网格（四象限）、笔记本（随手记）。

如果插件没自动启用：设置 → 第三方插件 → 关闭「安全模式」→ 在已安装插件里打开 QuadPads Full。

## 里面有什么

| 目录 | 内容 |
| --- | --- |
| \`00-工作台\` | 上手指南 |
| \`05-随手记\` | 随手记卡片（自动维护，别手改） |
| \`10-收件箱\` | 随手记的默认归档地 |
| \`20-项目\` | 四象限读取的项目笔记，含 4 条示例 |
| \`90-模板\` / \`99-附件\` | 预留 |

示例项目可以直接删掉。

插件本体在 \`.obsidian/plugins/${pluginId}/\`，版本 ${manifest.version}。
`
	);
}

// ---------- 7. 报告 ----------
const count = (dir) =>
	fs.existsSync(dir)
		? fs.readdirSync(dir, { withFileTypes: true }).length
		: 0;

log("");
log("✓ 完成");
log(`  插件      ${pluginId}@${manifest.version}`);
log(`  模式      ${bare ? "空库（--bare）" : "示例库"}`);
log(`  目录      ${folders.length} 个`);
log(`  项目笔记  ${count(path.join(vault, "20-项目"))} 条`);
log(`  路径      ${vault}`);
log("");
log("用 Obsidian「打开其他库」选中上面的路径即可。");
