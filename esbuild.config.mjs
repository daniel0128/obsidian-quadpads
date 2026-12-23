import esbuild from "esbuild";
import process from "process";
import builtins from "builtin-modules";

const banner = `/*
QuadPads - workbench building blocks for your vault.
Source: https://github.com/daniel0128/obsidian-quadpads
*/`;

const production = process.argv[2] === "production";
const variant = process.env.QUADPADS_VARIANT || "full";
const def = JSON.parse(
	(await import("node:fs")).readFileSync(
		new URL("./variants.json", import.meta.url),
		"utf8"
	)
)[variant];

const context = await esbuild.context({
	banner: { js: banner },
	define: {
		__QUADPADS_VARIANT__: JSON.stringify(variant),
		__QUADPADS_HAS_QUADRANT__: String(def.modules.includes("quadrant")),
		__QUADPADS_HAS_PAD__: String(def.modules.includes("pad")),
	},
	entryPoints: ["src/main.ts"],
	bundle: true,
	external: [
		"obsidian",
		"electron",
		"@codemirror/autocomplete",
		"@codemirror/collab",
		"@codemirror/commands",
		"@codemirror/language",
		"@codemirror/lint",
		"@codemirror/search",
		"@codemirror/state",
		"@codemirror/view",
		"@lezer/common",
		"@lezer/highlight",
		"@lezer/lr",
		...builtins,
	],
	format: "cjs",
	target: "es2018",
	logLevel: "info",
	sourcemap: production ? false : "inline",
	treeShaking: true,
	outfile: "main.js",
	minify: production,
});

if (production) {
	await context.rebuild();
	process.exit(0);
} else {
	await context.watch();
}
