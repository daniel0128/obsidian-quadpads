import { ItemView, WorkspaceLeaf } from "obsidian";
import type QuadPadsPlugin from "./main";
import { QuadrantBoard } from "./quadrant-board";

export const QUADRANT_VIEW = "quadpads-quadrant";

/** 侧栏里的四象限视图。逻辑全在 QuadrantBoard 里，这里只负责生命周期。 */
export class QuadrantView extends ItemView {
	plugin: QuadPadsPlugin;
	private board: QuadrantBoard | null = null;

	constructor(leaf: WorkspaceLeaf, plugin: QuadPadsPlugin) {
		super(leaf);
		this.plugin = plugin;
	}

	getViewType(): string {
		return QUADRANT_VIEW;
	}

	getDisplayText(): string {
		return "四象限";
	}

	getIcon(): string {
		return "grid";
	}

	async onOpen(): Promise<void> {
		this.board = new QuadrantBoard(this.app, this.plugin, this.contentEl);
		this.board.mount();
	}

	async onClose(): Promise<void> {
		this.board?.destroy();
		this.board = null;
	}
}
