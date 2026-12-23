import { ItemView, WorkspaceLeaf } from "obsidian";
import type QuadPadsPlugin from "./main";
import { PadBoard } from "./pad-board";

export const PAD_VIEW = "quadpads-pad";

/** 侧栏里的随手记视图。逻辑全在 PadBoard 里，这里只负责生命周期。 */
export class PadView extends ItemView {
	plugin: QuadPadsPlugin;
	private board: PadBoard | null = null;

	constructor(leaf: WorkspaceLeaf, plugin: QuadPadsPlugin) {
		super(leaf);
		this.plugin = plugin;
	}

	getViewType(): string {
		return PAD_VIEW;
	}

	getDisplayText(): string {
		return "随手记";
	}

	getIcon(): string {
		return "notebook-pen";
	}

	async onOpen(): Promise<void> {
		this.board = new PadBoard(this.app, this.plugin, this.contentEl);
		this.board.mount();
	}

	async onClose(): Promise<void> {
		this.board?.destroy();
		this.board = null;
	}
}
