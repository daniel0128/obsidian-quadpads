export interface QuadPadsSettings {
	/** 是否启用四象限模块 */
	enableQuadrant: boolean;
	/** 是否启用随手记模块 */
	enablePad: boolean;
	/** 四象限读取的文件夹 */
	quadrantFolder: string;
	/** 随手记卡片存放的文件夹 */
	padFolder: string;
	/** 保存为笔记时的默认类别 */
	inboxFolder: string;
	/** 类别下拉里要排除的顶层文件夹，逗号分隔 */
	excludeFolders: string;
	/** 四个象限的取值，顺序固定：左上、右上、左下、右下 */
	quadrantKeys: string;
	/** 新增条目时默认选中的象限（填象限取值本身） */
	defaultQuadrant: string;
	/** frontmatter 字段名 */
	titleField: string;
	descField: string;
	quadrantField: string;
	statusField: string;
	dueField: string;
}

export const DEFAULT_SETTINGS: QuadPadsSettings = {
	enableQuadrant: true,
	enablePad: true,
	quadrantFolder: "20-项目",
	padFolder: "05-随手记",
	inboxFolder: "10-收件箱",
	excludeFolders: "00-工作台, 90-模板, 99-附件",
	quadrantKeys: "重要且紧急, 重要不紧急, 紧急不重要, 不重要不紧急",
	defaultQuadrant: "重要不紧急",
	titleField: "title",
	descField: "desc",
	quadrantField: "quadrant",
	statusField: "status",
	dueField: "due",
};

/** 解析逗号分隔列表，去空白、去空项 */
export function splitList(raw: string): string[] {
	return raw
		.split(",")
		.map((s) => s.trim())
		.filter((s) => s.length > 0);
}

export type ModuleName = "quadrant" | "pad";

/** 某个模块是否启用。未知模块名一律视为停用。 */
export function moduleEnabled(s: QuadPadsSettings, mod: ModuleName): boolean {
	if (mod === "quadrant") return s.enableQuadrant !== false;
	if (mod === "pad") return s.enablePad !== false;
	return false;
}
