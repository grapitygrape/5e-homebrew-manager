/**
 * The Parser's toolbar and outline, rendered server-side from a controller in
 * a parsed state - no editor mounted. Pins what each pane draws from the
 * controller: stats and actions in the header, the grouped object tree, and
 * schema plus link issues under the right object in the Validate data.
 */
import { describe, it, expect, vi } from 'vitest';
import { render } from 'svelte/server';
import { createRawSnippet } from 'svelte';
import { BARE_SCHEMA, parseHomebrewFile } from '#lib/engine/audit/index.ts';
import { ParserController } from '#lib/state/parser-controller.svelte.ts';
import { FilesPage } from '#lib/state/files-page.svelte.ts';
import { fileActions } from '#lib/components/files/file-actions.ts';
import ChecksPanel from '#lib/components/checks/ChecksPanel.svelte';
import ParserToolbar from './ParserToolbar.svelte';
import OutlinePane from './OutlinePane.svelte';
import CompactOutline from './CompactOutline.svelte';
import RepoEditWarning from './RepoEditWarning.svelte';
import ObjectPreviewPane from './ObjectPreviewPane.svelte';
import PreviewPane from './PreviewPane.svelte';
import ProseCompareDialog from './ProseCompareDialog.svelte';
import IconPickerPane from './IconPickerPane.svelte';
import FoundryTabPane from './foundry-tab/FoundryTabPane.svelte';
import HomebrewWizard from './HomebrewWizard.svelte';
import FixIssuesDialog from './FixIssuesDialog.svelte';
import ReplyChanges from './ReplyChanges.svelte';
import ReplyCheckList from './ReplyCheckList.svelte';
import { REVIEW_FIELD } from './paste-fields.ts';
import { keyOf } from '#lib/state/parser-controller.svelte.ts';
import type {
  FoundryIconIndex,
  FoundryIcons,
} from '#lib/state/foundry-icons.svelte.ts';
import { foundryEnabled } from '#lib/state/foundry-enabled.svelte.ts';
import type { FoundryTab } from '#lib/state/foundry-tab.svelte.ts';
import { unreleased } from '#lib/state/unreleased.svelte.ts';
import { WorldPick } from '#lib/state/world-pick.svelte.ts';
import { actionTag, hasAction, isDisabled } from '#lib/__tests__/actions.ts';

function parsedController(): ParserController {
  const ctl = new ParserController({ file: 'Me; Brew.json', repo: '' });
  const doc = {
    _meta: { sources: [{ json: 'MeBrew' }] },
    spell: [
      { name: 'Alpha Bolt', source: 'MeBrew', page: 12 },
      { name: 'Beta Ray', source: 'MeBrew' },
    ],
    item: [{ name: 'Gamma Ring', source: 'MeBrew' }],
  };
  const parsed = parseHomebrewFile(doc, () => BARE_SCHEMA);
  parsed.nodes
    .find((n) => n.entity.name === 'Beta Ray')!
    .errors.push('<code>level</code>: Missing required property.');
  // As the controller's schema pass does after placing issues on nodes.
  parsed.totals = { ...parsed.totals, errors: 1, warnings: 0, clean: 2 };
  ctl.parsed = parsed;
  ctl.docRecord = doc;
  ctl.docText = JSON.stringify(doc);
  ctl.canSave = true;
  return ctl;
}

