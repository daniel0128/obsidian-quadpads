import { App, EventRef, Notice, TFile } from "obsidian";
import type QuadPadsPlugin from "./main";
import {
	el,
	ensureFolder,
	fileStamp,
	listTopFolders,
	parseNote,
	rebuildNote,
	safeName,
	sleep,
	stamp,
	uniquePath,
	yq,
} from "./utils";
import { DEFAULT_SETTINGS, QuadPadsSettings, splitList } from "./settings";
import { decodeDraft, DraftStore, encodeDraft, PAD_LANG } from "./draft";

interface Card {
	file: TFile;
	title: string;
	created: string;
	detail: string;
	rawTitle: string;
}

interface EditState {
	path: string;
	title: string;
	detail: string;
	focus: "title" | "detail" | null;
}

/** 记完一条后代码块会重绘、面板重建，用它把表单恢复成「继续记」 */
const RESUME_FOCUS = new Map<string, "title" | "detail">();

/** 正文嵌入时由 embed.ts 提供，用来把草稿存回这篇笔记 */
export interface PadEmbedContext {
	/** 代码块自身的内容 */
	source: string;
	/** 代码块所在笔记的路径 */
	sourcePath: string;
	/** 代码块在源文件里的起始行，取不到返回 null */
	getHint: () => number | null;
}

/**
 * 随手记面板。
 *
 * 不依赖 ItemView，可以挂到任意容器里：
 * - 侧栏视图（PadView 薄壳）
 * - 笔记正文里的 ```quadpads-pad 代码块（embed.ts）
 *
 * 草稿只存在面板里；嵌在正文时草稿写回那篇笔记的代码块内容，
 * 点「记录」之前不会在随手记文件夹里产生任何文件。
 */
export class PadBoard {
	private app: App;
	private plugin: QuadPadsPlugin;
	private host: HTMLElement;
	private root: HTMLElement | null = null;
	private refs: EventRef[] = [];
	private unsub: (() => void) | null = null;
	private mounted = false;

	private composing = false;
	private draftTitle = "";
	private draftDetail = "";
	private composeFocus: "title" | "detail" | null = null;
	private pickPath: string | null = null;
	private armedPath: string | null = null;
	private armTimer: number | null = null;
	private edit: EditState | null = null;
	private openPaths = new Set<string>();
	private freshPath: string | null = null;
	private savedPath: string | null = null;
	private busy = false;
	private renderTimer: number | null = null;
	private keyHandler: ((e: KeyboardEvent) => void) | null = null;
	private enterDownSeen = false;
	private nodes = new Map<string, HTMLElement>();
	private editCardRef: Card | null = null;
	private renderSeq = 0;
	private embed: PadEmbedContext | null;
	private store: DraftStore | null = null;
	private foreignBlock = false;
	private composeForm: HTMLElement | null = null;

	constructor(
		app: App,
		plugin: QuadPadsPlugin,
		host: HTMLElement,
		embed?: PadEmbedContext
	) {
		this.app = app;
		this.plugin = plugin;
		this.host = host;
		this.embed = embed ?? null;
	}

	private get s(): QuadPadsSettings {
		return this.plugin.settings ?? DEFAULT_SETTINGS;
	}

	// ---------- 生命周期 ----------

	mount(): void {
		if (this.mounted) return;
		this.mounted = true;

		this.root = el("div", "qp-pad");
		this.host.appendChild(this.root);

		this.restoreDraft();

		this.refs.push(
			this.app.metadataCache.on("changed", () => this.scheduleRender())
		);
		this.refs.push(this.app.vault.on("delete", () => this.scheduleRender()));
		this.refs.push(this.app.vault.on("rename", () => this.scheduleRender()));

		// 正文代码块不会因设置改动自动重绘，订阅一下
		this.unsub = this.plugin.onSettingsChanged(() => this.render());

		this.keyHandler = (e: KeyboardEvent) => this.onKey(e);
		document.addEventListener("keydown", this.keyHandler, true);
		document.addEventListener("keyup", this.keyHandler, true);

		this.render();
	}

