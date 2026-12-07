// Lints shell/*.css with the site's stylelint and config, so the rules are upstream's
// and this repo needs no dependencies of its own. Falls back to the manager's
// configured Tools source when the customizer site checkout isn't present.
import {existsSync} from "node:fs";
import {spawnSync} from "node:child_process";
import path from "node:path";
import {imageRoot, repoRoot, siteRoot} from "./paths.mjs";

const candidates = [...new Set([siteRoot(), imageRoot].filter(Boolean))];
const match = candidates
	.map(dir => ({
		dir,
		bin: path.join(dir, "node_modules", "stylelint", "bin", "stylelint.mjs"),
		config: path.join(dir, ".stylelintrc.json"),
	}))
	.find(({bin, config}) => existsSync(bin) && existsSync(config));

if (!match) {
	console.log(`lint:css skipped (no upstream checkout with stylelint found in ${candidates.join(", ")})`);
	process.exit(0);
}

const {status} = spawnSync(
	process.execPath,
	[match.bin, "--config", match.config, "shell/*.css"],
	{cwd: repoRoot, stdio: "inherit"},
);
process.exitCode = status ?? 1;
