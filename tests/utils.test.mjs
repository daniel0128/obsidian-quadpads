import assert from "node:assert/strict";
import { test } from "node:test";
import {
	yq,
	unq,
	safeName,
	parseNote,
	rebuildNote,
	splitList,
	moduleEnabled,
	DEFAULT_SETTINGS,
	pad2,
	stamp,
	fileStamp,
	uniquePath,
	listTopFolders,
	isFile,
	isFolder,
} from "./.utils.bundle.mjs";

test("yq 转义引号和反斜杠", () => {
	assert.equal(yq('a"b'), '"a\\"b"');
	assert.equal(yq("a\\b"), '"a\\\\b"');
});

test("unq 还原引号", () => {
	assert.equal(unq('"a\\"b"'), 'a"b');
	assert.equal(unq("'plain'"), "plain");
	assert.equal(unq("bare"), "bare");
});

test("safeName 去掉非法字符并截断", () => {
	assert.equal(safeName("a/b:c*d?"), "a-b-c-d-");
	assert.equal(safeName("  "), "untitled");
	assert.equal(safeName("x".repeat(100)).length, 60);
	assert.equal(safeName("a#b^c[d]e"), "a-b-c-d-e");
});

test("parseNote 解析 frontmatter 和正文", () => {
	const r = parseNote(
		'---\ntitle: "题目"\ncreated: "2026-12-22 01:01"\n---\n\n正文\n第二行'
	);
	assert.equal(r.title, "题目");
	assert.equal(r.created, "2026-12-22 01:01");
	assert.equal(r.body, "正文\n第二行");
	assert.equal(r.hasFrontmatter, true);
});

test("parseNote 处理无 frontmatter 的裸文件", () => {
	const r = parseNote("裸文本");
	assert.equal(r.title, "");
	assert.equal(r.body, "裸文本");
	assert.equal(r.hasFrontmatter, false);
});

test("parseNote 容忍 CRLF", () => {
	const r = parseNote('---\r\ntitle: "题目"\r\n---\r\n\r\n正文');
	assert.equal(r.title, "题目");
	assert.equal(r.body, "正文");
});

test("rebuildNote 只改 title 和正文，保留其他字段", () => {
	const raw =
		'---\ntitle: "旧"\ncreated: "2026-12-20 08:00"\ntags: [随手记]\nquadrant: 重要不紧急\n---\n\n旧正文';
	const out = rebuildNote(raw, "新", "新正文", "2026-12-20 08:00");
	assert.match(out, /title: "新"/);
	assert.match(out, /created: "2026-12-20 08:00"/);
	assert.match(out, /tags: \[随手记\]/);
	assert.match(out, /quadrant: 重要不紧急/);
	assert.match(out, /\n\n新正文\n$/);
});

test("rebuildNote 无 frontmatter 时补 title 和 created", () => {
	const out = rebuildNote("裸文本", "补题目", "补正文", "2026-12-22 03:00");
	assert.match(out, /title: "补题目"/);
	assert.match(out, /created: "2026-12-22 03:00"/);
	assert.match(out, /补正文/);
});

test("rebuildNote 保留原 created，不被参数覆盖", () => {
	const raw = '---\ntitle: "a"\ncreated: "2020-01-01 00:00"\n---\n\nx';
	const out = rebuildNote(raw, "b", "y", "2026-12-22 03:00");
	assert.match(out, /created: "2020-01-01 00:00"/);
	assert.doesNotMatch(out, /2026-12-22/);
});

test("rebuildNote 空正文", () => {
	const out = rebuildNote('---\ntitle: "a"\n---\n\nx', "b", "   ", "2026-01-01 00:00");
	assert.match(out, /---\n\n\n$/);
});

test("splitList 解析逗号列表", () => {
	assert.deepEqual(splitList("a, b ,, c"), ["a", "b", "c"]);
	assert.deepEqual(splitList(""), []);
});

test("象限四个取值顺序固定", () => {
	const q = splitList("重要且紧急, 重要不紧急, 紧急不重要, 不重要不紧急");
	assert.equal(q.length, 4);
	assert.equal(q[0], "重要且紧急");
	assert.equal(q[3], "不重要不紧急");
});

