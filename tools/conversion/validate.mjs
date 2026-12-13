// Offline homebrew schema validation (the upstream test-json-brew fetches schemas from GitHub).
// Usage: node tools/conversion/validate.mjs <brew.json> [path/to/5etools-utils/schema/brew]
// Default schema dir: ../5e/node_modules/5etools-utils/schema/brew (sibling site checkout).
import fs from "node:fs";
import path from "node:path";
import {pathToFileURL, fileURLToPath} from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(process.argv[3] || path.join(here, "../../../5e/node_modules/5etools-utils/schema/brew"));
const {UtilAjv} = await import(pathToFileURL(path.join(root, "../../lib/UtilAjv.js")).href);
const ajv = UtilAjv.getValidator();
const walk = d => fs.readdirSync(d, {withFileTypes: true}).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith(".json") ? [path.join(d, e.name)] : []);
const files = walk(root);
for (const f of files) {
	const s = JSON.parse(fs.readFileSync(f, "utf8"));
	try { ajv.addSchema(s, path.relative(root, f).replaceAll("\\", "/")); } catch { /* duplicate id */ }
}
// stub remote $refs (e.g. the Neptunium scene schemas) with permissive schemas
const ext = {};
for (const f of files) for (const m of fs.readFileSync(f, "utf8").matchAll(/"(https:\/\/[^"#]+\.json)#\/\$defs\/([^"]+)"/g)) (ext[m[1]] ||= new Set()).add(m[2]);
for (const [url, defs] of Object.entries(ext)) if (!ajv.getSchema(url)) ajv.addSchema({$id: url, $defs: Object.fromEntries([...defs].map(d => [d, {}]))});
const validate = ajv.getSchema("homebrew.json");
const ok = validate(JSON.parse(fs.readFileSync(process.argv[2], "utf8")));
if (ok) { console.log("VALID"); process.exit(0); }
// ajv stops at the first failing branch per entity: the FIRST error line is the real cause; fix and re-run.
const seen = new Set();
for (const e of validate.errors) {
	const k = e.instancePath.replace(/\/\d+/g, "/#") + " " + e.message;
	if (seen.has(k)) continue; seen.add(k);
	console.log(e.instancePath, e.message, JSON.stringify(e.params).slice(0, 200));
}
process.exit(1);
