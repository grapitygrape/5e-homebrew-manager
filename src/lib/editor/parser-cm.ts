/**
 * lib/editor/parser-cm.ts — the Parser's CodeMirror pieces: decoration layers,
 * inline `{@tag}` highlighting, the broken-link hover, the editor theme, and
 * the functions that turn parse results into decoration ranges.
 *
 * The decoration classes (`cm-hb-*`, `hb-link-tip`) are styled globally in
 * routes/parser/+page.svelte.
 */
import {
  EditorView,
  Decoration,
  ViewPlugin,
  hoverTooltip,
  type DecorationSet,
  type ViewUpdate,
} from '@codemirror/view';
import {
  EditorState,
  Prec,
  StateField,
  StateEffect,
  type Extension,
  type Range,
  type StateEffectType,
  type Text,
} from '@codemirror/state';
import type {
  EntityPosition,
  NodeLinkIssues,
  ParsedNode,
} from '#lib/engine/audit/index.ts';

// --- decoration layers ------------------------------------------------------

type DecoRanges = readonly Range<Decoration>[];

export interface DecorationLayer {
  /** Dispatch `effect.of(ranges)` to replace the layer's decorations. */
  effect: StateEffectType<DecoRanges>;
  field: StateField<DecorationSet>;
}

/** A decoration set that maps through edits and is replaced whole by its effect. */
export function makeLayer(): DecorationLayer {
  const effect = StateEffect.define<DecoRanges>();
  const field = StateField.define<DecorationSet>({
    create: () => Decoration.none,
    update(deco, tr) {
      deco = deco.map(tr.changes);
      for (const e of tr.effects)
        if (e.is(effect)) return Decoration.set(e.value, true);
      return deco;
    },
    provide: (f) => EditorView.decorations.from(f),
  });
  return { effect, field };
}

// --- inline {@tag} highlighting ---------------------------------------------

// Recomputed from the document on every change.
const TAG_RE = /\{@(\w+)([^}]*)\}/g;
const TAG_MAX = 600000;
function computeTagDecos(state: EditorState): DecorationSet {
  const text = state.doc.toString();
  if (!text || text.length > TAG_MAX) return Decoration.none;
  const ranges: Range<Decoration>[] = [];
  TAG_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = TAG_RE.exec(text))) {
    const start = m.index;
    const end = start + m[0].length;
    ranges.push(Decoration.mark({ class: 'cm-hb-ref' }).range(start, end));
    ranges.push(
      Decoration.mark({ class: 'cm-hb-ref-tag' }).range(
        start + 1,
        start + 2 + m[1].length,
      ),
    );
    const pipe = m[0].lastIndexOf('|');
    if (pipe > 0 && start + pipe < end - 1)
      ranges.push(
        Decoration.mark({ class: 'cm-hb-ref-source' }).range(
          start + pipe,
          end - 1,
        ),
      );
  }
  return Decoration.set(ranges, true);
}
export const tagHighlight = StateField.define<DecorationSet>({
  create: (state) => computeTagDecos(state),
  update: (deco, tr) => (tr.docChanged ? computeTagDecos(tr.state) : deco),
  provide: (f) => EditorView.decorations.from(f),
});

// --- broken-link hover ------------------------------------------------------

/** One marked broken-link span, for the hover tooltip. */
export interface MarkRange {
  from: number;
  to: number;
  severity: 'error' | 'warning';
  text: string;
}

/**
 * Hover tooltip explaining broken-link highlights (severity + plain reason).
 * Title attributes on merged spans proved unreliable, hence a tooltip.
 */
export function linkHover(marks: () => MarkRange[]): Extension {
  return hoverTooltip((_view, pos) => {
    const hit = marks().find((r) => pos >= r.from && pos <= r.to);
    if (!hit) return null;
    return {
      pos: hit.from,
      end: hit.to,
      above: true,
      create() {
        const dom = document.createElement('div');
        dom.className = `hb-link-tip ${hit.severity}`;
        dom.textContent = `${hit.severity === 'error' ? 'Error' : 'Warning'}: ${hit.text}`;
        return { dom };
      },
    };
  });
}

// --- theme ------------------------------------------------------------------

// The text sits in a dark well card and the gutter stays out on the page. The
// gutter lives inside CodeMirror's scroller, so the card is a layer behind the
// editor that starts where the gutter ends (--gutter-width, kept by the plugin).
const editorCard = EditorView.theme({
  '&': {
    height: '100%',
    paddingBlock: '0.375rem',
    paddingInlineEnd: '0.25rem',
    isolation: 'isolate',
  },
  '&.cm-editor': { backgroundColor: 'transparent' },
  '&::before': {
    content: '""',
    position: 'absolute',
    insetBlock: '0',
    insetInlineStart: 'var(--gutter-width, 0px)',
    insetInlineEnd: '0',
    zIndex: '-1',
    backgroundColor: 'var(--bg-field)',
    border: '1px solid var(--border-strong)',
    borderRadius: 'var(--radius)',
  },
  // The card's border marks focus; CodeMirror's dotted outline would also
  // box the gutter.
  '&.cm-focused': { outline: 'none' },
  '&.cm-focused::before': {
    borderColor: 'color-mix(in oklab, var(--gold) 40%, transparent)',
  },
  '.cm-scroller': {
    fontFamily: 'var(--font-mono)',
    overflow: 'auto',
  },
  '.cm-content': { paddingBlock: '0.375rem' },
  '.cm-line': { paddingInline: '0.75rem 0.5rem' },
  '.cm-gutters': {
    backgroundColor: 'transparent',
    border: 'none',
    paddingInlineEnd: '0.375rem',
  },
  '.cm-gutter-lint': {
    width: '0.5em',
  },
  // A filled block looks stray on the bare page, so the active line's number
  // brightens instead.
  '.cm-activeLineGutter': {
    backgroundColor: 'transparent',
    color: 'var(--text-main)',
  },
});

