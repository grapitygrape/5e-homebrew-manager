/**
 * engine/build/types.ts — the shapes of "Build New Source": a source made
 * from pasted text or a book, sorted into section types, converted section
 * by section, landed in a new brew file, then prepared for Foundry. Kept in
 * the intake state's `build` section, so one request queue serves both.
 * Pure types.
 */
import type { Obj } from '../../util.ts';
import type { BookCoverage } from '../convert/coverage.ts';
import type { OwnGear } from '../convert/gear.ts';
import type { RecordNote } from '../convert/report.ts';
import type { Bookmark, PdfWord } from '../markdown/index.ts';

/** What a section of the input is, once sorted. `skip`: nothing to convert. */
export type SectionType =
  | 'spell'
  | 'item'
  | 'background'
  | 'creature'
  | 'class'
  | 'subclass'
  | 'race'
  | 'feat'
  | 'optionalfeature'
  | 'table'
  | 'book'
  | 'skip';

export type BuildStage = 'sort' | 'convert' | 'land' | 'foundry' | 'save' | 'done';

/** The new source's identity, as it goes into the brew's `_meta`. */
export interface BuildSource {
  json: string;
  abbreviation: string;
  full: string;
  author: string;
  rules: '2014' | '2024';
  /** The brew file's name in the homebrew folder. */
  file: string;
}

/** A build request in the queue (its id is the intake call's id). */
export interface BuildCallState {
  id: string;
  kind: 'build-sort' | 'build-convert';
  /** The sections the request covers. */
  sections: string[];
  /** Set on a convert request: the type of every section in it. */
  type?: SectionType;
  status: 'sent' | 'checked' | 'invalid';
  attempts: number;
  reason?: string;
}

/** A section or record that didn't make it; listed, never dropped. */
export interface BuildFailure {
  section: string;
  name?: string;
  reason: string;
}

export interface BuildState {
  stage: BuildStage;
  /**
   * The run started from a homebrew file that was there already: there is no
   * text to measure it by, and only the creator changes it.
   */
  fromFile?: true;
  source: BuildSource;
  /** Fingerprint of the input, to tell a changed paste from the same one. */
  inputHash: string;
  pdf?: { name: string; hash: string };
  /** The heading levels were restored from the PDF when the run started, so every level starts a section. */
  levelsFromPdf?: true;
  /** Section id to its sorted type. */
  types: Record<string, SectionType>;
  /** The class and subclass sections where one begins, as the sort said: requests split there, not inside one. */
  starts?: string[];
  /** Sections holding a stat block the converter found when the run started. */
  found?: string[];
  /** What the converter says needs a person (its needs, then its warnings), from the start of the run. */
  converterNotes?: string[];
  /** The converter's notes that name a record, shown on that record (lib/engine/build/record-notes.ts). */
  recordNotes?: RecordNote[];
  /** Records changed by Make changes ("monster:Mire Hulk"): their notes from the start of the run may be out of date. */
  changed?: string[];
  /** Notes on the Conversion summary the creator said are fine as they are (record-notes.ts `noteKey`). */
  settledNotes?: string[];
  /** Sections the converter handles (stat blocks, one spell run): no request for them. */
  handled?: string[];
  calls: Record<string, BuildCallState>;
  failed: BuildFailure[];
  /** The time put in the new brew's dates, kept before the file is written so a re-run writes the same text. */
  landingAt?: string;
  /** When the converted records were written into the new brew (ISO time). */
  landedAt?: string;
  /** How much of the input reached the brew, measured when it landed and after each change (only the passages worth listing kept). */
  coverage?: BookCoverage;
  /** When the creator accepted a loss too big to pass by itself (ISO time); the run isn't done until then. */
  lossAcceptedAt?: string;
  /** When the Foundry proposals were accepted and their file half written (ISO time). */
  appliedAt?: string;
  /** When the Foundry version was saved (ISO time). */
  savedAt?: string;
  /** The last time the brew was sent to a Foundry world from the page, and which world. */
  sentToFoundry?: FoundrySend;
  /** What answered each request, by call id: the agent, and its model and thinking level when it said. */
  answeredBy?: Record<string, AnsweredWith>;
  /** Runs before `answeredBy`: what answered their requests last. Read, never written. */
  answeredWith?: AnsweredWith;
  /**
   * The creator's agent is answering this run's requests ('on'), or was
   * stopped ('stopped'). An opened page carries on by itself only when 'on'.
   */
  agentRun?: 'on' | 'stopped';
}

