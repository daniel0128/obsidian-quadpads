import { MarkdownRenderChild } from "obsidian";
import type QuadPadsPlugin from "./main";
import { QuadrantBoard } from "./quadrant-board";
import { PadBoard } from "./pad-board";
import { PAD_LANG } from "./draft";
import { el } from "./utils";

/** 笔记正文里可用的代码块语言名 */
export const EMBED_QUADRANT = "quadpads-quadrant";
export const EMBED_PAD = PAD_LANG;

interface Mountable {
	mount(): void;
	destroy(): void;
}

/**
 * 把面板挂进 Markdown 预览区。
 *
 * 用 MarkdownRenderChild 而不是裸 DOM：笔记重新渲染（改源码、切换视图、
 * 关闭标签页）时 Obsidian 会卸载这个 child，onunload 里销毁面板，
 * 否则事件监听和 document 键盘监听会越积越多。
 */
class BoardChild extends MarkdownRenderChild {
	private board: Mountable | null = null;
	private make: (host: HTMLElement) => Mountable;

	constructor(containerEl: HTMLElement, make: (host: HTMLElement) => Mountable) {
		super(containerEl);
		this.make = make;
	}

	onload(): void {
		const host = el("div", "qp-embed");
		this.containerEl.replaceChildren(host);
		this.board = this.make(host);
		this.board.mount();
	}

	onunload(): void {
		this.board?.destroy();
		this.board = null;
	}
}

/**
 * 注册正文代码块处理器。
 *
 *     ```quadpads-quadrant
 *     ```
 *
 *     ```quadpads-pad
 *     ```
 *
 * 四象限代码块的内容会被忽略。随手记代码块的内容由 QuadPads 接管，
 * 用来存没记完的草稿——所以点「记录」之前不会在随手记文件夹里产生文件。
 * 只注册当前变体包含的模块；全量包里模块停用时面板自己显示提示。
 */
export function registerEmbeds(plugin: QuadPadsPlugin): void {
	if (__QUADPADS_HAS_QUADRANT__) {
		plugin.registerMarkdownCodeBlockProcessor(
			EMBED_QUADRANT,
			(_source, blockEl, ctx) => {
				ctx.addChild(
					new BoardChild(blockEl, (host) =>
						new QuadrantBoard(plugin.app, plugin, host)
					)
				);
			}
		);
	}

	if (__QUADPADS_HAS_PAD__) {
		plugin.registerMarkdownCodeBlockProcessor(EMBED_PAD, (source, blockEl, ctx) => {
			ctx.addChild(
				new BoardChild(blockEl, (host) =>
					new PadBoard(plugin.app, plugin, host, {
						source,
						sourcePath: ctx.sourcePath,
						getHint: () => ctx.getSectionInfo(blockEl)?.lineStart ?? null,
					})
				)
			);
		});
	}
}