describe('ParserToolbar', () => {
  it('shows the open file, the totals and the save actions', () => {
    const body = render(ParserToolbar, {
      props: { ctl: parsedController() },
    }).body;
    expect(body).toContain('Me; Brew.json');
    expect(body).toContain('homebrew folder');
    expect(body).toMatch(/Objects <b[^>]*>3<\/b>/);
    expect(body).toMatch(/Errors <b[^>]*>1<\/b>/);
    for (const action of ['save', 'discard', 'deploy'])
      expect(hasAction(body, action)).toBe(true);
    // An open file isn't replaced by a new source.
    expect(hasAction(body, 'new-source')).toBe(false);
  });

  it("has the open file's Files menu before the Conversion wizard", () => {
    const draw = (ctl: ParserController) =>
      render(ParserToolbar, { props: { ctl } }).body;
    const body = draw(parsedController());
    const menu = body.indexOf('role="menu"');
    expect(menu).toBeGreaterThan(-1);
    expect(menu).toBeLessThan(body.indexOf('data-action="conversion-wizard"'));
    for (const action of ['scan', 'lint', 'copy-fixes', 'check-foundry', 'remove'])
      expect(hasAction(body, action)).toBe(true);
    // Nothing in the homebrew folder to act on.
    for (const repo of ['', 'creature/A; B.json'])
      expect(hasAction(draw(new ParserController({ file: '', repo })), 'remove')).toBe(false);
  });

  it('holds the actions that use the saved file while there are unsaved edits', () => {
    const ctl = parsedController();
    const disabled = (action: string) =>
      isDisabled(actionTag(render(ParserToolbar, { props: { ctl } }).body, action));
    expect(disabled('scan')).toBe(false);
    expect(disabled('remove')).toBe(false);
    ctl.dirty = true;
    for (const action of ['copy-fixes', 'remove'])
      expect(disabled(action)).toBe(true);
    // Scan and lint check the editor's text; Deploy saves first.
    for (const action of ['scan', 'lint', 'deploy'])
      expect(disabled(action)).toBe(false);
  });

  it('sends scan and lint to the Validate tab, not the Files results', () => {
    const page = new FilesPage();
    const validate = vi.fn();
    const items = fileActions(page, 'Me; Brew.json', {
      invalid: false,
      offerSend: false,
      remove: () => {},
      validate,
    });
    for (const action of ['scan', 'lint'])
      items.find((i) => i.action === action)!.onselect();
    expect(validate).toHaveBeenCalledTimes(2);
    expect(page.scanning.size + page.linting.size).toBe(0);
  });

  it('offers New source on the bare Builder only', () => {
    const bare = new ParserController({ file: '', repo: '' });
    const body = render(ParserToolbar, { props: { ctl: bare } }).body;
    expect(hasAction(body, 'new-source')).toBe(true);
    expect(hasAction(body, 'save')).toBe(false);
    expect(hasAction(body, 'discard')).toBe(false);

    const fromRepo = new ParserController({
      file: '',
      repo: 'creature/A; B.json',
    });
    expect(
      hasAction(
        render(ParserToolbar, { props: { ctl: fromRepo } }).body,
        'new-source',
      ),
    ).toBe(false);
  });

  it('offers to create the file for a new source, without New source again', () => {
    const ctl = new ParserController({ file: '', repo: '' });
    ctl.isNew = true;
    ctl.canSave = true;
    const body = render(ParserToolbar, { props: { ctl } }).body;
    // Save creates the file rather than writing back to one.
    expect(actionTag(body, 'save')).toContain(
      'Create the file in the homebrew folder',
    );
    expect(hasAction(body, 'new-source')).toBe(false);
  });

  it('notes a working-folder file that came from the homebrew repo', () => {
    const ctl = parsedController();
    ctl.repoFolder = 'creature';
    const body = render(ParserToolbar, { props: { ctl } }).body;
    expect(body).toContain('from the homebrew repo (creature)');
  });

  it('hides Save and Deploy for a file that cannot be saved', () => {
    const ctl = parsedController();
    ctl.canSave = false;
    const body = render(ParserToolbar, { props: { ctl } }).body;
    for (const action of ['save', 'discard', 'deploy'])
      expect(hasAction(body, action)).toBe(false);
  });
});

describe('ChecksPanel', () => {
  it('puts repo checks first, the slotted issues next, submission checks last', () => {
    const body = render(ChecksPanel, {
      props: {
        raw: '{}',
        children: createRawSnippet(() => ({
          render: () => '<p>SLOTTED ISSUES</p>',
        })),
      },
    }).body;
    const at = (s: string) => body.indexOf(s);
    expect(at('Homebrew repo checks')).toBeGreaterThan(-1);
    expect(at('Homebrew repo checks')).toBeLessThan(at('SLOTTED ISSUES'));
    const submission = at('Homebrew repo submission checks');
    expect(at('SLOTTED ISSUES')).toBeLessThan(submission);
    expect(submission).toBeLessThan(at('File name'));
    expect(at('File name')).toBeLessThan(at('Repo folder'));
  });
});