test("pad2 / stamp / fileStamp 格式", () => {
	assert.equal(pad2(3), "03");
	assert.equal(pad2(12), "12");
	const d = new Date(2026, 11, 22, 3, 7, 9);
	assert.equal(stamp(d), "2026-12-22 03:07");
	assert.equal(fileStamp(d), "20261222-030709");
});

test("uniquePath 遇到同名加后缀", () => {
	const existing = new Set(["20-项目/a.md", "20-项目/a-2.md"]);
	const app = {
		vault: {
			getAbstractFileByPath: (p) => (existing.has(p) ? { path: p } : null),
		},
	};
	assert.equal(uniquePath(app, "20-项目", "a"), "20-项目/a-3.md");
	assert.equal(uniquePath(app, "20-项目", "b"), "20-项目/b.md");
});

test("uniquePath 根目录不加前缀", () => {
	const app = { vault: { getAbstractFileByPath: () => null } };
	assert.equal(uniquePath(app, "/", "a"), "a.md");
	assert.equal(uniquePath(app, ".", "a"), "a.md");
});

test("listTopFolders 排除指定目录和点目录", async () => {
	const { TFolder } = await import("./.utils.bundle.mjs");
	const folder = (name) => Object.assign(new TFolder(), { name, children: [] });
	const app = {
		vault: {
			getRoot: () => ({
				children: [
					folder("10-收件箱"),
					folder("20-项目"),
					folder("00-工作台"),
					folder(".obsidian"),
					{ name: "readme.md" },
				],
			}),
		},
	};
	const out = listTopFolders(app, ["00-工作台"]);
	assert.deepEqual(out, ["10-收件箱", "20-项目"]);
});

test("isFile / isFolder 基于 instanceof", async () => {
	const { TFile, TFolder } = await import("./.utils.bundle.mjs");
	assert.equal(isFile({}), false);
	assert.equal(isFolder({}), false);
	assert.equal(isFile(new TFile()), true);
	assert.equal(isFolder(new TFolder()), true);
});

// ---------- 模块开关 ----------

test("默认两个模块都启用", () => {
	assert.equal(DEFAULT_SETTINGS.enableQuadrant, true);
	assert.equal(DEFAULT_SETTINGS.enablePad, true);
	assert.equal(moduleEnabled(DEFAULT_SETTINGS, "quadrant"), true);
	assert.equal(moduleEnabled(DEFAULT_SETTINGS, "pad"), true);
});

test("moduleEnabled 可以单独关掉任一模块", () => {
	const onlyPad = { ...DEFAULT_SETTINGS, enableQuadrant: false };
	assert.equal(moduleEnabled(onlyPad, "quadrant"), false);
	assert.equal(moduleEnabled(onlyPad, "pad"), true);

	const onlyQuadrant = { ...DEFAULT_SETTINGS, enablePad: false };
	assert.equal(moduleEnabled(onlyQuadrant, "quadrant"), true);
	assert.equal(moduleEnabled(onlyQuadrant, "pad"), false);

	const none = { ...DEFAULT_SETTINGS, enableQuadrant: false, enablePad: false };
	assert.equal(moduleEnabled(none, "quadrant"), false);
	assert.equal(moduleEnabled(none, "pad"), false);
});

test("moduleEnabled 兼容缺字段的旧 data.json", () => {
	// 老用户升级前存下的设置里没有这两个字段，必须当成「启用」，不能把模块吞掉
	const legacy = { ...DEFAULT_SETTINGS };
	delete legacy.enableQuadrant;
	delete legacy.enablePad;
	assert.equal(moduleEnabled(legacy, "quadrant"), true);
	assert.equal(moduleEnabled(legacy, "pad"), true);
});

test("moduleEnabled 对未知模块名返回 false", () => {
	assert.equal(moduleEnabled(DEFAULT_SETTINGS, "nope"), false);
	assert.equal(moduleEnabled(DEFAULT_SETTINGS, undefined), false);
});