const gutterWidth = ViewPlugin.fromClass(
  class {
    #width = -1;
    view: EditorView;
    constructor(view: EditorView) {
      this.view = view;
      this.measure();
    }
    update(u: ViewUpdate): void {
      if (u.geometryChanged || u.docChanged) this.measure();
    }
    measure(): void {
      this.view.requestMeasure({
        read: (view) =>
          view.dom.querySelector<HTMLElement>('.cm-gutters')?.offsetWidth ?? 0,
        write: (width, view) => {
          if (width === this.#width) return;
          this.#width = width;
          view.dom.style.setProperty('--gutter-width', `${width}px`);
        },
      });
    }
  },
);

const editorChrome = EditorView.theme({
  // basicSetup's fold markers are the glyphs ⌄ and ›, which sit low in the
  // mono font. Hide the glyph and draw a bordered chevron centred on the line.
  // CodeMirror titles the open marker "Fold line" and the closed one "Unfold line".
  '.cm-foldGutter .cm-gutterElement': {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    // No end padding: .cm-gutters already spaces the rail from the card.
    paddingInline: '0.25rem 0',
    color: 'var(--text-faint)',
    cursor: 'pointer',
  },
  '.cm-foldGutter .cm-gutterElement:hover': { color: 'var(--text-main)' },
  '.cm-foldGutter .cm-gutterElement > span': {
    display: 'block',
    inlineSize: '0.375rem',
    blockSize: '0.375rem',
    fontSize: '0',
    borderInlineEnd: '0.09375rem solid currentColor',
    borderBlockEnd: '0.09375rem solid currentColor',
    // Nudged back so the point, not the box, sits on the line's centre.
    transform: 'translateY(-25%) rotate(45deg)',
  },
  '.cm-foldGutter .cm-gutterElement > span[title="Unfold line"]': {
    transform: 'translateX(-25%) rotate(-45deg)',
  },
});

// CodeMirror ranks themes by extension order, so oneDark (listed first) would
// win every rule it shares with these at equal specificity, like the gutter's
// background. High precedence puts this theme above it.
export const parserTheme: Extension = Prec.high([
  editorCard,
  gutterWidth,
  editorChrome,
]);

// --- decoration ranges from parse results -------------------------------------

/** Red/amber line on the first line of each object with problems. */
export function issueLineDecorations(
  doc: Text,
  positions: EntityPosition[],
  counts: (node: ParsedNode) => { errors: number; warnings: number },
): Range<Decoration>[] {
  const seen = new Set<number>();
  const ranges: Range<Decoration>[] = [];
  for (const { node, pos } of positions) {
    const { errors, warnings } = counts(node);
    if (!errors && !warnings) continue;
    const lineFrom = doc.lineAt(Math.min(pos, doc.length)).from;
    if (seen.has(lineFrom)) continue;
    seen.add(lineFrom);
    const cls = errors ? 'cm-hb-error-line' : 'cm-hb-warning-line';
    ranges.push(Decoration.line({ class: cls }).range(lineFrom));
  }
  return ranges.sort((a, b) => a.from - b.from);
}

/**
 * The exact broken-ref spans inside each offending object's range, plus the
 * same spans as MarkRanges for the hover tooltip.
 */
export function linkMarkDecorations(
  raw: string,
  positions: EntityPosition[],
  linkIssuesFor: (node: ParsedNode) => NodeLinkIssues | undefined,
): { ranges: Range<Decoration>[]; marks: MarkRange[] } {
  const ranges: Range<Decoration>[] = [];
  const marks: MarkRange[] = [];
  for (const { node, pos, end } of positions) {
    const issue = linkIssuesFor(node);
    if (!issue) continue;
    for (const li of [...issue.errors, ...issue.warnings]) {
      if (!li.raw || li.raw.length < 2) continue;
      const isError = issue.errors.includes(li);
      const cls = isError ? 'cm-hb-link-broken' : 'cm-hb-link-warn';
      let from = raw.indexOf(li.raw, pos);
      while (from !== -1 && from <= end) {
        ranges.push(
          Decoration.mark({ class: cls }).range(from, from + li.raw.length),
        );
        marks.push({
          from,
          to: from + li.raw.length,
          severity: isError ? 'error' : 'warning',
          text: li.plain,
        });
        from = raw.indexOf(li.raw, from + li.raw.length);
      }
    }
  }
  ranges.sort((a, b) => a.from - b.from || a.to - b.to);
  // Errors win when spans overlap (find() hits the earlier-sorted error first).
  marks.sort((a, b) => a.from - b.from || (a.severity === 'error' ? -1 : 1));
  return { ranges, marks };
}

/** Gold lines over one object, stronger on `propLine` (-1 for none). */
export function entityHighlight(
  doc: Text,
  from: number,
  end: number,
  propLine: number,
): Range<Decoration>[] {
  const decos: Range<Decoration>[] = [];
  for (
    let ln = doc.lineAt(from).number;
    ln <= doc.lineAt(Math.min(end, doc.length - 1)).number;
    ln++
  ) {
    const line = doc.line(ln);
    decos.push(
      Decoration.line({
        class:
          ln === propLine
            ? 'cm-hb-highlighted cm-hb-highlighted-strong'
            : 'cm-hb-highlighted',
      }).range(line.from),
    );
  }
  return decos;
}
