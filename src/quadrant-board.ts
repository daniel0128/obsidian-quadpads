import { App, EventRef, Notice, TFile } from "obsidian";
import type QuadPadsPlugin from "./main";
import {
	el,
	ensureFolder,
	isFile,
	safeName,
	sleep,
	uniquePath,
	yq,
} from "./utils";
import { DEFAULT_SETTINGS, QuadPadsSettings, splitList } from "./settings";

interface QuadDef {
	key: string;
	cls: string;
	hint: string;
}

/** 象限方位固定：左上、右上、左下、右下 */
const SLOTS = ["q1", "q2", "q3", "q4"] as const;
const HINTS = ["立刻做", "计划做", "委托 / 速办", "尽量不做"];

/** 拖拽数据用的自定义 MIME，避免落进笔记正文时变成插入路径文本 */
const DRAG_TYPE = "application/x-quadpads-path";

interface Item {
	file: TFile;
	title: string;
	desc: string;
	status: string;
	due: string;
	quadrant: string;
}

/**
 * 四象限面板。
 *
 * 不依赖 ItemView，可以挂到任意容器里：
 * - 侧栏视图（QuadrantView 薄壳）
 * - 笔记正文里的 ```quadpads-quadrant 代码块（embed.ts）
 */
export class QuadrantBoard {
	private app: App;
	private plugin: QuadPadsPlugin;
	private host: HTMLElement;
	private root: HTMLElement | null = null;
	private refs: EventRef[] = [];
	private unsub: (() => void) | null = null;
	private mounted = false;

	private dragPath: string | null = null;
	private renderTimer: number | null = null;
	private newTitle = "";
	private newDesc = "";
	private newQuadrant = "";
	private newFocus: "title" | "desc" | null = null;
	private keyHandler: ((e: KeyboardEvent) => void) | null = null;
	private enterDownSeen = false;
	private busy = false;

	constructor(app: App, plugin: QuadPadsPlugin, host: HTMLElement) {
		this.app = app;
		this.plugin = plugin;
		this.host = host;
	}

	private get s(): QuadPadsSettings {
		return this.plugin.settings ?? DEFAULT_SETTINGS;
	}

	private quads(): QuadDef[] {
		const keys = splitList(this.s.quadrantKeys);
		return SLOTS.map((cls, i) => ({
			key: keys[i] ?? "",
			cls,
			hint: HINTS[i],
		})).filter((q) => q.key.length > 0);
	}

	// ---------- 生命周期 ----------

	mount(): void {
		if (this.mounted) return;
		this.mounted = true;

		this.root = el("div", "qp-quadrant");
		this.host.appendChild(this.root);

		this.refs.push(
			this.app.metadataCache.on("changed", () => this.scheduleRender())
		);
		this.refs.push(this.app.vault.on("delete", () => this.scheduleRender()));
		this.refs.push(this.app.vault.on("rename", () => this.scheduleRender()));

		// 正文代码块不会因设置改动自动重绘，订阅一下
		this.unsub = this.plugin.onSettingsChanged(() => this.render());

		this.keyHandler = (e: KeyboardEvent) => this.onKey(e);
		// 捕获阶段：全局热键会在 document 阶段吃掉 Ctrl+Enter
		document.addEventListener("keydown", this.keyHandler, true);
		document.addEventListener("keyup", this.keyHandler, true);

		this.render();
	}

	destroy(): void {
		if (!this.mounted) return;
		this.mounted = false;

		if (this.keyHandler) {
			document.removeEventListener("keydown", this.keyHandler, true);
			document.removeEventListener("keyup", this.keyHandler, true);
			this.keyHandler = null;
		}
		if (this.renderTimer !== null) {
			window.clearTimeout(this.renderTimer);
			this.renderTimer = null;
		}
		for (const ref of this.refs) {
			this.app.metadataCache.offref(ref);
			this.app.vault.offref(ref);
		}
		this.refs = [];
		this.unsub?.();
		this.unsub = null;
		this.root?.remove();
		this.root = null;
	}

	private scheduleRender(): void {
		if (!this.mounted) return;
		if (this.renderTimer !== null) window.clearTimeout(this.renderTimer);
		this.renderTimer = window.setTimeout(() => {
			this.renderTimer = null;
			this.render();
		}, 150);
	}