	destroy(): void {
		if (!this.mounted) return;
		// 面板要没了，先把没记完的草稿写回笔记
		this.flushDraft();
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
		if (this.armTimer !== null) {
			window.clearTimeout(this.armTimer);
			this.armTimer = null;
		}
		for (const ref of this.refs) {
			this.app.metadataCache.offref(ref);
			this.app.vault.offref(ref);
		}
		this.refs = [];
		this.unsub?.();
		this.unsub = null;
		this.nodes.clear();
		this.root?.remove();
		this.root = null;
		this.store = null;
		this.composeForm = null;
	}

	private scheduleRender(): void {
		if (!this.mounted) return;
		if (this.renderTimer !== null) window.clearTimeout(this.renderTimer);
		this.renderTimer = window.setTimeout(() => {
			this.renderTimer = null;
			this.render();
		}, 150);
	}

	private categories(): string[] {
		const exclude = splitList(this.s.excludeFolders);
		exclude.push(this.s.padFolder);
		const names = listTopFolders(this.app, exclude);
		const out = [this.s.inboxFolder];
		for (const n of names) if (n !== this.s.inboxFolder) out.push(n);
		return out;
	}

	// ---------- 数据 ----------

	private async loadCards(): Promise<Card[]> {
		const folder = this.s.padFolder.replace(/\/+$/, "");
		const prefix = folder ? folder + "/" : "";
		const out: Card[] = [];
		for (const f of this.app.vault.getMarkdownFiles()) {
			if (prefix && !f.path.startsWith(prefix)) continue;
			let raw = "";
			try {
				raw = await this.app.vault.cachedRead(f);
			} catch (e) {
				continue;
			}
			const parsed = parseNote(raw);
			out.push({
				file: f,
				title: parsed.title || "（无题目）",
				rawTitle: parsed.title,
				created: parsed.created,
				detail: parsed.body,
			});
		}
		out.sort((a, b) =>
			(b.created + "|" + b.file.path).localeCompare(a.created + "|" + a.file.path)
		);
		return out;
	}

	// ---------- 草稿 ----------

	/** 从笔记里恢复上次没记完的草稿。侧栏面板没有笔记可恢复，跳过 */
	private restoreDraft(): void {
		const embed = this.embed;
		if (!embed) return;

		const draft = decodeDraft(embed.source);
		if (!draft) {
			// 代码块里是用户自己写的内容，不接管也不改写
			this.foreignBlock = true;
			return;
		}

		this.store = new DraftStore(
			this.app,
			{ sourcePath: embed.sourcePath, getHint: embed.getHint },
			PAD_LANG,
			encodeDraft(draft)
		);
		this.draftTitle = draft.title;
		this.draftDetail = draft.detail;
		if (draft.title.trim() || draft.detail.trim()) this.composing = true;

		const resume = RESUME_FOCUS.get(embed.sourcePath);
		if (resume) {
			RESUME_FOCUS.delete(embed.sourcePath);
			this.composing = true;
			this.composeFocus = resume;
		}
	}

	/** 把草稿写回笔记。没得写（侧栏 / 外来内容）时什么都不做 */
	private flushDraft(): void {
		if (!this.store) return;
		void this.store.write({
			title: this.draftTitle,
			detail: this.draftDetail,
		});
	}

	/**
	 * 焦点离开整个表单时才落盘。
	 * 在题目和详情之间来回切换不会触发——写回笔记会让代码块重绘，
	 * 面板重建会把正在输入的焦点打断。
	 */
	private flushIfFocusLeft(e: FocusEvent): void {
		const next = e.relatedTarget as Node | null;
		const form = this.composeForm;
		if (next && form && form.contains(next)) return;
		this.flushDraft();
	}

	// ---------- 操作 ----------

	private cancelCompose(): void {
		this.composing = false;
		this.composeFocus = null;
		this.draftTitle = "";
		this.draftDetail = "";
		this.flushDraft();
		this.render();
	}

