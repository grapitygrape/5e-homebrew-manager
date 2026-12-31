/**
 * Stands in for the Homebrew Builder's CodeMirror editor in tests, as
 * `components/parser/codemirror-host.ts`: a text buffer. The calls that only
 * change how it looks (marks, highlights, focus) do nothing.
 */
import { ChangeSet, Text, type ChangeSpec } from '@codemirror/state';
import type { EditorHostEvents } from '#lib/components/parser/codemirror-host.ts';

/** Each one made, the last one last. */
export const editors: EditorHost[] = [];

export class EditorHost {
  doc = Text.empty;
  readonly #events: Partial<EditorHostEvents>;
  constructor(_parent: unknown, events: Partial<EditorHostEvents>) {
    this.#events = events;
    editors.push(this);
    return new Proxy(this, {
      get: (t, k) => {
        // Anything not defined here is a view call with no text effect.
        if (!(k in t) && k !== 'then') return () => undefined;
        const value = Reflect.get(t, k, t) as unknown;
        return typeof value === 'function' ? value.bind(t) : value;
      },
    });
  }
  get cursor(): number {
    return 0;
  }
  text(): string {
    return this.doc.toString();
  }
  change(changes: ChangeSpec): void {
    const made = ChangeSet.of(changes, this.doc.length);
    this.doc = made.apply(this.doc);
    this.#events.onDocChanged?.(this.doc, made);
  }
  replaceAll(insert: string | Text): void {
    this.change({ from: 0, to: this.doc.length, insert });
  }
  issueStarts(): number[] {
    return [];
  }
}
