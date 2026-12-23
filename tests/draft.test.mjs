import assert from "node:assert/strict";
import { test } from "node:test";
import {
	DRAFT_MARK,
	PAD_LANG,
	encodeDraft,
	decodeDraft,
	findBlock,
	replaceInner,
} from "./.utils.bundle.mjs";

test("空草稿不占行", () => {
	assert.equal(encodeDraft({ title: "", detail: "" }), "");
	assert.equal(encodeDraft({ title: "   ", detail: "\n\n" }), "");
});

test("草稿编码成单行，详情里的换行被转义", () => {
	const line = encodeDraft({ title: "买牛奶", detail: "两盒\n脱脂" });
	assert.ok(line.startsWith(DRAFT_MARK + " "));
	assert.equal(line.split("\n").length, 1);
	assert.deepEqual(decodeDraft(line), { title: "买牛奶", detail: "两盒\n脱脂" });
});

test("编码解码往返，特殊字符不丢", () => {
	const draft = {
		title: '带"引号"和\\反斜杠',
		detail: "``` 不是围栏\n<!-- 注释 -->",
	};
	assert.deepEqual(decodeDraft(encodeDraft(draft)), draft);
});

test("空代码块算已接管，草稿为空", () => {
	assert.deepEqual(decodeDraft(""), { title: "", detail: "" });
	assert.deepEqual(decodeDraft("  \n \n"), { title: "", detail: "" });
});

test("外来内容不接管", () => {
	assert.equal(decodeDraft("我自己写的笔记"), null);
	assert.equal(decodeDraft("quadpads-draft {坏掉的 json"), null);
	assert.equal(decodeDraft('{"title":"a"}'), null);
});

test("decodeDraft 容忍缺字段", () => {
	assert.deepEqual(decodeDraft(DRAFT_MARK + " {}"), { title: "", detail: "" });
	assert.deepEqual(decodeDraft(DRAFT_MARK + ' {"title":"只有题目"}'), {
		title: "只有题目",
		detail: "",
	});
});

const NOTE = [
	"# 工作台",
	"",
	"```quadpads-pad",
	'quadpads-draft {"title":"a","detail":"b"}',
	"```",
	"",
	"结尾",
].join("\n");

test("按 hint 定位代码块", () => {
	assert.deepEqual(findBlock(NOTE, 2), { open: 2, close: 4 });
});

test("hint 偏一行也能定位", () => {
	assert.deepEqual(findBlock(NOTE, 3), { open: 2, close: 4 });
	assert.deepEqual(findBlock(NOTE, 1), { open: 2, close: 4 });
});

test("hint 落在块后面时往前找最近的开围栏", () => {
	assert.deepEqual(findBlock(NOTE, 99), { open: 2, close: 4 });
	assert.deepEqual(findBlock(NOTE, 0), { open: 2, close: 4 });
});

test("找不到围栏或没有闭围栏时返回 null", () => {
	assert.equal(findBlock("没有代码块", 0), null);
	assert.equal(findBlock("```quadpads-pad\n没闭合", 0), null);
	assert.equal(findBlock("```quadpads-quadrant\n```", 0, PAD_LANG), null);
});

test("同一篇笔记多个随手记块时按 hint 区分", () => {
	const two = [
		"```quadpads-pad",
		"第一个",
		"```",
		"",
		"```quadpads-pad",
		"第二个",
		"```",
	].join("\n");
	assert.deepEqual(findBlock(two, 0), { open: 0, close: 2 });
	assert.deepEqual(findBlock(two, 4), { open: 4, close: 6 });
	// hint 落在第一个块的内容或闭围栏上时，不能写到第二个块
	assert.deepEqual(findBlock(two, 1), { open: 0, close: 2 });
	assert.deepEqual(findBlock(two, 2), { open: 0, close: 2 });
});

test("替换块内容：写入、清空都不动围栏和其余正文", () => {
	const range = findBlock(NOTE, 2);

	const written = replaceInner(NOTE, range, "新草稿");
	assert.equal(
		written,
		["# 工作台", "", "```quadpads-pad", "新草稿", "```", "", "结尾"].join("\n")
	);

	const cleared = replaceInner(written, range, "");
	assert.equal(
		cleared,
		["# 工作台", "", "```quadpads-pad", "```", "", "结尾"].join("\n")
	);
});

test("空块写入草稿", () => {
	const empty = ["```quadpads-pad", "```"].join("\n");
	const range = findBlock(empty, 0);
	assert.deepEqual(range, { open: 0, close: 1 });
	assert.equal(
		replaceInner(empty, range, "草稿"),
		["```quadpads-pad", "草稿", "```"].join("\n")
	);
});

test("CRLF 换行保持不变", () => {
	const crlf = ["```quadpads-pad", "旧", "```"].join("\r\n");
	const next = replaceInner(crlf, findBlock(crlf, 0), "新");
	assert.equal(next, ["```quadpads-pad", "新", "```"].join("\r\n"));
});
