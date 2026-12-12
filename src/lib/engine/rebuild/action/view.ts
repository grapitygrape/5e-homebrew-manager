// Generated copy of 5etools-rebuild src/action/view.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/action/view.ts — an action as plain display data.
 *
 * Every output builds from an ActionView. Upstream's page
 * (js/render-actions.js) shows the name, the entries, the optional-rule
 * note (`fromVariant`), the "See also" note (`seeAlsoAction`) and the
 * source. Its list adds the time ("Action", "Bonus Action", "Varies"),
 * which we print under the name. scripts/action-parity.ts checks it.
 */
import { sourceNotes, type FooterProps } from '../core/footer.ts';
import { seeAlsoNote } from '../core/see-also.ts';
import { timeToFull, type Time } from '../core/time.ts';
import type { Entry } from '../core/types.ts';
import type { ResolvedAction } from './resolve.ts';

export type ActionStyle = 'classic' | 'one';

/** An action record: the loose shape both upstream's loaded records and
 * our ResolvedAction fit. */
export interface ActionData {
  name: string;
  source: string;
  page?: number;
  _displayName?: string;
  /** Each a time, or words ("Varies", "Free"). */
  time?: (Time | string)[];
  entries?: Entry[];
  /** The optional/variant rule it comes from, as a `{@variantrule}` uid. */
  fromVariant?: string;
  seeAlsoAction?: string[];
  [k: string]: unknown;
}

export interface ActionView {
  name: string;
  source: string;
  page?: number;
  style: ActionStyle;
  /** The record this one is a version of, as name and source. */
  versionOf?: { name: string; source: string };
  /** The list's time column ("Action", "Bonus Action/Reaction"); "" when
   * none (the list shows "—"). */
  time: string;
  entries: Entry[];
  /** "{@note This action is an optional addition … {@variantrule …}.}"; ""
   * when none. */
  fromVariant: string;
  /** "{@note See also: {@action …}, ….}"; "" when none. */
  seeAlso: string;
  /** "Reprinted as …", "Available in the SRD …" and the like. */
  sourceNotes: string[];
}

/** PageFilterActions.getTimeText, joined as the list joins them. */
export const actionTimeText = (
  time: ActionData['time'],
  style: ActionStyle,
): string =>
  (time ?? [])
    .map((t) => (typeof t === 'string' ? t : timeToFull(t, style)))
    .join('/');

/** `ent`: one record from `resolveActions` / `resolveBrewActions` (or
 * upstream's loaded record). */
export function toActionView(
  ent: ResolvedAction | ActionData,
  { style }: { style: ActionStyle },
): ActionView {
  const a = ent as ActionData;
  const base =
    a._versionBase_isVersion &&
    typeof a._versionBase_name === 'string' &&
    typeof a._versionBase_source === 'string'
      ? { name: a._versionBase_name, source: a._versionBase_source }
      : undefined;
  return {
    name: a._displayName || a.name,
    source: a.source,
    page: a.page,
    style,
    ...(base ? { versionOf: base } : {}),
    time: actionTimeText(a.time, style),
    entries: a.entries ?? [],
    fromVariant: a.fromVariant
      ? `{@note This action is an optional addition to the game, from the optional/variant rule {@variantrule ${a.fromVariant}}.}`
      : '',
    seeAlso: seeAlsoNote(a.seeAlsoAction, 'action'),
    sourceNotes: sourceNotes(a as FooterProps, { tag: 'action' }),
  };
}