	private async addCard(): Promise<void> {
		const title = this.draftTitle.trim();
		const detail = this.draftDetail.trim();
		if (!title) {
			new Notice("请先填写题目");
			return;
		}
		await ensureFolder(this.app, this.s.padFolder);
		const now = new Date();
		const path = uniquePath(this.app, this.s.padFolder, "随手记-" + fileStamp(now));
		const content =
			"---\ntitle: " +
			yq(title) +
			"\ncreated: " +
			yq(stamp(now)) +
			"\n---\n\n" +
			detail +
			"\n";
		try {
			await this.app.vault.create(path, content);
		} catch (err) {
			new Notice("记录失败：" + String(err));
			return;
		}
		this.draftTitle = "";
		this.draftDetail = "";
		this.composeFocus = "title";
		this.freshPath = path;
		// 清空草稿会让代码块重绘、面板重建，记下「重建后继续记」的状态
		if (this.embed) RESUME_FOCUS.set(this.embed.sourcePath, "title");
		this.flushDraft();
		new Notice("已记录到随手记");
		this.render();
	}

	private flyOut(path: string): Promise<void> {
		const node = this.nodes.get(path);
		if (!node) return Promise.resolve();
		node.classList.add("qp-leaving");
		return sleep(300);
	}

	private async saveAsNote(card: Card, cat: string): Promise<void> {
		if (this.busy) return;
		this.busy = true;
		try {
			await ensureFolder(this.app, cat);
			const path = uniquePath(this.app, cat, safeName(card.rawTitle || card.title, "随手记"));
			const lines = [
				"---",
				"title: " + yq(card.rawTitle || card.title),
				"created: " + yq(card.created),
				"source: 随手记",
				"tags: [随手记]",
				"---",
				"",
			];
			const content =
				lines.join("\n") + "\n" + (card.detail ? card.detail + "\n" : "");

			try {
				await this.app.vault.create(path, content);
			} catch (err) {
				new Notice("保存失败：" + String(err));
				return;
			}

			await this.flyOut(card.file.path);
			try {
				await this.app.fileManager.trashFile(card.file);
			} catch (e) {
				// 原卡片删除失败不影响新笔记，忽略
			}

			this.pickPath = null;
			this.openPaths.delete(card.file.path);
			new Notice("已保存为笔记：" + path);
		} finally {
			this.busy = false;
			this.render();
		}
	}

	private async delCard(card: Card): Promise<void> {
		if (this.busy) return;
		this.busy = true;
		try {
			await this.flyOut(card.file.path);
			try {
				await this.app.fileManager.trashFile(card.file);
			} catch (err) {
				new Notice("删除失败：" + String(err));
				return;
			}
			this.armedPath = null;
			this.pickPath = null;
			this.openPaths.delete(card.file.path);
		} finally {
			this.busy = false;
			this.render();
		}
	}

	private startEdit(card: Card): void {
		this.edit = {
			path: card.file.path,
			title: card.rawTitle,
			detail: card.detail,
			focus: "title",
		};
		this.pickPath = null;
		this.armedPath = null;
		this.composing = false;
		this.render();
	}

	private cancelEdit(): void {
		this.edit = null;
		this.render();
	}

	private async updateCard(card: Card, title: string, detail: string): Promise<void> {
		if (this.busy) return;
		const t = title.trim();
		if (!t) {
			new Notice("题目不能为空");
			return;
		}
		this.busy = true;
		try {
			let raw = "";
			try {
				raw = await this.app.vault.read(card.file);
			} catch (err) {
				new Notice("读取失败：" + String(err));
				return;
			}
			const content = rebuildNote(raw, t, detail, card.created);
			try {
				await this.app.vault.modify(card.file, content);
			} catch (err) {
				new Notice("保存失败：" + String(err));
				return;
			}
			this.edit = null;
			this.savedPath = card.file.path;
			new Notice("已保存修改");
		} finally {
			this.busy = false;
			this.render();
		}
	}

	// ---------- 键盘 ----------

