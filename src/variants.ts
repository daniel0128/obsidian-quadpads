import raw from "../variants.json";
import type { ModuleName } from "./settings";

/** 由 esbuild define 注入 */
declare global {
	const __QUADPADS_HAS_QUADRANT__: boolean;
	const __QUADPADS_HAS_PAD__: boolean;
}
declare const __QUADPADS_VARIANT__: VariantName;

export type VariantName = keyof typeof raw;

export interface VariantDef {
	/** 插件 id，也是仓库名与 .obsidian/plugins 下的目录名 */
	id: string;
	/** manifest.name */
	name: string;
	/** manifest.description */
	description: string;
	/** 这个变体包含哪些模块 */
	modules: ModuleName[];
	/** 是否显示「启用四象限 / 启用随手记」开关（仅全量包） */
	showModuleSwitches: boolean;
}

export const VARIANTS = raw as Record<VariantName, VariantDef>;
export const VARIANT_NAMES = Object.keys(raw) as VariantName[];

/** 当前构建产物对应的变体 */
export function currentVariant(): VariantDef {
	return VARIANTS[__QUADPADS_VARIANT__];
}
