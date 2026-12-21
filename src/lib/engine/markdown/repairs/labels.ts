// Generated copy of 5e-markdown src/repairs/labels.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * repairs/labels.ts — stat block and spell labels, and drop caps.
 *
 * marker reads the bold labels of stat blocks and spells from the page's
 * fonts, and gets a few things wrong in the same way across books: a stat
 * block field becomes a heading, a label's bold covers only the colon or
 * splits a word, and a drop cap either fuses with its word ("Asmall") or
 * stands alone as a one-letter paragraph. An italic name with an accented
 * letter is split around it ("*Westem*ä*r*").
 */
import type { RepairLog } from '../log.ts';
import { replaceCount } from '../text.ts';

const STAT_FIELDS =
  'Armour Class|Armor Class|Hit Points|Speed|Saving Throws|Skills|Damage Resistances|Damage Immunities|Damage Vulnerabilities|Condition Immunities|Senses|Languages|Challenge';
const SPELL_FIELDS = 'Casting Time|Range|Components|Duration';

/** "#### **Armor Class** 12": a stat block field marked as a heading. */
export function statblockFieldHeadings(md: string, log?: RepairLog): string {
  const [out, n] = replaceCount(
    md,
    new RegExp(`^#{1,6}\\s+(\\*\\*(?:${STAT_FIELDS})\\*\\*.*)$`, 'gm'),
    '$1',
  );
  log?.add(
    'statblock-headings',
    'heading markers removed from stat block fields',
    n,
  );
  return out;
}

/**
 * Spell and stat block labels whose bold is in the wrong place:
 * "Casting Time**:** 1 action", "**Senses d**arkvision 60 ft.".
 */
export function splitBoldLabels(md: string, log?: RepairLog): string {
  let [out, n] = replaceCount(
    md,
    new RegExp(
      `^(${SPELL_FIELDS}|Researching the Spell|Available for)\\*\\*:\\*\\*`,
      'gm',
    ),
    '**$1:**',
  );
  let k: number;
  [out, k] = replaceCount(
    out,
    /\*\*(Armour Class|Armor Class|Hit Points|Speed|Saving Throws|Skills|Senses|Languages|Challenge)\s+([a-zA-Z])\*\*([a-z]+)/g,
    '**$1** $2$3',
  );
  log?.add('split-bold-labels', 'labels with misplaced bold fixed', n + k);
  return out;
}

/**
 * Spell labels the converter needs on their own line and in bold: a label glued
 * onto the previous line ("… V, S Range**:** 60 feet"), or plain "Range: 60 feet".
 */
export function spellLabelLines(md: string, log?: RepairLog): string {
  let [out, n] = replaceCount(
    md,
    /(?<=\S) (Range|Components|Duration)\*\*:\*\*/g,
    '\n\n**$1:**',
  );
  log?.add(
    'spell-labels-glued',
    'spell labels glued onto the previous line',
    n,
  );
  [out, n] = replaceCount(
    out,
    new RegExp(`^(${SPELL_FIELDS}):(?!\\*)`, 'gm'),
    '**$1:**',
  );
  log?.add('spell-labels-plain', 'plain spell labels made bold', n);
  return out;
}

/**
 * British label spellings ("Armour Class") as the American ones parsers look
 * for. Only the label changes; prose ("natural armour") is the book's text.
 */
export function americanLabels(md: string, log?: RepairLog): string {
  const [out, n] = replaceCount(md, /\bArmour Class\b/g, 'Armor Class');
  log?.add('american-labels', '"Armour Class" labels as "Armor Class"', n);
  return out;
}

// Only words that don't make a real word with the A: "long" and "new" are left
// out because "Along" and "Anew" are usually right as printed.
const FUSED_A =
  'small|few|large|great|single|hundred|short|tall|dark|vast|narrow|wide|massive|ancient|broken|ruined|stone|wooden|heavy|simple|strange|young|old|group|band|pair|dozen';

/** Drop caps: "Asmall chunk" (fused) and a lone capital letter between paragraphs. */
export function dropCaps(md: string, log?: RepairLog): string {
  let [out, n] = replaceCount(
    md,
    new RegExp(`\\bA(${FUSED_A})\\b`, 'g'),
    'A $1',
  );
  let k: number;
  [out, k] = replaceCount(out, /\n\n[A-Z]\n\n/g, '\n\n');
  log?.add(
    'drop-caps',
    'drop caps fused with their word or left as a lone letter',
    n + k,
  );
  return out;
}

/**
 * "*Crown of Ostm*ä*r*": marker ends an italic run at a letter outside ASCII
 * (the font sets it apart) and starts a new one after it. The runs are one
 * name again: "*Crown of Ostmär*".
 */
export function joinSplitItalics(md: string, log?: RepairLog): string {
  const [out, n] = replaceCount(
    md,
    /(?<!\*)\*([^*\n]+?)\*(\p{L}*[^\x00-\x7F]\p{L}*)\*([^*\s][^*\n]*?)\*(?!\*)/gu,
    '*$1$2$3*',
  );
  log?.add(
    'split-italics',
    'italic names split around an accented letter joined',
    n,
  );
  return out;
}

/**
 * "**Breath (Recharge 5***–***6).**": marker sets a dash between numbers
 * apart from the bold or italic run it is in (the font draws it) and opens
 * the run again after it, so the entry's bold name stops at the dash. The
 * dash goes back into the run: "**Breath (Recharge 5–6).**".
 */
export function joinSplitDashes(md: string, log?: RepairLog): string {
  const [out, n] = replaceCount(md, /(\d)(\*{1,3})([–—-])\2(\d)/g, '$1$3$4');
  log?.add('split-dashes', 'a dash between numbers put back in its run', n);
  return out;
}
