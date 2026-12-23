import type { App } from "obsidian";
import { isFile } from "./utils";

/** 随手记代码块的语言名 */
export const PAD_LANG = "quadpads-pad";

/** 代码块里草稿行的前缀。带这个前缀的块内容才归 QuadPads 管 */
export const DRAFT_MARK = "quadpads-draft";

export interface Draft {
	title: string;
	detail: string;
}

export interface BlockRange {
	/** 开围栏所在行（0 起） */
	open: number;
	/** 闭围栏所在行（0 起） */
	close: number;
}

/** 草稿编码成代码块里的一行。空草稿编码成空串（不占行） */
export function encodeDraft(d: Draft): string {
	const title = String(d?.title ?? "");
	const detail = String(d?.detail ?? "");
	if (!title.trim() && !detail.trim()) return "";
	return DRAFT_MARK + " " + JSON.stringify({ title, detail });
}

/**
 * 解析代码块内容。
 * 返回 null 表示这块内容不是 QuadPads 写的，不接管、不改写。
 */
export function decodeDraft(source: string): Draft | null {
	const text = String(source ?? "").trim();
	if (!text) return { title: "", detail: "" };

	const first = text.split(/\r?\n/)[0].trim();
	if (!first.startsWith(DRAFT_MARK)) return null;

	try {
		const raw = JSON.parse(first.slice(DRAFT_MARK.length).trim()) as {
			title?: unknown;
			detail?: unknown;
		};
		return {
			title: typeof raw?.title === "string" ? raw.title : "",
			detail: typeof raw?.detail === "string" ? raw.detail : "",
		};
	} catch (e) {
		return null;
	}
}

function fenceRe(lang: string): RegExp {
	const esc = String(lang).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
	return new RegExp("^\\s*(?:```|~~~)\\s*" + esc + "\\s*$", "i");
}

const ANY_FENCE = /^\s*(?:```|~~~)/;

/**
 * 在源文件里定位随手记代码块。
 * hintLine 是 getSectionInfo 给的起始行，笔记被改过时不保证精确。
 * 先看 hint 本身，再往前找最近的开围栏，最后才往后找——
 * 顺序很重要：一篇笔记里有多个随手记块时，往后找容易写错块。
 */
export function findBlock(
	raw: string,
	hintLine: number,
	lang: string = PAD_LANG
): BlockRange | null {
	const lines = String(raw ?? "").split(/\r?\n/);
	if (!lines.length) return null;

	const open = fenceRe(lang);
	const hint = Number.isFinite(hintLine) ? Math.floor(hintLine) : 0;
	const start = Math.max(0, Math.min(hint, lines.length - 1));

	let openIdx = -1;
	if (open.test(lines[start])) {
		openIdx = start;
	} else {
		for (let i = start - 1; i >= 0; i--) {
			if (open.test(lines[i])) {
				openIdx = i;
				break;
			}
		}
		if (openIdx === -1) {
			for (let i = start + 1; i < lines.length; i++) {
				if (open.test(lines[i])) {
					openIdx = i;
					break;
				}
			}
		}
	}
	if (openIdx === -1) return null;

	for (let i = openIdx + 1; i < lines.length; i++) {
		if (ANY_FENCE.test(lines[i])) return { open: openIdx, close: i };
	}
	return null;
}

/** 把代码块开闭围栏之间的内容换成 inner（空串表示清空） */
export function replaceInner(raw: string, range: BlockRange, inner: string): string {
	const eol = raw.indexOf("\r\n") >= 0 ? "\r\n" : "\n";
	const lines = String(raw ?? "").split(/\r?\n/);
	const mid = inner ? String(inner).split(/\r?\n/) : [];
	const out = [
		...lines.slice(0, range.open + 1),
		...mid,
		...lines.slice(range.close),
	];
	return out.join(eol);
}

interface EditorLike {
	getValue(): string;
	replaceRange(
		text: string,
		from: { line: number; ch: number },
		to: { line: number; ch: number }
	): void;
}

export interface DraftHost {
	/** 代码块所在笔记的路径 */
	sourcePath: string;
	/** 代码块在源文件里的起始行，取不到返回 null */
	getHint: () => number | null;
}

/**
 * 把草稿写回嵌了随手记的那篇笔记。
 *
 * 写的是代码块自己的内容，所以草稿跟着笔记走：切走、关掉标签页、
 * 重启都不会丢，点「记录」之前不会在 05-随手记 产生任何文件。
 */
export class DraftStore {
	private app: App;
	private host: DraftHost;
	private lang: string;
	private lastInner: string;

	constructor(app: App, host: DraftHost, lang: string = PAD_LANG, lastInner = "") {
		this.app = app;
		this.host = host;
		this.lang = lang;
		this.lastInner = lastInner;
	}

	/** 写回草稿。内容没变、定位不到代码块或写失败时返回 false */
	async write(draft: Draft): Promise<boolean> {
		const inner = encodeDraft(draft);
		if (inner === this.lastInner) return true;

		let hint: number | null = null;
		try {
			hint = this.host.getHint();
		} catch (e) {
			hint = null;
		}
		if (hint === null || hint === undefined) return false;

		const file = this.app.vault.getAbstractFileByPath(this.host.sourcePath);
		if (!isFile(file)) return false;

		// 优先走编辑器事务：改动作为一次编辑进入撤销栈，不会把用户光标甩走
		const editor = this.findEditor(file.path);
		if (editor) {
			try {
				const raw = editor.getValue();
				const range = findBlock(raw, hint, this.lang);
				if (!range) return false;
				editor.replaceRange(
					inner ? inner + "\n" : "",
					{ line: range.open + 1, ch: 0 },
					{ line: range.close, ch: 0 }
				);
				this.lastInner = inner;
				return true;
			} catch (e) {
				// 编辑器路径失败就退回文件改写
			}
		}

		let raw = "";
		try {
			raw = await this.app.vault.read(file);
		} catch (e) {
			return false;
		}
		const range = findBlock(raw, hint, this.lang);
		if (!range) return false;

		const next = replaceInner(raw, range, inner);
		if (next !== raw) {
			try {
				await this.app.vault.modify(file, next);
			} catch (e) {
				return false;
			}
		}
		this.lastInner = inner;
		return true;
	}

	private findEditor(path: string): EditorLike | null {
		try {
			const leaves = this.app.workspace.getLeavesOfType("markdown");
			for (const leaf of leaves) {
				const view = leaf.view as unknown as {
					file?: { path?: string } | null;
					editor?: EditorLike;
				} | null;
				if (view?.file?.path === path && view.editor) return view.editor;
			}
		} catch (e) {
			return null;
		}
		return null;
	}
}
