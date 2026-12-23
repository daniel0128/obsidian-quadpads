import { App, Notice, Plugin, PluginSettingTab, Setting, WorkspaceLeaf } from "obsidian";
import { DEFAULT_SETTINGS, moduleEnabled, ModuleName, QuadPadsSettings } from "./settings";
import { QuadrantView, QUADRANT_VIEW } from "./quadrant-view";
import { PadView, PAD_VIEW } from "./pad-view";
import { registerEmbeds } from "./embed";
import { currentVariant, VariantDef } from "./variants";

interface ModuleDef {
	mod: ModuleName;
	type: string;
	icon: string;
	label: string;
	commandId: string;
}

const MODULES: ModuleDef[] = [
	{
		mod: "quadrant",
		type: QUADRANT_VIEW,
		icon: "grid",
		label: "打开四象限",
		commandId: "open-quadrant",
	},
	{
		mod: "pad",
		type: PAD_VIEW,
		icon: "notebook-pen",
		label: "打开随手记",
		commandId: "open-pad",
	},
];

export default class QuadPadsPlugin extends Plugin {
	readonly variant: VariantDef = currentVariant();
	settings: QuadPadsSettings = { ...DEFAULT_SETTINGS };
	private ribbonEls = new Map<ModuleName, HTMLElement>();
	private boardListeners = new Set<() => void>();

	/** 模块在当前变体里是否存在且启用。单模块包不受设置开关影响 */
	isModuleActive(mod: ModuleName): boolean {
		if (!this.variant.modules.includes(mod)) return false;
		if (!this.variant.showModuleSwitches) return true;
		return moduleEnabled(this.settings, mod);
	}

	async onload(): Promise<void> {
		await this.loadSettings();

		// 视图总是注册：Obsidian 恢复上次的工作区布局时，
		// 未注册的视图类型会让布局整个报错。停用的模块由视图自己显示提示。
		if (__QUADPADS_HAS_QUADRANT__) {
			this.registerView(
				QUADRANT_VIEW,
				(leaf: WorkspaceLeaf) => new QuadrantView(leaf, this)
			);
		}
		if (__QUADPADS_HAS_PAD__) {
			this.registerView(PAD_VIEW, (leaf: WorkspaceLeaf) => new PadView(leaf, this));
		}

		for (const m of this.activeModules()) {
			this.addCommand({
				id: m.commandId,
				name: m.label,
				callback: () => this.activate(m),
			});
		}

		this.syncRibbon();
		this.addSettingTab(new QuadPadsSettingTab(this.app, this));

		// 笔记正文里的 ```quadpads-quadrant / ```quadpads-pad 代码块
		registerEmbeds(this);
	}

	onunload(): void {
		// 视图由 Obsidian 负责销毁；视图内部监听在各自的 onClose 里移除
	}

	private activeModules(): ModuleDef[] {
		return MODULES.filter((m) => this.variant.modules.includes(m.mod));
	}

	async loadSettings(): Promise<void> {
		const data = (await this.loadData()) as Partial<QuadPadsSettings> | null;
		this.settings = { ...DEFAULT_SETTINGS, ...(data ?? {}) };
	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
		this.notifySettingsChanged();
	}

	/**
	 * 面板订阅设置变更。返回取消订阅函数。
	 * 正文里的代码块不会因为设置改动而重新渲染，需要主动通知。
	 */
	onSettingsChanged(cb: () => void): () => void {
		this.boardListeners.add(cb);
		return () => this.boardListeners.delete(cb);
	}

	private notifySettingsChanged(): void {
		for (const cb of this.boardListeners) cb();
	}

	/** 按当前开关重建左侧栏图标。停用的模块不显示图标。 */
	syncRibbon(): void {
		for (const el of this.ribbonEls.values()) el.remove();
		this.ribbonEls.clear();
		for (const m of this.activeModules()) {
			if (!this.isModuleActive(m.mod)) continue;
			const el = this.addRibbonIcon(m.icon, m.label, () => this.activate(m));
			this.ribbonEls.set(m.mod, el);
		}
	}

	/** 关掉某个模块时，把它已经打开的视图一并关掉 */
	closeViews(mod: ModuleName): void {
		const def = MODULES.find((m) => m.mod === mod);
		if (!def || !this.variant.modules.includes(mod)) return;
		for (const leaf of this.app.workspace.getLeavesOfType(def.type)) {
			leaf.detach();
		}
	}

	async activate(def: ModuleDef): Promise<void> {
		if (!this.isModuleActive(def.mod)) {
			new Notice(
				`「${def.label.replace("打开", "")}」模块已停用，可在设置 → ${this.variant.name} 里开启`
			);
			return;
		}
		const existing = this.app.workspace.getLeavesOfType(def.type);
		if (existing.length > 0) {
			await this.app.workspace.revealLeaf(existing[0]);
			return;
		}
		const leaf = this.app.workspace.getRightLeaf(false);
		if (!leaf) return;
		await leaf.setViewState({ type: def.type, active: true });
		await this.app.workspace.revealLeaf(leaf);
	}
}

