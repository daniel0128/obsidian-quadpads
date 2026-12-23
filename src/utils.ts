import { App, TFile, TFolder, normalizePath } from "obsidian";

export function el<K extends keyof HTMLElementTagNameMap>(
	tag: K,
	cls?: string,
	text?: string
): HTMLElementTagNameMap[K] {
	const node = document.createElement(tag);
	if (cls) node.className = cls;
	if (text !== undefined && text !== null) node.textContent = String(text);
	return node;
}

export function pad2(n: number): string {
	return String(n).padStart(2, "0");
}

/** yyyy-MM-dd HH:mm */
export function stamp(d: Date): string {
	return (
		d.getFullYear() +
		"-" +
		pad2(d.getMonth() + 1) +
		"-" +
		pad2(d.getDate()) +
		" " +
		pad2(d.getHours()) +
		":" +
		pad2(d.getMinutes())
	);
}

/** yyyyMMdd-HHmmss，用作随手记文件名 */
export function fileStamp(d: Date): string {
	return (
		d.getFullYear() +
		pad2(d.getMonth() + 1) +
		pad2(d.getDate()) +
		"-" +
		pad2(d.getHours()) +
		pad2(d.getMinutes()) +
		pad2(d.getSeconds())
	);
}

/** YAML 双引号字符串 */
export function yq(s: string): string {
	return '"' + String(s).replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '"';
}

/** 去掉 YAML 字符串外层引号并还原转义 */
export function unq(s: string): string {
	let v = String(s).trim();
	if (
		v.length > 1 &&
		((v[0] === '"' && v[v.length - 1] === '"') ||
			(v[0] === "'" && v[v.length - 1] === "'"))
	) {
		v = v.slice(1, -1);
	}
	return v.replace(/\\"/g, '"').replace(/\\\\/g, "\\");
}

/** 把任意字符串变成安全文件名 */
export function safeName(s: string, fallback = "untitled"): string {
	const out = String(s)
		.replace(/[\\/:*?"<>|#^[\]]/g, "-")
		.replace(/\s+/g, " ")
		.trim()
		.slice(0, 60);
	return out || fallback;
}

export function isFolder(x: unknown): x is TFolder {
	return x instanceof TFolder;
}

export function isFile(x: unknown): x is TFile {
	return x instanceof TFile;
}

export async function ensureFolder(app: App, path: string): Promise<void> {
	const p = normalizePath(path);
	if (!p || p === "/" || p === ".") return;
	if (app.vault.getAbstractFileByPath(p)) return;
	try {
		await app.vault.createFolder(p);
	} catch (e) {
		// 目录已存在或父目录缺失时静默忽略，后续 create 会报出真实错误
	}
}

/** 生成不与现有文件冲突的路径：base.md → base-2.md → base-3.md */
export function uniquePath(app: App, folder: string, base: string): string {
	const dir = normalizePath(folder);
	const stem = dir === "/" || dir === "." ? "" : dir + "/";
	let path = stem + base + ".md";
	let n = 1;
	while (app.vault.getAbstractFileByPath(path)) {
		n++;
		path = stem + base + "-" + n + ".md";
	}
	return path;
}

/** 顶层文件夹名列表，用于「保存到」下拉 */
export function listTopFolders(app: App, exclude: string[]): string[] {
	const names: string[] = [];
	try {
		for (const child of app.vault.getRoot().children) {
			if (!isFolder(child)) continue;
			if (child.name.startsWith(".")) continue;
			if (exclude.includes(child.name)) continue;
			names.push(child.name);
		}
	} catch (e) {
		names.length = 0;
	}
	names.sort();
	return names;
}

export interface ParsedNote {
	title: string;
	created: string;
	body: string;
	hasFrontmatter: boolean;
}

/** 从原始文本解析 frontmatter 的 title / created 和正文 */
export function parseNote(raw: string): ParsedNote {
	const res: ParsedNote = {
		title: "",
		created: "",
		body: "",
		hasFrontmatter: false,
	};
	let body = raw;
	const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(raw);
	if (m) {
		res.hasFrontmatter = true;
		const fm = m[1];
		body = m[2] || "";
		const t = /^title:[ \t]*(.*)$/m.exec(fm);
		if (t) res.title = unq(t[1]);
		const c = /^created:[ \t]*(.*)$/m.exec(fm);
		if (c) res.created = unq(c[1]);
	}
	res.body = body.trim();
	return res;
}

/**
 * 只替换 title 和正文，其余 frontmatter 行原样保留。
 * 文件原本没有 frontmatter 时补上 title 和 created。
 */
export function rebuildNote(
	raw: string,
	title: string,
	body: string,
	created: string
): string {
	const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(raw);
	const fm = m ? m[1] : "";
	const lines = fm ? fm.split(/\r?\n/) : [];

	let hitTitle = false;
	let hitCreated = false;
	const out: string[] = [];
	for (const line of lines) {
		if (/^title:[ \t]*/.test(line)) {
			out.push("title: " + yq(title));
			hitTitle = true;
		} else {
			if (/^created:[ \t]*/.test(line)) hitCreated = true;
			out.push(line);
		}
	}
	if (!hitTitle) out.unshift("title: " + yq(title));
	if (!hitCreated) out.push("created: " + yq(created || stamp(new Date())));

	return (
		"---\n" + out.join("\n") + "\n---\n\n" + String(body || "").trim() + "\n"
	);
}

export function sleep(ms: number): Promise<void> {
	return new Promise((resolve) => window.setTimeout(resolve, ms));
}