	private onKey(e: KeyboardEvent): void {
		if (!this.composing && !this.edit) return;
		const t = e.target as HTMLElement | null;
		if (!t || !this.root || !this.root.contains(t)) return;
		if (!t.classList.contains("qp-input") && !t.classList.contains("qp-textarea")) {
			return;
		}
		const inEdit =
			t.classList.contains("qp-edit-title") ||
			t.classList.contains("qp-edit-detail");

		if (e.key === "Escape") {
			e.preventDefault();
			e.stopPropagation();
			if (inEdit) this.cancelEdit();
			else this.cancelCompose();
			return;
		}
		if (e.key !== "Enter") return;

		const plain = !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey;
		const isTitle = t.classList.contains("qp-input");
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

		if (inEdit && this.edit) {
			const card = this.editCardRef;
			if (card) this.updateCard(card, this.edit.title, this.edit.detail);
		} else {
			this.addCard();
		}
	}

	// ---------- 渲染 ----------

	private buildComposeForm(): HTMLElement {
		const form = el("div", "qp-form qp-compose");
		this.composeForm = form;

		const tInput = el("input", "qp-input qp-new-title");
		tInput.type = "text";
		tInput.placeholder = "题目（一句话）";
		tInput.value = this.draftTitle;
		tInput.addEventListener("input", () => {
			this.draftTitle = tInput.value;
		});
		tInput.addEventListener("focus", () => {
			this.composeFocus = "title";
		});
		tInput.addEventListener("blur", (e) => {
			if (this.composeFocus === "title") this.composeFocus = null;
			this.flushIfFocusLeft(e);
		});
		form.appendChild(tInput);

		const dArea = el("textarea", "qp-textarea qp-new-desc");
		dArea.rows = 3;
		dArea.placeholder = "详情（可多行，可留空）";
		dArea.value = this.draftDetail;
		dArea.addEventListener("input", () => {
			this.draftDetail = dArea.value;
		});
		dArea.addEventListener("focus", () => {
			this.composeFocus = "detail";
		});
		dArea.addEventListener("blur", (e) => {
			if (this.composeFocus === "detail") this.composeFocus = null;
			this.flushIfFocusLeft(e);
		});
		form.appendChild(dArea);

		const row = el("div", "qp-form-row");
		row.appendChild(
			el("span", "qp-hint", "题目回车记录 · 详情 Ctrl+Enter 记录 · Esc 取消")
		);
		const btns = el("div", "qp-form-btns");
		const bCancel = el("button", "qp-btn", "取消");
		bCancel.type = "button";
		bCancel.addEventListener("click", () => this.cancelCompose());
		btns.appendChild(bCancel);
		const bAdd = el("button", "qp-btn qp-btn-primary", "记录");
		bAdd.type = "button";
		bAdd.addEventListener("click", () => this.addCard());
		btns.appendChild(bAdd);
		row.appendChild(btns);
		form.appendChild(row);

		if (this.composeFocus === "detail") {
			window.setTimeout(() => dArea.focus(), 0);
		} else if (this.composeFocus === "title") {
			window.setTimeout(() => tInput.focus(), 0);
		}

		form.appendChild(el("div", "qp-draft-note", this.draftNote()));

		return form;
	}

	/** 表单底部那行说明：草稿到底存在哪 */
	private draftNote(): string {
		if (this.store) {
			return (
				"草稿存在本笔记，点「记录」才写入「" +
				this.s.padFolder +
				"」"
			);
		}
		if (this.foreignBlock) {
			return "这个代码块里已有其它内容，草稿不会保存";
		}
		return "侧栏里的草稿不会保存";
	}

	private buildAddButton(): HTMLElement {
		const add = el("button", "qp-add");
		add.type = "button";
		add.setAttribute("aria-label", "记一条随手记");
		add.appendChild(el("span", "qp-add-plus", "+"));
		add.appendChild(el("span", "qp-add-text", "记一条"));
		add.addEventListener("click", () => {
			this.composing = true;
			this.composeFocus = "title";
			this.edit = null;
			this.editCardRef = null;
			this.render();
		});
		return add;
	}