class QuadPadsSettingTab extends PluginSettingTab {
	plugin: QuadPadsPlugin;

	constructor(app: App, plugin: QuadPadsPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();

		const save = async () => {
			await this.plugin.saveSettings();
		};

		const has = (mod: ModuleName) => this.plugin.variant.modules.includes(mod);

		if (this.plugin.variant.showModuleSwitches) {
			new Setting(containerEl).setName("模块").setHeading();

			new Setting(containerEl)
				.setName("启用四象限")
				.setDesc("关掉后左侧栏不再显示图标，命令面板里打开会提示已停用。")
				.addToggle((t) =>
					t
						.setValue(moduleEnabled(this.plugin.settings, "quadrant"))
						.onChange(async (v) => {
							this.plugin.settings.enableQuadrant = v;
							await save();
							this.plugin.syncRibbon();
							if (!v) this.plugin.closeViews("quadrant");
						})
				);

			new Setting(containerEl)
				.setName("启用随手记")
				.setDesc("关掉后左侧栏不再显示图标，命令面板里打开会提示已停用。")
				.addToggle((t) =>
					t
						.setValue(moduleEnabled(this.plugin.settings, "pad"))
						.onChange(async (v) => {
							this.plugin.settings.enablePad = v;
							await save();
							this.plugin.syncRibbon();
							if (!v) this.plugin.closeViews("pad");
						})
				);
		}

		new Setting(containerEl).setName("文件夹").setHeading();

		if (has("quadrant")) {
			new Setting(containerEl)
				.setName("四象限读取的文件夹")
				.setDesc("看板只读取这个文件夹下的笔记。留空则读取整个库。")
				.addText((t) =>
					t.setValue(this.plugin.settings.quadrantFolder).onChange(async (v) => {
						this.plugin.settings.quadrantFolder = v.trim();
						await save();
					})
				);
		}

		if (has("pad")) {
			new Setting(containerEl)
				.setName("随手记卡片文件夹")
				.setDesc("随手记的卡片文件存放在这里。")
				.addText((t) =>
					t.setValue(this.plugin.settings.padFolder).onChange(async (v) => {
						this.plugin.settings.padFolder = v.trim();
						await save();
					})
				);

			new Setting(containerEl)
				.setName("默认类别")
				.setDesc("保存为笔记时下拉框的默认值。")
				.addText((t) =>
					t.setValue(this.plugin.settings.inboxFolder).onChange(async (v) => {
						this.plugin.settings.inboxFolder = v.trim();
						await save();
					})
				);

			new Setting(containerEl)
				.setName("排除的文件夹")
				.setDesc("类别下拉里不显示的顶层文件夹，逗号分隔。")
				.addText((t) =>
					t.setValue(this.plugin.settings.excludeFolders).onChange(async (v) => {
						this.plugin.settings.excludeFolders = v;
						await save();
					})
				);
		}

		if (has("quadrant")) {
			new Setting(containerEl).setName("象限").setHeading();

			new Setting(containerEl)
				.setName("象限取值")
				.setDesc(
					"四个象限的取值，顺序固定为左上、右上、左下、右下，逗号分隔。笔记的象限字段必须与之一字不差。"
				)
				.addText((t) =>
					t.setValue(this.plugin.settings.quadrantKeys).onChange(async (v) => {
						this.plugin.settings.quadrantKeys = v;
						await save();
					})
				);

			new Setting(containerEl)
				.setName("默认象限")
				.setDesc("新增条目时默认选中的象限。")
				.addText((t) =>
					t.setValue(this.plugin.settings.defaultQuadrant).onChange(async (v) => {
						this.plugin.settings.defaultQuadrant = v.trim();
						await save();
					})
				);
		}

		new Setting(containerEl).setName("Frontmatter 字段").setHeading();

		// 只取值为 string 的设置键，排除新增的布尔开关
		type StringFieldKey = {
			[K in keyof QuadPadsSettings]: QuadPadsSettings[K] extends string ? K : never;
		}[keyof QuadPadsSettings];

		const fields: Array<[StringFieldKey, string, string]> = [
			["titleField", "标题字段", "卡片标题读这个字段，缺省用文件名。"],
		];
		if (has("quadrant")) {
			fields.push(
				["descField", "描述字段", "四象限卡片上的描述文本。"],
				["quadrantField", "象限字段", "拖拽换象限时改写这个字段。"],
				["statusField", "状态字段", "卡片上显示的状态标签。"],
				["dueField", "截止字段", "卡片上显示的截止日期。"]
			);
		}

		for (const [key, name, desc] of fields) {
			new Setting(containerEl)
				.setName(name)
				.setDesc(desc)
				.addText((t) =>
					t.setValue(this.plugin.settings[key]).onChange(async (v) => {
						this.plugin.settings[key] = v.trim();
						await save();
					})
				);
		}
	}
}
