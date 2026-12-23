import esbuild from "esbuild";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const stub = {
	name: "obsidian-stub",
	setup(build) {
		build.onResolve({ filter: /^obsidian$/ }, () => ({
			path: path.join(here, "obsidian-stub.mjs"),
		}));
	},
};

await esbuild.build({
	stdin: {
		contents:
			'export * from "./src/utils";\nexport * from "./src/settings";\nexport * from "./src/draft";\nexport { TFile, TFolder } from "obsidian";',
		resolveDir: path.join(here, ".."),
		loader: "ts",
	},
	bundle: true,
	format: "esm",
	target: "es2020",
	outfile: path.join(here, ".utils.bundle.mjs"),
	plugins: [stub],
	logLevel: "warning",
});
console.log("bundled src/utils.ts + src/settings.ts → tests/.utils.bundle.mjs");