export interface FoundrySend {
  /** ISO time. */
  at: string;
  /** The world's name as the page showed it. */
  world: string;
}

export interface AnsweredWith {
  agent: string;
  model?: string;
  thinking?: string;
}

/** A run as the page and the Dashboard list it, to reopen by `?file=`. */
export interface BuildListing {
  file: string;
  stage: BuildStage;
  full?: string;
  /** When the homebrew file was written; unset before. */
  landedAt?: string;
  /** When the Foundry version was saved. */
  savedAt?: string;
  sentToFoundry?: FoundrySend;
  /** The run waits for the creator to accept what the file lost. */
  lossWaiting?: true;
  /** It started from a homebrew file that was there already. */
  fromFile?: true;
}

/** Build requests share the intake's queue; the intake skips these kinds. */
export const isBuildKind = (kind: string): boolean => kind.startsWith('build-');

/** What a PDF gives the run, as it is kept in `source/pdf.json` (words by page number). */
export interface PdfStored {
  /** The pages' text, separated by form feeds. */
  pdfText: string;
  pageWords?: Record<number, PdfWord[]>;
  bookmarks?: Bookmark[];
}

/** A magic item code found in the book: its name, its printed page and, when the export lost its name, the heading before it. */
export interface BuildItemPassage {
  name: string;
  page: number;
  after?: string;
}

/** A record code found that a request writes. */
export interface AskedRecord {
  prop: 'spell' | 'background' | 'monster';
  name: string;
}

/** The converter's records, kept in `source/converted.json`. Lists other than `monster` and `spell` are unset in a run started before they were kept. */
export interface BuildConverted {
  monster: Obj[];
  spell: Obj[];
  monsterFluff?: Obj[];
  /** The book's magic items; requests write their records. */
  itemPassages?: BuildItemPassage[];
  /** Creatures whose Armor Class may come from one of those items, set when the brew lands. */
  ownGear?: OwnGear;
  /** Items code read, before requests wrote them: only in a run that was past its sort by then. */
  item?: Obj[];
  magicvariant?: Obj[];
  background?: Obj[];
  backgroundFluff?: Obj[];
  /** The book text the converter read, a section per chapter, and its contents. */
  book?: Obj[];
  contents?: Obj[];
  /**
   * Section id to the spells, backgrounds and creatures found in it that
   * requests write (asked-records.ts). The converter's own reading of one
   * lands only when no answer has it. Unset in a run from before: the
   * converter's records are the file's.
   */
  asked?: Record<string, AskedRecord[]>;
  /** The converter's records that failed the schema check, taken out of the lists: set once they were checked. */
  rejected?: { prop: string; name: string; reason: string }[];
  /** Printed page = PDF page + pageOffset, drafted from the page numbers the PDF prints: the records' pages (unset: 0). */
  pageOffset?: number;
  /** The converter's spells' printed classes that aren't official, by spell name (lower case): listed when the book defines them. */
  spellClasses?: Record<string, string[]>;
}

/** What the run keeps of the input (`source/`). */
export interface BuildSourceStored {
  markdown: string;
  pdf?: PdfStored;
  converted?: BuildConverted;
}

/** A checked convert request: its records by brew list, and what failed (`results/<id>.json`). */
export interface BuildResult {
  records: Record<string, Obj[]>;
  failed: BuildFailure[];
  /** What the reply's `_meta` calls the codes its records use, by map (`optionalFeatureTypes`). Unset in a run from before. */
  names?: Record<string, Obj>;
}