	private buildEditCard(card: Card): HTMLElement {
		const node = el("div", "qp-card qp-editing");
		const edit = this.edit;
		if (!edit) return node;
		this.editCardRef = card;

		const head = el("div", "qp-card-head");
		head.appendChild(el("div", "qp-card-title", "修改中"));
		head.appendChild(el("div", "qp-card-time", card.created));
		node.appendChild(head);

		const eTitle = el("input", "qp-input qp-edit-title");
		eTitle.type = "text";
		eTitle.value = edit.title;
		eTitle.addEventListener("input", () => {
			if (this.edit) this.edit.title = eTitle.value;
		});
		eTitle.addEventListener("focus", () => {
			if (this.edit) this.edit.focus = "title";
		});
		node.appendChild(eTitle);

		const eDetail = el("textarea", "qp-textarea qp-edit-detail");
		eDetail.rows = 4;
		eDetail.value = edit.detail;
		eDetail.addEventListener("input", () => {
			if (this.edit) this.edit.detail = eDetail.value;
		});
		eDetail.addEventListener("focus", () => {
			if (this.edit) this.edit.focus = "detail";
		});
		node.appendChild(eDetail);

		const acts = el("div", "qp-card-actions qp-edit-actions");
		const bCancel = el("button", "qp-btn", "取消");
		bCancel.type = "button";
		bCancel.addEventListener("click", () => this.cancelEdit());
		acts.appendChild(bCancel);
		const bOk = el("button", "qp-btn qp-btn-primary", "保存修改");
		bOk.type = "button";
		bOk.addEventListener("click", () => {
			if (this.edit) this.updateCard(card, this.edit.title, this.edit.detail);
		});
		acts.appendChild(bOk);
		node.appendChild(acts);

		if (edit.focus === "detail") {
			window.setTimeout(() => eDetail.focus(), 0);
		} else {
			window.setTimeout(() => eTitle.focus(), 0);
		}

		return node;
	}

	/** 编辑图标：hover 才出现，删除确认期间不渲染 */
	private buildEditIcon(card: Card): HTMLButtonElement {
		const b = el("button", "qp-edit-icon", "✎");
		b.type = "button";
		b.title = "修改";
		b.setAttribute("aria-label", "修改这条随手记");
		b.addEventListener("click", () => this.startEdit(card));
		return b;
	}

	private buildCard(card: Card): HTMLElement {
		const node = el("div", "qp-card");
		if (this.freshPath === card.file.path) node.classList.add("qp-enter");
		if (this.savedPath === card.file.path) node.classList.add("qp-saved");
		this.nodes.set(card.file.path, node);

		const armed = this.armedPath === card.file.path;
		const saving = this.pickPath === card.file.path;

		// 删除确认期间收起编辑入口，避免误触
		const bEdit = armed ? null : this.buildEditIcon(card);

		const head = el("div", "qp-card-head");
		head.appendChild(el("div", "qp-card-title", card.title));
		// 没有详情就没有「内容」可贴，图标退回标题行，保证仍然能编辑
		if (!card.detail && bEdit) head.appendChild(bEdit);
		head.appendChild(el("div", "qp-card-time", card.created));
		node.appendChild(head);

		if (card.detail) {
			const body = el("div", "qp-card-body");

			// 点内容 = 展开/收起（超过 4 行会折叠）
			const d = el("div", "qp-card-detail", card.detail);
			if (this.openPaths.has(card.file.path)) d.classList.add("qp-open");
			d.addEventListener("click", () => {
				if (this.openPaths.has(card.file.path)) {
					this.openPaths.delete(card.file.path);
				} else {
					this.openPaths.add(card.file.path);
				}
				d.classList.toggle("qp-open");
			});
			body.appendChild(d);

			// 编辑图标贴在内容右边，鼠标移到卡片上才出现
			if (bEdit) body.appendChild(bEdit);
			node.appendChild(body);
		}

		const acts = el("div", "qp-card-actions");

		// 删除确认期间只留删除按钮
		if (!armed) {
			const bSave = el("button", "qp-btn", saving ? "取消保存" : "保存为笔记");
			bSave.type = "button";
			if (saving) bSave.classList.add("qp-active");
			bSave.addEventListener("click", () => {
				this.pickPath = saving ? null : card.file.path;
				this.armedPath = null;
				this.render();
			});
			acts.appendChild(bSave);
		}

		const bDel = el("button", "qp-btn qp-btn-danger", armed ? "确认删除？" : "删除");
		bDel.type = "button";
		if (armed) bDel.classList.add("qp-armed");
		bDel.addEventListener("click", () => {
			if (this.armedPath === card.file.path) {
				if (this.armTimer !== null) window.clearTimeout(this.armTimer);
				this.delCard(card);
				return;
			}
			this.armedPath = card.file.path;
			this.pickPath = null;
			this.render();
			if (this.armTimer !== null) window.clearTimeout(this.armTimer);
			this.armTimer = window.setTimeout(() => {
				this.armTimer = null;
				if (this.armedPath === card.file.path) {
					this.armedPath = null;
					this.render();
				}
			}, 3000);
		});
		acts.appendChild(bDel);
		node.appendChild(acts);

		if (saving) {
			node.appendChild(this.buildPickPanel(card));
		}

		return node;
	}