	// ---------- 数据 ----------

	private collect(): { buckets: Map<string, Item[]>; rest: Item[] } {
		const folder = this.s.quadrantFolder.replace(/\/+$/, "");
		const prefix = folder ? folder + "/" : "";
		const buckets = new Map<string, Item[]>();
		for (const q of this.quads()) buckets.set(q.key, []);
		const rest: Item[] = [];

		for (const f of this.app.vault.getMarkdownFiles()) {
			if (prefix && !f.path.startsWith(prefix)) continue;
			const fm = this.app.metadataCache.getFileCache(f)?.frontmatter ?? {};
			const item: Item = {
				file: f,
				title: fm[this.s.titleField] ? String(fm[this.s.titleField]) : f.basename,
				desc: fm[this.s.descField] ? String(fm[this.s.descField]) : "",
				status: fm[this.s.statusField] ? String(fm[this.s.statusField]) : "",
				due: fm[this.s.dueField] ? String(fm[this.s.dueField]) : "",
				quadrant: fm[this.s.quadrantField]
					? String(fm[this.s.quadrantField]).trim()
					: "",
			};
			const bucket = buckets.get(item.quadrant);
			if (bucket) bucket.push(item);
			else rest.push(item);
		}

		const byName = (a: Item, b: Item) => a.title.localeCompare(b.title);
		for (const list of buckets.values()) list.sort(byName);
		rest.sort(byName);
		return { buckets, rest };
	}

	private async setQuadrant(file: TFile, key: string | null): Promise<void> {
		try {
			await this.app.fileManager.processFrontMatter(file, (fm) => {
				if (key === null) delete fm[this.s.quadrantField];
				else fm[this.s.quadrantField] = key;
			});
		} catch (err) {
			new Notice("移动失败：" + String(err));
			return;
		}
		new Notice(key === null ? "已移出象限" : "已移到「" + key + "」");
		this.render();
	}

	private async removeItem(item: Item, card: HTMLElement): Promise<void> {
		if (this.busy) return;
		this.busy = true;
		card.classList.add("qp-removing");
		try {
			await sleep(200);
			await this.app.fileManager.trashFile(item.file);
			new Notice("已移到回收站：" + item.file.basename);
		} catch (err) {
			card.classList.remove("qp-removing");
			new Notice("删除失败：" + String(err));
		} finally {
			this.busy = false;
			this.render();
		}
	}

	private async addItem(): Promise<void> {
		const title = this.newTitle.trim();
		if (!title) {
			new Notice("请先填写标题");
			return;
		}
		const folder = this.s.quadrantFolder;
		await ensureFolder(this.app, folder);
		const path = uniquePath(this.app, folder, safeName(title, "未命名项目"));
		const lines = [
			"---",
			"title: " + yq(title),
			"desc: " + yq(this.newDesc.trim()),
			this.s.quadrantField + ": " + yq(this.newQuadrant || this.s.defaultQuadrant),
			this.s.statusField + ": 待启动",
			"tags: [项目]",
			"---",
			"",
		];
		try {
			await this.app.vault.create(path, lines.join("\n"));
		} catch (err) {
			new Notice("创建失败：" + String(err));
			return;
		}
		this.newTitle = "";
		this.newDesc = "";
		this.newFocus = "title";
		new Notice("已添加到「" + (this.newQuadrant || this.s.defaultQuadrant) + "」");
		this.render();
	}

	// ---------- 键盘 ----------

	private onKey(e: KeyboardEvent): void {
		const t = e.target as HTMLElement | null;
		if (!t || !this.root || !this.root.contains(t)) return;
		const isTitle = t.classList.contains("qp-new-title");
		const isDesc = t.classList.contains("qp-new-desc");
		if (!isTitle && !isDesc) return;

		if (e.key === "Escape") {
			e.preventDefault();
			e.stopPropagation();
			this.newTitle = "";
			this.newDesc = "";
			this.newFocus = null;
			this.render();
			return;
		}
		if (e.key !== "Enter") return;

		const plain = !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey;
		const wantSubmit = isTitle ? plain : !plain && (e.ctrlKey || e.metaKey);
		if (!wantSubmit) return;

		if (e.type === "keydown") {
			this.enterDownSeen = true;
		} else {
			const seen = this.enterDownSeen;
			this.enterDownSeen = false;
			if (seen) return;
		}
		e.preventDefault();
		e.stopPropagation();
		this.addItem();
	}

