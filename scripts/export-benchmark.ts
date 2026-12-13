/**
 * scripts/export-benchmark.ts — score the Foundry exporter against a reference compendium.
 *
 * Usage:
 *   node --experimental-strip-types --no-warnings scripts/export-benchmark.ts <brew.json> <reference.json> [--diffs out.json] [--rules 2014|2024]
 *
 * <brew.json> is a homebrew file, or a site data file such as spells-xphb.json.
 * <reference.json> is a compendium's documents as `toObject()` data; FOUNDRY-EXPORT.md
 * has the console line that saves one. Prints the share of compared fields that
 * agree, how many documents are identical, and which fields disagree most.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import {
  brewRules,
  brewSource,
  compareSpells,
  exportForFoundry,
} from '../src/lib/engine/export/index.ts';

const args = process.argv.slice(2);
const flag = (name: string): string | undefined => {
  const i = args.indexOf(name);
  return i >= 0 ? args.splice(i, 2)[1] : undefined;
};
const diffsPath = flag('--diffs');
const rules = flag('--rules') as '2014' | '2024' | undefined;
const [brewPath, refPath] = args;
if (!brewPath || !refPath) {
  console.error(
    'Usage: export-benchmark.ts <brew.json> <reference.json> [--diffs out.json] [--rules 2014|2024]',
  );
  process.exit(2);
}

const brew = JSON.parse(readFileSync(brewPath, 'utf8')) as Record<
  string,
  unknown
>;
const reference = JSON.parse(readFileSync(refPath, 'utf8')) as Record<
  string,
  unknown
>[];
const source = brewSource(brew);
const exported = exportForFoundry(brew, {
  source: source.json ? source : { json: 'X', abbreviation: 'X', full: 'X' },
  rules: rules ?? brewRules(brew),
});
const ours = exported.packs.flatMap((p) => p.documents.map((d) => d.data));
const report = compareSpells(ours, reference);

console.log(
  `${(report.agreement * 100).toFixed(1)}% of fields agree · ${report.identical} of ${report.compared} documents identical` +
    ` · ${report.onlyOurs.length} only ours · ${report.onlyReference.length} only in the reference`,
);
for (const [field, n] of report.byField)
  console.log(`  ${field.padEnd(22)} ${n}`);
if (exported.failed.length)
  console.log(
    `Couldn't build: ${exported.failed.map((f) => f.name).join(', ')}`,
  );
if (diffsPath) writeFileSync(diffsPath, JSON.stringify(report, null, 1));
