/**
 * engine/foundry/found-copies.ts: what the Foundry tab's View card says of the
 * copies the bridge found (`findCopies`): what each one is, and where. Pure.
 */
import { shortDay, type SentLine } from './send-log.ts';
import { wentAt } from './sent-copies.ts';
import type { FoundCopy } from './types.ts';

/** A copy, and what the card calls it. */
export type LabelledCopy = FoundCopy & {
  label: string;
  /** The log has it: a send from here wrote this one. */
  sentFromHere: boolean;
};

/** What a copy that wasn't sent from here is. */
function labelOf(c: FoundCopy, sent: ReadonlySet<string>): string {
  if (c.ours || (c.from && sent.has(c.from))) return 'A copy of the one sent';
  if (c.neptunium) return 'From Neptunium';
  if (c.where.packageType === 'module')
    return `From ${c.where.packageTitle || 'a module'}`;
  return c.book ? `Same name, from ${c.book}` : 'Same name';
}

/** What each copy is, the ones sent from here first. */
export function labelCopies(
  copies: FoundCopy[],
  sent: SentLine | undefined,
): LabelledCopy[] {
  const docs = new Set(sent?.docs);
  const sentLabel = ['Sent from here', shortDay(wentAt(sent))]
    .filter(Boolean)
    .join(', ');
  const labelled = copies.map((c) => {
    const sentFromHere = docs.has(c.uuid);
    return {
      ...c,
      label: sentFromHere ? sentLabel : labelOf(c, docs),
      sentFromHere,
    };
  });
  return [
    ...labelled.filter((c) => c.sentFromHere),
    ...labelled.filter((c) => !c.sentFromHere),
  ];
}

/**
 * Where a copy is, outermost first: "Imported › Spells › 1st Level". A module's
 * or system's compendium starts with its title, unless a sidebar folder has it.
 */
export function copyPlace({ where }: FoundCopy): string {
  const { label, path = [], folder, packageType, packageTitle } = where;
  const title = packageType === 'world' ? '' : (packageTitle ?? '');
  const said = path.some((f) => f.toLowerCase() === title.toLowerCase());
  return [said ? '' : title, ...path, label, folder]
    .filter(Boolean)
    .join(' › ');
}
