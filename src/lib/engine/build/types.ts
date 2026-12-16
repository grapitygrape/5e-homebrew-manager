/**
 * engine/build/types.ts — the shapes of "Build New Source": a source made
 * from pasted text or a book, sorted into section types, converted section
 * by section, landed in a new brew file, then prepared for Foundry. Kept in
 * the intake state's `build` section, so one request queue serves both.
 * Pure types.
 */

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
  source: BuildSource;
  /** Fingerprint of the input, to tell a changed paste from the same one. */
  inputHash: string;
  pdf?: { name: string; hash: string };
  /** Section id to its sorted type. */
  types: Record<string, SectionType>;
  calls: Record<string, BuildCallState>;
  failed: BuildFailure[];
  /** When the converted records were written into the new brew (ISO time). */
  landedAt?: string;
  /** When the Foundry version was saved (ISO time). */
  savedAt?: string;
}

/** Build requests share the intake's queue; the intake skips these kinds. */
export const isBuildKind = (kind: string): boolean => kind.startsWith('build-');