	// ---------- 渲染 ----------

	private buildCard(item: Item): HTMLElement {
		const card = el("div", "qp-card");
		card.draggable = true;

		const head = el("div", "qp-card-head");

		const link = el("a", "qp-card-title", item.title);
		link.href = item.file.path;
		link.draggable = false;
		link.addEventListener("click", (e) => {
			e.preventDefault();
			e.stopPropagation();
			this.app.workspace.openLinkText(item.file.path, "", false);
		});
		head.appendChild(link);

		const del = el("button", "qp-card-del", "×");
		del.type = "button";
		del.draggable = false;
		del.setAttribute("aria-label", "删除");
		let armed = false;
		let timer: number | null = null;

		del.addEventListener("mousedown", (e) => e.stopPropagation());
		del.addEventListener("dragstart", (e) => e.preventDefault());
		del.addEventListener("click", (e) => {
			e.preventDefault();
			e.stopPropagation();
			if (!armed) {
				armed = true;
				del.textContent = "确认删除？";
				del.classList.add("qp-armed");
				timer = window.setTimeout(() => {
					armed = false;
					del.textContent = "×";
					del.classList.remove("qp-armed");
				}, 3000);
				return;
			}
			if (timer !== null) window.clearTimeout(timer);
			this.removeItem(item, card);
		});
		head.appendChild(del);
		card.appendChild(head);

		if (item.desc) card.appendChild(el("div", "qp-card-desc", item.desc));

		if (item.status || item.due) {
			const meta = el("div", "qp-card-meta");
			if (item.status) meta.appendChild(el("span", "qp-chip", item.status));
			if (item.due) meta.appendChild(el("span", "qp-chip qp-chip-due", "截止 " + item.due));
			card.appendChild(meta);
		}

		card.addEventListener("dragstart", (e) => {
			this.dragPath = item.file.path;
			card.classList.add("qp-dragging");
			// 只写自定义类型：落进笔记正文时不会被编辑器当成拖入文本
			e.dataTransfer?.setData(DRAG_TYPE, item.file.path);
			if (e.dataTransfer) e.dataTransfer.effectAllowed = "move";
		});
		card.addEventListener("dragend", () => {
			this.dragPath = null;
			card.classList.remove("qp-dragging");
		});

		return card;
	}

	private dropZone(target: HTMLElement, onDrop: (path: string) => void): void {
		target.addEventListener("dragover", (e) => {
			e.preventDefault();
			if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
			target.classList.add("qp-drop");
		});
		target.addEventListener("dragleave", (e) => {
			if (!target.contains(e.relatedTarget as Node)) target.classList.remove("qp-drop");
		});
		target.addEventListener("drop", (e) => {
			e.preventDefault();
			e.stopPropagation();
			target.classList.remove("qp-drop");
			// 只认本面板自己发起的拖拽，或同样写了自定义类型的其他面板
			const path = this.dragPath || e.dataTransfer?.getData(DRAG_TYPE) || "";
			this.dragPath = null;
			if (!path) return;
			onDrop(path);
		});
	}

	private buildCell(q: QuadDef, items: Item[]): HTMLElement {
		const cell = el("div", "qp-cell " + q.cls);

		const head = el("div", "qp-cell-head");
		head.appendChild(el("span", "qp-cell-title", q.key));
		head.appendChild(el("span", "qp-cell-count", String(items.length)));
		cell.appendChild(head);
		cell.appendChild(el("div", "qp-cell-hint", q.hint));

		const body = el("div", "qp-cell-body");
		if (!items.length) {
			body.appendChild(el("div", "qp-empty", "拖到这里"));
		} else {
			for (const item of items) body.appendChild(this.buildCard(item));
		}
		cell.appendChild(body);

		this.dropZone(cell, (path) => {
			const file = this.app.vault.getAbstractFileByPath(path);
			if (!isFile(file)) return;
			const cur = this.app.metadataCache.getFileCache(file)?.frontmatter?.[
				this.s.quadrantField
			];
			if (String(cur ?? "").trim() === q.key) return;
			this.setQuadrant(file, q.key);
		});

		return cell;
	}

