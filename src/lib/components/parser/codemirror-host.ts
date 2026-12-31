/**
 * lib/components/parser/codemirror-host.ts - the Homebrew Builder's CodeMirror
 * editor: its extensions and keys, the three decoration layers (the selected
 * object, problem lines, broken links) and the moves made on it.
 *
 * It knows nothing about brew files, saving or the API. ParserController
 * drives it and hears back through the callbacks it's built with.
 */
import { EditorView, keymap } from '@codemirror/view';
import {
  EditorState,
  Text,
  type ChangeSet,
  type ChangeSpec,
} from '@codemirror/state';
import type { CompletionSource } from '@codemirror/autocomplete';
import { basicSetup } from 'codemirror';
import { json } from '@codemirror/lang-json';
import { oneDark } from '@codemirror/theme-one-dark';
import {
  setDiagnostics,
  lintGutter,
  forEachDiagnostic,
  type Diagnostic,
} from '@codemirror/lint';
import { wrapInTag } from '#lib/editor/schema-completion.ts';
import {
  entityHighlight,
  issueLineDecorations,
  linkHover,
  linkMarkDecorations,
  makeLayer,
  parserTheme,
  tagHighlight,
  type MarkRange,
} from '#lib/editor/parser-cm.ts';
import type {
  EntityPosition,
  NodeLinkIssues,
  ParsedNode,
} from '#lib/engine/audit/index.ts';

export interface EditorHostEvents {
  /** Autocomplete for the text being typed. */
  completions: CompletionSource;
  /** Ctrl+S. Returns whether the key was used. */
  onSave: () => boolean;
  /** Alt+E. Returns whether there was an issue to go to. */
  onNextIssue: () => boolean;
  /** The text changed, by typing or by a change made here. */
  onDocChanged: (doc: Text, changes: ChangeSet) => void;
  /** The cursor moved without the text changing. */
  onSelectionChanged: () => void;
}

export class EditorHost {
  readonly view: EditorView;
  #highlight = makeLayer(); // gold lines for the selected entity
  #issues = makeLayer(); // red/amber lines for validation problems
  #linkMarks = makeLayer(); // exact-span marks on broken content links
  /** The broken-link spans, for the hover tooltip and Alt+E. */
  #markRanges: MarkRange[] = [];

  constructor(parent: HTMLElement, events: EditorHostEvents) {
    this.view = new EditorView({
      parent,
      state: EditorState.create({
        doc: '',
        extensions: [
          basicSetup,
          json(),
          oneDark,
          this.#highlight.field,
          this.#issues.field,
          tagHighlight,
          this.#linkMarks.field,
          linkHover(() => this.#markRanges),
          lintGutter(),
          EditorState.languageData.of(() => [
            { autocomplete: events.completions },
          ]),
          keymap.of([
            { key: 'Mod-s', preventDefault: true, run: () => events.onSave() },
            {
              key: 'Alt-e',
              preventDefault: true,
              run: () => events.onNextIssue(),
            },
            { key: 'Alt-t', preventDefault: true, run: wrapInTag },
          ]),
          EditorView.lineWrapping,
          parserTheme,
          EditorView.updateListener.of((u) => {
            if (u.docChanged) events.onDocChanged(u.state.doc, u.changes);
            else if (u.selectionSet) events.onSelectionChanged();
          }),
        ],
      }),
    });
  }

  get doc(): Text {
    return this.view.state.doc;
  }

  get cursor(): number {
    return this.view.state.selection.main.head;
  }

  text(): string {
    return this.view.state.doc.toString();
  }

  /** Apply a change to the text as one undoable step. */
  change(changes: ChangeSpec): void {
    this.view.dispatch({ changes });
  }

  /** Replace the whole text as one undoable step. */
  replaceAll(insert: string | Text): void {
    this.change({ from: 0, to: this.doc.length, insert });
  }

  focus(): void {
    this.view.focus();
  }

  destroy(): void {
    this.view.destroy();
  }

  // --- problems ---------------------------------------------------------------

  /** Drop the problem lines and link marks a new parse will redraw. */
  clearMarks(): void {
    this.#markRanges = [];
    this.view.dispatch({
      effects: [this.#issues.effect.of([]), this.#linkMarks.effect.of([])],
    });
  }

  /** Underline schema issues (and list them in the lint gutter). */
  showDiagnostics(diags: Diagnostic[]): void {
    this.view.dispatch(setDiagnostics(this.view.state, diags));
  }

  /** Colour the first line of each object with problems. */
  showIssueLines(
    positions: EntityPosition[],
    counts: (node: ParsedNode) => { errors: number; warnings: number },
  ): void {
    const ranges = issueLineDecorations(this.doc, positions, counts);
    this.view.dispatch({ effects: this.#issues.effect.of(ranges) });
  }

  /** Mark the exact broken-link spans and keep them for the hover tooltip. */
  showLinkMarks(
    positions: EntityPosition[],
    linkIssuesFor: (node: ParsedNode) => NodeLinkIssues | undefined,
  ): void {
    const { ranges, marks } = linkMarkDecorations(
      this.text(),
      positions,
      linkIssuesFor,
    );
    this.#markRanges = marks;
    this.view.dispatch({ effects: this.#linkMarks.effect.of(ranges) });
  }

  /** Where each underline and link mark starts, for Alt+E. */
  issueStarts(): number[] {
    const points: number[] = [];
    forEachDiagnostic(this.view.state, (_d, from) => points.push(from));
    for (const r of this.#markRanges) points.push(r.from);
    return points;
  }

  // --- moving around ----------------------------------------------------------

  /**
   * Light up the object from `from` to `end` and scroll to it, or to its
   * `propName` property when it has one.
   */
  highlightEntity(from: number, end: number, propName?: string | null): void {
    const doc = this.doc;
    let scrollPos = from;
    let propLine = -1;
    if (propName) {
      const idx = this.text().indexOf(`"${propName}"`, from);
      if (idx !== -1 && idx <= end) {
        scrollPos = idx;
        propLine = doc.lineAt(idx).number;
      }
    }
    this.view.dispatch({
      effects: [
        this.#highlight.effect.of(entityHighlight(doc, from, end, propLine)),
        EditorView.scrollIntoView(scrollPos, { y: 'start', yMargin: 60 }),
      ],
    });
  }

  clearHighlight(): void {
    this.view.dispatch({ effects: this.#highlight.effect.of([]) });
  }

  /** Select a span, bring it into view and focus the editor. */
  select(from: number, to: number): void {
    const end = Math.min(to, this.doc.length);
    this.view.dispatch({
      selection: { anchor: Math.min(from, end), head: end },
      effects: EditorView.scrollIntoView(from, { y: 'center' }),
    });
    this.view.focus();
  }
}