describe('RepoEditWarning', () => {
  it('says edits are kept but stop repo updates, and where to send them', () => {
    const body = render(RepoEditWarning, {
      props: { folder: 'creature', onclose: () => {} },
    }).body.replace(/\s+/g, ' ');
    expect(body).toContain(
      'Deploying keeps your edited copy, but it will no longer get updates from the repo. To share your changes and keep getting updates, add them to the 5e Homebrew repo in a new pull request.',
    );
    expect(body).toContain('creature');
  });
});

describe('CompactOutline', () => {
  it('lists every name under its type, in file order, marking the active one', () => {
    const ctl = parsedController();
    const gamma = ctl.parsed!.nodes.find(
      (n) => n.entity.name === 'Gamma Ring',
    )!;
    ctl.activeKey = `${gamma.type}:${gamma.entityIdx}`;
    const body = render(CompactOutline, { props: { ctl } }).body.replace(
      /<!--[\s\S]*?-->/g,
      '',
    );
    const text = body.split(/<[^>]+>/).filter((t) => t.trim());
    expect(text).toEqual([
      'spell',
      'Alpha Bolt',
      'Beta Ray',
      'item',
      'Gamma Ring',
    ]);
    expect(body.match(/\bactive\b[^>]*>[^<]*/g)).toEqual([
      expect.stringMatching(/>Gamma Ring$/),
    ]);
  });
});