	private buildForm(): HTMLElement {
		const form = el("div", "qp-form");

		const row1 = el("div", "qp-form-row");
		row1.appendChild(el("label", "qp-label", "标题"));
		const tInput = el("input", "qp-input qp-new-title");
		tInput.type = "text";
		tInput.placeholder = "一句话说清这件事";
		tInput.value = this.newTitle;
		tInput.addEventListener("input", () => {
			this.newTitle = tInput.value;
		});
		tInput.addEventListener("focus", () => {
			this.newFocus = "title";
		});
		tInput.addEventListener("blur", () => {
			if (this.newFocus === "title") this.newFocus = null;
		});
		row1.appendChild(tInput);
		form.appendChild(row1);

		const row2 = el("div", "qp-form-row");
		row2.appendChild(el("label", "qp-label", "描述"));
		const dArea = el("textarea", "qp-textarea qp-new-desc");
		dArea.rows = 2;
		dArea.placeholder = "可留空";
		dArea.value = this.newDesc;
		dArea.addEventListener("input", () => {
			this.newDesc = dArea.value;
		});
		dArea.addEventListener("focus", () => {
			this.newFocus = "desc";
		});
		dArea.addEventListener("blur", () => {
			if (this.newFocus === "desc") this.newFocus = null;
		});
		row2.appendChild(dArea);
		form.appendChild(row2);

		const row3 = el("div", "qp-form-row");
		row3.appendChild(el("label", "qp-label", "象限"));
		const sel = el("select", "qp-select");
		for (const q of this.quads()) {
			const opt = el("option", undefined, q.key);
			opt.value = q.key;
			sel.appendChild(opt);
		}
		const def = this.newQuadrant || this.s.defaultQuadrant;
		sel.value = this.quads().some((q) => q.key === def) ? def : this.quads()[0]?.key ?? "";
		this.newQuadrant = sel.value;
		sel.addEventListener("change", () => {
			this.newQuadrant = sel.value;
		});
		row3.appendChild(sel);

		const btn = el("button", "qp-btn qp-btn-primary", "添加到看板");
		btn.type = "button";
		btn.addEventListener("click", () => this.addItem());
		row3.appendChild(btn);
		form.appendChild(row3);

		form.appendChild(
			el("div", "qp-hint", "标题回车添加 · 描述 Ctrl+Enter 添加 · Esc 清空")
		);

		if (this.newFocus === "desc") {
			window.setTimeout(() => dArea.focus(), 0);
		} else if (this.newFocus === "title") {
			window.setTimeout(() => tInput.focus(), 0);
		}

		return form;
	}

	render(): void {
		if (!this.mounted || !this.root) return;
		this.root.replaceChildren();

		if (!this.plugin.isModuleActive("quadrant")) {
			this.root.appendChild(
				el(
					"div",
					"qp-disabled",
					"四象限模块已停用。设置 → 第三方插件 → " +
						this.plugin.variant.name +
						" → 打开「启用四象限」。"
				)
			);
			return;
		}

		const { buckets, rest } = this.collect();

		const board = el("div", "qp-board");
		board.appendChild(el("div", "qp-axis qp-axis-top", "↑ 重要"));
		board.appendChild(el("div", "qp-axis qp-axis-bottom", "↓ 不重要"));
		board.appendChild(el("div", "qp-axis qp-axis-left", "← 紧急"));
		board.appendChild(el("div", "qp-axis qp-axis-right", "不紧急 →"));

		const grid = el("div", "qp-grid");
		for (const q of this.quads()) {
			grid.appendChild(this.buildCell(q, buckets.get(q.key) ?? []));
		}
		board.appendChild(grid);
		this.root.appendChild(board);

		if (rest.length) {
			const wrap = el("div", "qp-rest");
			wrap.appendChild(
				el("div", "qp-rest-title", "未分类（" + rest.length + "）—— 没有象限字段或取值不对")
			);
			const body = el("div", "qp-rest-body");
			for (const item of rest) body.appendChild(this.buildCard(item));
			wrap.appendChild(body);
			this.dropZone(wrap, (path) => {
				const file = this.app.vault.getAbstractFileByPath(path);
				if (!isFile(file)) return;
				this.setQuadrant(file, null);
			});
			this.root.appendChild(wrap);
		}

		this.root.appendChild(this.buildForm());
	}
}