	private buildPickPanel(card: Card): HTMLElement {
		const pick = el("div", "qp-pick");

		const rowCat = el("div", "qp-pick-row");
		rowCat.appendChild(el("span", "qp-pick-label", "保存到："));
		const sel = el("select", "qp-select");
		for (const name of this.categories()) {
			const o = el("option", undefined, name);
			o.value = name;
			sel.appendChild(o);
		}
		sel.value = this.s.inboxFolder;
		rowCat.appendChild(sel);
		pick.appendChild(rowCat);

		const rowAct = el("div", "qp-pick-actions");
		const cancel = el("button", "qp-btn", "取消");
		cancel.type = "button";
		cancel.addEventListener("click", () => {
			this.pickPath = null;
			this.render();
		});
		rowAct.appendChild(cancel);

		const ok = el("button", "qp-btn qp-btn-primary", "确认保存");
		ok.type = "button";
		ok.addEventListener("click", () => this.saveAsNote(card, sel.value));
		rowAct.appendChild(ok);
		pick.appendChild(rowAct);

		return pick;
	}

	render(): void {
		if (!this.mounted || !this.root || this.busy) return;
		const root = this.root;
		const seq = ++this.renderSeq;
		root.replaceChildren();
		this.nodes.clear();

		if (!this.plugin.isModuleActive("pad")) {
			root.appendChild(
				el(
					"div",
					"qp-disabled",
					"随手记模块已停用。设置 → 第三方插件 → " +
						this.plugin.variant.name +
						" → 打开「启用随手记」。"
				)
			);
			return;
		}

		const list = el("div", "qp-cards");
		if (this.composing) {
			list.appendChild(this.buildComposeForm());
		} else {
			this.composeForm = null;
			list.appendChild(this.buildAddButton());
		}
		root.appendChild(list);

		void this.loadCards().then((cards) => {
			// 期间若又渲染过或已卸载，丢弃这次结果，避免往旧容器里塞节点
			if (!this.mounted || !this.root || seq !== this.renderSeq) return;
			if (this.edit && !cards.some((c) => c.file.path === this.edit?.path)) {
				this.edit = null;
				this.editCardRef = null;
			}
			for (const card of cards) {
				if (this.edit && this.edit.path === card.file.path) {
					list.appendChild(this.buildEditCard(card));
				} else {
					list.appendChild(this.buildCard(card));
				}
			}
			if (!cards.length && !this.composing) {
				list.appendChild(
					el("div", "qp-empty", "还没有随手记。点左上角的「+」记一条。")
				);
			}
			this.freshPath = null;
			this.savedPath = null;
		});
	}
}