describe('OutlinePane', () => {
  it('groups objects by type with their labels, pages and badges', () => {
    const body = render(OutlinePane, {
      props: { ctl: parsedController(), tab: 'nav' },
    }).body;
    for (const name of ['Alpha Bolt', 'Beta Ray', 'Gamma Ring'])
      expect(body).toContain(name);
    expect(body).toMatch(/spell<\/span><span[^>]*>2\s+objects/);
    expect(body).toContain('p12');
    // Each group opens expanded, with its own download.
    expect(body.match(/aria-expanded="true"/g)?.length).toBe(2);
    expect(body).toContain('aria-label="Download spell JSON"');
    // Beta Ray carries the error; the others are clean.
    expect(body.match(/class="row[^"]*has-error/g)?.length).toBe(1);
    expect(body.match(/class="b-ok/g)?.length).toBe(2);
  });

  it('counts schema and link issues together on the Validate tab badge', () => {
    const ctl = parsedController();
    const beta = ctl.parsed!.nodes.find((n) => n.entity.name === 'Beta Ray')!;
    ctl.linkIssues = new Map([
      [
        `${beta.type}:${beta.entityIdx}`,
        {
          type: beta.type,
          entityIdx: beta.entityIdx,
          errors: [],
          warnings: [
            {
              severity: 'warning',
              msg: '<code>entries</code>: unknown source',
              plain: 'unknown source',
              raw: '{@spell X|NOPE}',
              at: 'entries',
            },
          ],
        },
      ],
    ]);
    ctl.linkTotals = { brokenLinks: 0, linkWarnings: 1 };
    // Svelte's hydration comments sit between the badge and its number.
    const body = render(OutlinePane, { props: { ctl } }).body.replace(
      /<!--[\s\S]*?-->/g,
      '',
    );
    // 1 schema error + 1 link warning.
    expect(body).toMatch(/Validate\s*<span[^>]*tab-count[^>]*>\s*2\s*</);
  });

  it('has Outline, Preview, Validate and Foundry tabs, and the wizard in the header', () => {
    const ctl = parsedController();
    const body = render(OutlinePane, {
      props: { ctl, tab: 'nav' },
    }).body.replace(/<!--[\s\S]*?-->/g, '');
    const tabs = [...body.matchAll(/role="tab"[^>]*>([^<]*)/g)].map((m) =>
      m[1].trim(),
    );
    expect(tabs).toEqual(['Outline', 'Preview', 'Validate', 'Foundry']);
    expect(body).toContain('placeholder="Search…"');
    expect(hasAction(body, 'conversion-wizard')).toBe(false);
    // The wizard takes Merge in JSON's place: it merges pasted JSON too.
    const head = render(ParserToolbar, { props: { ctl } }).body;
    expect(hasAction(head, 'conversion-wizard')).toBe(true);
    expect(hasAction(head, 'merge-json')).toBe(false);
  });

  it("sends pasted JSON straight to the wizard's merge, and prose to its prompt", () => {
    const ctl = parsedController();
    const reply = '```json\n{ "spell": [{ "name": "Gamma", "source": "MeBrew" }] }\n```';
    ctl.wizard.text = reply;
    ctl.wizard.next();
    expect(ctl.wizard.step).toBe(2);
    expect(ctl.wizard.fromJson).toBe(true);
    expect(ctl.wizard.reply).toBe(reply);
    expect(ctl.wizard.fromAgent).toBe(false);
    const body = render(HomebrewWizard, { props: { ctl, desktop: true } }).body;
    expect(body).toContain('data-slot="json-skip"');

    ctl.wizard.step = 0;
    ctl.wizard.text = 'Gamma Bolt. 1st-level evocation. {@damage 2d6} fire.';
    ctl.wizard.next();
    expect(ctl.wizard.step).toBe(1);
    expect(ctl.wizard.fromJson).toBe(false);
  });

  it('flags objects built from _copy or _versions, with what they use', () => {
    const ctl = new ParserController({ file: 'Me; Brew.json', repo: '' });
    const doc = {
      _meta: { sources: [{ json: 'MeBrew' }] },
      monster: [
        {
          name: 'Goblin Boss II',
          source: 'MeBrew',
          _copy: {
            name: 'Goblin Boss',
            source: 'MM',
            _mod: { entries: {}, action: {} },
            _templates: [{ name: 'Shadow', source: 'MeBrew' }],
          },
        },
        { name: 'Plain Rat', source: 'MeBrew', _versions: [{}, {}] },
        { name: 'Lone Wolf', source: 'MeBrew' },
      ],
    };
    ctl.parsed = parseHomebrewFile(doc, () => BARE_SCHEMA);
    ctl.docRecord = doc;
    const body = render(OutlinePane, { props: { ctl, tab: 'nav' } }).body;
    const notes = [
      ...body.matchAll(/class="r-inherits[^"]*"[^>]*title="([^"]*)"/g),
    ].map((m) => m[1]);
    expect(notes).toEqual([
      'Copies Goblin Boss (MM)\nChanges entries, action\nApplies Shadow (MeBrew)',
      '2 versions',
    ]);
  });

  it('opens on Preview, with Collapse only while the panes fill the window', () => {
    const selected = (body: string) =>
      body.match(/aria-selected="true"[^>]*>([^<]*)/)?.[1].trim();
    const ctl = parsedController();
    const body = render(OutlinePane, { props: { ctl } }).body;
    expect(selected(body)).toBe('Preview');
    expect(hasAction(body, 'collapse-panes')).toBe(false);

    const filling = render(OutlinePane, {
      props: { ctl, fillsWindow: true, oncollapse: () => {} },
    }).body;
    expect(hasAction(filling, 'collapse-panes')).toBe(true);

    // A bare entry has no Preview tab; its first tab is the preview.
    const entry = new ParserController({ file: '', repo: '' });
    entry.docKind = 'entry';
    entry.docText = '{"type":"entries","entries":["Hi"]}';
    expect(selected(render(OutlinePane, { props: { ctl: entry } }).body)).toBe(
      'Preview',
    );
  });

  it('shows the parse error instead of the tree', () => {
    const ctl = parsedController();
    ctl.parseError = 'Invalid JSON — Unexpected token';
    const body = render(OutlinePane, { props: { ctl } }).body;
    expect(body).toContain('Invalid JSON');
    expect(body).not.toContain('Alpha Bolt');
  });
});

describe('ObjectPreviewPane', () => {
  it('renders the object under the cursor, a spell as its card', () => {
    const ctl = parsedController();
    ctl.activeKey = 'spell:0';
    const body = render(ObjectPreviewPane, { props: { ctl } }).body;
    expect(body).toContain('class="spell spell-card"');
    expect(body).toContain('data-name="Alpha Bolt"');
    for (const tab of ['Card', 'Markdown', 'Discord', 'Text', '24', '14'])
      expect(body).toMatch(new RegExp(`>${tab}</button`));
  });

  it('asks for a cursor when no object is under it', () => {
    const body = render(ObjectPreviewPane, {
      props: { ctl: parsedController() },
    }).body;
    expect(body).toContain('Put the cursor inside an object');
  });
});

describe('PreviewPane', () => {
  it('shows a bare entry with the same outputs as an object', () => {
    const ctl = new ParserController({ file: '', repo: '' });
    // Alert (XPHB), its first benefit, as pasted.
    ctl.entry = {
      type: 'entries',
      name: 'Initiative Proficiency',
      entries: [
        'When you roll Initiative, you can add your Proficiency Bonus.',
      ],
    };
    const body = render(PreviewPane, { props: { ctl } }).body;
    expect(body).toContain('class="entries-card"');
    for (const tab of ['Card', 'Markdown', 'Discord', 'Text', '24', '14'])
      expect(body).toMatch(new RegExp(`>${tab}</button`));
  });
});

describe('ProseCompareDialog', () => {
  const draft = (file: string, name: string, prose: string) => ({
    file,
    records: [{ prop: 'spell', name, source: 'MeBrew' }],
    prose,
  });

  it("shows the object's newest prose beside its card, the brew's others below", () => {
    const ctl = parsedController();
    ctl.activeKey = 'spell:0';
    ctl.drafts = [
      draft('2026-12-01-090000.md', 'Alpha Bolt', 'Alpha Bolt, first try'),
      draft('2026-12-03-090000-2.md', 'Alpha Bolt', 'Alpha Bolt <b>again</b>'),
      draft('2026-12-02-090000.md', 'Old Name', 'Renamed elsewhere'),
    ];
    const body = render(ProseCompareDialog, { props: { ctl } }).body;
    // The prose is text, never markup.
    expect(body).toContain('Alpha Bolt &lt;b>again&lt;/b>');
    expect(body).not.toContain('first try');
    expect(body).toContain('class="spell spell-card"');
    expect(body).toContain('2026-12-03 09:00 (2)');
    expect(body).toMatch(
      /<optgroup label="Other conversions in this file">[^]*2026-12-02 09:00/,
    );
  });

  it('offers Compare only on an object a draft lists', () => {
    const ctl = parsedController();
    ctl.drafts = [draft('2026-12-01-090000.md', 'Alpha Bolt', 'x')];
    ctl.activeKey = 'spell:1';
    const other = render(ParserToolbar, { props: { ctl } }).body;
    expect(hasAction(other, 'compare-prose')).toBe(false);
    ctl.activeKey = 'spell:0';
    const listed = render(ParserToolbar, { props: { ctl } }).body;
    expect(hasAction(listed, 'compare-prose')).toBe(true);
  });
});

describe('Foundry tab', () => {
  const icons = (index: unknown) =>
    ({ index, load: async () => {} }) as unknown as FoundryIcons;
  const found: FoundryIconIndex = { configured: true, root: 'r', icons: [] };

  /** The pane; a file from the homebrew repo has the Image card without reading anything. */
  const pane = (props: Record<string, unknown>, ctl = parsedController()) =>
    render(OutlinePane, { props: { ctl, icons: icons(null), ...props } }).body;

  it('shows with Foundry on and Send to Foundry released, whatever icons there are', () => {
    const shown = () => hasAction(pane({}), 'foundry-tab');
    expect(shown()).toBe(true);
    const send = vi.spyOn(unreleased, 'shows').mockReturnValue(false);
    expect(shown()).toBe(false);
    send.mockRestore();
    foundryEnabled.set(false);
    expect(shown()).toBe(false);
    foundryEnabled.set(true);
  });

  it('has the Image card only with dev tools and an icon index', () => {
    const image = (devTools: boolean, index: unknown) => {
      const ctl = parsedController();
      ctl.fileParam = '';
      const body = pane({ tab: 'foundry', devTools, icons: icons(index) }, ctl);
      expect(body).toContain('Save it to your homebrew folder first.');
      return hasAction(body, 'foundry-card-image');
    };
    expect(image(true, found)).toBe(true);
    expect(image(false, found)).toBe(false);
    expect(image(true, { configured: false })).toBe(false);
    expect(image(true, null)).toBe(false);
  });

  it("draws a card for each thing to do, off where it can't be done, and an open one with Back", () => {
    const cards = [
      { id: 'prepare', line: 'Ready', tone: 'good', off: false, next: false },
      { id: 'send', line: 'No world is open', tone: 'plain', off: true, next: false },
    ];
    const tab = { cards, nothing: '', open: null, problem: '', heading: { name: 'Alpha Bolt', about: 'Spell' } };
    const page = { entries: [], loadError: '', world: new WorldPick(), checkWorld: async () => {} };
    const draw = (open: string | null) =>
      render(FoundryTabPane, {
        props: { ctl: parsedController(), tab: { ...tab, page, open } as unknown as FoundryTab, index: null },
      }).body;
    const list = draw(null);
    expect(isDisabled(actionTag(list, 'foundry-card-prepare'))).toBe(false);
    expect(isDisabled(actionTag(list, 'foundry-card-send'))).toBe(true);
    expect(hasAction(list, 'foundry-back')).toBe(false);
    const opened = draw('prepare');
    expect(hasAction(opened, 'foundry-back')).toBe(true);
    expect(hasAction(opened, 'foundry-card-send')).toBe(false);
    // The next step isn't told by its colour alone.
    expect(actionTag(list, 'foundry-card-prepare')).not.toContain('aria-current');
    cards[0].next = true;
    expect(actionTag(draw(null), 'foundry-card-prepare')).toContain('aria-current="step"');
    // Why an action stopped, also when that closed its card.
    tab.problem = 'Not in the file any more.';
    expect(draw(null)).toContain(tab.problem);
    expect(draw('prepare')).toContain(tab.problem);
  });

  it('has the Image card under the reason an unreadable file gives', () => {
    const page = { entries: null, loadError: 'Not there.', world: new WorldPick(), checkWorld: async () => {} };
    const image = { id: 'image', line: 'None picked', tone: 'plain', off: false, next: false };
    const reason = "Couldn't read it: Not there.";
    const tab = { page, cards: [image], nothing: reason, open: null, problem: reason, heading: { name: '', about: '' } };
    const body = render(FoundryTabPane, {
      props: { ctl: parsedController(), tab: tab as unknown as FoundryTab, index: found },
    }).body;
    expect(hasAction(body, 'foundry-card-image')).toBe(true);
    expect(body.split('Not there.')).toHaveLength(2);
  });

  function withActivity(): ParserController {
    const ctl = new ParserController({ file: 'Me; Brew.json', repo: '' });
    const doc = {
      _meta: { sources: [{ json: 'MeBrew' }] },
      item: [
        {
          name: 'Gamma Ring',
          source: 'MeBrew',
          foundryActivities: [{ type: 'attack', name: 'Strike' }],
        },
      ],
    };
    ctl.parsed = parseHomebrewFile(doc, () => BARE_SCHEMA);
    ctl.docRecord = doc;
    ctl.docText = JSON.stringify(doc);
    return ctl;
  }

  it('lists the image and each existing activity of the object under the cursor', () => {
    const ctl = withActivity();
    ctl.activeKey = keyOf(
      ctl.parsed!.nodes.find((n) => n.entity.name === 'Gamma Ring')!,
    );
    const body = render(IconPickerPane, { props: { ctl, index: found } }).body;
    expect(body.match(/data-action="icon-slot"/g)).toHaveLength(2);
    expect(body).toContain('Strike');
  });

  it('asks for the cursor when no object is under it', () => {
    const body = render(IconPickerPane, {
      props: { ctl: withActivity(), index: found },
    }).body;
    expect(body).toContain('Put the cursor in an object');
  });

  it('lists the folders under an Up button that is off at the top', () => {
    const ctl = withActivity();
    ctl.activeKey = keyOf(ctl.parsed!.nodes[0]);
    const index: FoundryIconIndex = {
      configured: true,
      root: 'r',
      icons: ['icons/skills/melee/a.webp', 'icons/svg/d20.svg'],
    };
    const body = render(IconPickerPane, { props: { ctl, index } }).body;
    expect(isDisabled(actionTag(body, 'icon-up'))).toBe(true);
    // The button's own text, up to its closing tag, carries the label.
    const up = body.slice(body.indexOf('data-action="icon-up"'));
    expect(up.slice(0, up.indexOf('</button>'))).toContain('Back');
    expect(body).toMatch(/<ul class="icon-folders[^"]*"/);
    expect(
      body.match(/<li[^>]*>\s*<button[^>]*data-action="icon-folder"/g),
    ).toHaveLength(2);
  });

  it('names the folders it tried when the icons are missing', () => {
    const ctl = withActivity();
    ctl.activeKey = keyOf(ctl.parsed!.nodes[0]);
    const body = render(IconPickerPane, {
      props: {
        ctl,
        index: {
          configured: true,
          root: null,
          tried: ['E:/x/App/resources/app/public/icons'],
        },
      },
    }).body;
    expect(body).toContain("wasn't found");
    expect(body).toContain('E:/x/App/resources/app/public/icons');
  });
});

// The prompt step both dialogs share: copy it, paste a reply, or (desktop
// only: the web app can't start an agent) run it.
describe('Check content', () => {
  const step = (desktop: boolean) => {
    const ctl = parsedController();
    ctl.wizard.step = 1;
    ctl.wizard.text = 'Ember Lash. Take 2d6 fire damage.';
    const wizard = render(HomebrewWizard, { props: { ctl, desktop } }).body;
    const fix = render(FixIssuesDialog, { props: { ctl, desktop } }).body;
    return { wizard, fix };
  };

  it('runs with the agent on the desktop, picked with its model', () => {
    for (const body of Object.values(step(true))) {
      for (const action of ['copy-prompt', 'paste-reply', 'run-prompt', 'agent-pick'])
        expect(hasAction(body, action), action).toBe(true);
      // No agent picked yet: nothing to run with.
      expect(isDisabled(actionTag(body, 'run-prompt'))).toBe(true);
    }
  });

  it('only copies and pastes in the web app', () => {
    for (const body of Object.values(step(false))) {
      expect(hasAction(body, 'copy-prompt')).toBe(true);
      expect(hasAction(body, 'paste-reply')).toBe(true);
      expect(hasAction(body, 'run-prompt')).toBe(false);
      expect(hasAction(body, 'agent-pick')).toBe(false);
    }
  });

  it('moves to Review changes as it runs, and keeps the notes out of the box', async () => {
    const ctl = parsedController();
    ctl.agentRuns.pick.agent = { id: 'claude-acp' };
    let answer!: (text: string) => void;
    vi.spyOn(ctl.agentRuns.pick, 'ask').mockReturnValue(
      new Promise((done) => (answer = done)),
    );
    const run = ctl.fix.run('Fix these.');
    // At once: the review step, with the banner.
    expect(ctl.fix.step).toBe(1);
    expect(ctl.agentRuns.current?.phase).toBe('Claude is fixing the issues');
    let body = render(FixIssuesDialog, { props: { ctl, desktop: true } }).body;
    expect(body).toContain('Claude is fixing the issues');
    expect(hasAction(body, 'stop-agent')).toBe(true);
    expect(hasAction(body, 'ask-change')).toBe(false);
    expect(isDisabled(actionTag(body, 'update-file'))).toBe(true);

    answer(
      '```json\n{ "spell": [{ "name": "Beta Ray", "source": "MeBrew", "level": 1 }] }\n```\n\n## Review\n\n- Set the level to 1.',
    );
    await run;
    expect(ctl.agentRuns.current).toBeNull();
    expect(ctl.fix.reply).toBe(
      '{ "spell": [{ "name": "Beta Ray", "source": "MeBrew", "level": 1 }] }',
    );
    body = render(FixIssuesDialog, { props: { ctl, desktop: true } }).body;
    const notes = body.match(/data-slot="reply-notes"[^>]*>([^<]*)</)?.[1];
    expect(notes).toBe('## Review\n\n- Set the level to 1.');
    // The agent's JSON is labelled for what it is; the paste instructions are for the paste path.
    expect(hasAction(body, 'copy-reply')).toBe(true);
    expect(hasAction(body, 'stop-agent')).toBe(false);
    expect(hasAction(body, 'ask-change')).toBe(true);
    expect(body).not.toContain(REVIEW_FIELD.intro);
    ctl.fix.fromAgent = false;
    body = render(FixIssuesDialog, { props: { ctl, desktop: true } }).body;
    expect(hasAction(body, 'copy-reply')).toBe(false);
    expect(body).toContain(REVIEW_FIELD.intro);
  });

  it('opens Fix issues from the Validate tab', () => {
    const body = render(OutlinePane, {
      props: { ctl: parsedController(), tab: 'validate' },
    }).body;
    expect(hasAction(body, 'fix-issues')).toBe(true);
    // And for the one object with an issue, or that issue alone.
    expect(body.match(/data-action="fix-object"/g)).toHaveLength(1);
    expect(body.match(/data-action="fix-issue"/g)).toHaveLength(1);
  });

  it('takes pictures where an agent can read them', () => {
    const ctl = parsedController();
    ctl.wizard.images = [{ mimeType: 'image/png', data: 'AAAA' }];
    let body = render(HomebrewWizard, { props: { ctl, desktop: true } }).body;
    expect(hasAction(body, 'add-picture')).toBe(true);
    expect(hasAction(body, 'remove-picture')).toBe(true);
    expect(isDisabled(actionTag(body, 'wizard-next'))).toBe(false);
    ctl.wizard.images = [];
    body = render(HomebrewWizard, { props: { ctl, desktop: false } }).body;
    expect(hasAction(body, 'add-picture')).toBe(false);
  });

  it('shows what is left wrong and what a reply changes', () => {
    const problem = {
      prop: 'spell',
      name: 'Beta Ray',
      source: 'MeBrew',
      lines: ['level: is missing'],
    };
    let body = render(ReplyCheckList, {
      props: { check: { entries: 1, problems: [problem], unchecked: '' } },
    }).body;
    expect(body).toContain('level: is missing');
    body = render(ReplyChanges, {
      props: {
        changes: [
          { ...problem, kind: 'changed', diff: ['-   "level": 1', '+   "level": 2'] },
        ],
      },
    }).body;
    expect(body).toMatch(/diff-line-removed[^>]*>- {3}"level": 1/);
    expect(body).toMatch(/diff-line-added[^>]*>\+ {3}"level": 2/);
  });
});

describe('Conversion history', () => {
  const RUN = {
    id: '2026-12-21T10-00-00-000Z',
    at: '2026-12-21T10:00:00.000Z',
    source: 'agent' as const,
    pasted: 'Ember Lash\nTake 2d6 fire damage.',
    images: 0,
    types: ['spell'],
    foundTypes: [],
    prompt: 'Convert Ember Lash.',
    agent: 'Claude',
    reply: '',
    json: '{ "spell": [] }',
    notes: '',
    error: '',
    items: 3,
    merged: true,
  };

  it('lists past runs in place of the steps, with what each converted', () => {
    const ctl = parsedController();
    let body = render(HomebrewWizard, { props: { ctl } }).body;
    expect(hasAction(body, 'wizard-history')).toBe(true);
    ctl.wizard.history = true;
    ctl.wizard.runs = [RUN, { ...RUN, id: 'b', merged: false, items: 1 }];
    body = render(HomebrewWizard, { props: { ctl } }).body;
    expect(hasAction(body, 'wizard-next')).toBe(false);
    expect(body.match(/data-action="open-run"/g)).toHaveLength(2);
    expect(body).toContain('Ember Lash');
    expect(body).toContain('3 items converted');
    expect(body).toContain('1 item, not merged');
  });

  it('says which run filled the steps', () => {
    const ctl = parsedController();
    ctl.wizard.openRun(RUN);
    const body = render(HomebrewWizard, { props: { ctl } }).body;
    expect(hasAction(body, 'update-file')).toBe(true);
    const line = body.match(/data-slot="viewed-run"[^>]*>(.*?)<\/p>/s)?.[1];
    expect(line).toContain('3 items converted');
  });
});
