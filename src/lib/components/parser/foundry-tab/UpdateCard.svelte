<!--
  UpdateCard - the Foundry tab's Update: what differs between the file and the
  chosen world for the entry, a side to pick of each difference
  (DifferenceTable), what was added in Foundry, Update, and Undo of the last one.
  Foundry's side can be ticked to go with every send, which writes it into the
  file, or saves it in the app where the file has no field for it.
  Under the list are the entry's edits saved in the app, with Remove, also
  when nothing differs: they're why the file reads as Foundry does. Above it, it
  says what the last update or undo came to, and what an update or a send lost:
  who took it out, and what puts it back.
  What is compared, picked and written is lib/state/entry-update.svelte.ts.
  With no world open it says what the last one came to, whichever it was.
  Where focus goes after a press: press.ts.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import OldModuleNote from '#lib/components/foundry-send/OldModuleNote.svelte';
  import SendProblems from '#lib/components/foundry-send/SendProblems.svelte';
  import SendProgress from '#lib/components/foundry-send/SendProgress.svelte';
  import type { Difference } from '#lib/engine/foundry/doc-merge.ts';
  import {
    editText,
    whyAside,
    type SavedEdit,
  } from '#lib/engine/foundry/saved-edits.ts';
  import { shortDay } from '#lib/engine/foundry/send-log.ts';
  import {
    fileText,
    leftText,
    sectionOf,
    sentText,
    type Section,
  } from '#lib/state/entry-update.svelte.ts';
  import {
    backOf,
    cantBack,
    unreadBack,
    type Back,
    type LostOne,
  } from '#lib/state/foundry-work.svelte.ts';
  import type {
    FoundryCard,
    FoundryTab,
  } from '#lib/state/foundry-tab.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import StatusText from '#lib/ui/StatusText.svelte';
  import { formatNumber, plural } from '#lib/util.ts';
  import DifferenceTable from './DifferenceTable.svelte';
  import { press as pressIn } from './press.ts';
  import RunNote from './RunNote.svelte';

  let {
    tab,
    onopen,
  }: {
    tab: FoundryTab;
    /** Open another card. */
    onopen: (card: FoundryCard) => void;
  } = $props();

  const SECTIONS: readonly { id: Section; label: string }[] = [
    { id: 'pick', label: 'Pick one' },
    { id: 'both', label: 'Changed in both' },
    { id: 'file', label: 'Changed in this file' },
    { id: 'left', label: 'Left out before' },
    { id: 'foundry', label: 'Edited in Foundry' },
  ];

  /** The button that compares, whatever that came to. */
  const CHECK_AGAIN = '[data-action="compare-again"]';
  /** The question an undo asks, or what it did. */
  const UNDONE = '[data-action="confirm-undo"], .update-result';

  const page = $derived(tab.page);
  const row = $derived(tab.row);
  const world = $derived(tab.world);
  const updating = $derived(tab.updating);
  const line = $derived(updating.line);
  const result = $derived(updating.result);
  const undoable = $derived(updating.undoable);
  const sending = $derived(tab.runState === 'sending');

  /** What there is to show a list of; null while something else is to be done or said first. */
  const comparison = $derived(
    line.off || updating.needsPreparing || updating.problem
      ? null
      : updating.comparison,
  );
  const picks = $derived(tab.picks);
  const sections = $derived.by(() => {
    const by = new Map<Section, Difference[]>();
    for (const d of comparison?.differences ?? []) {
      const id = sectionOf(d);
      by.set(id, [...(by.get(id) ?? []), d]);
    }
    return SECTIONS.flatMap((s) =>
      by.has(s.id) ? [{ ...s, differences: by.get(s.id)! }] : [],
    );
  });
  const added = $derived(comparison?.added ?? []);
  const savings = $derived(comparison ? updating.savings : {});
  /** What a tick does, for those that can be ticked. */
  const ticks = $derived(
    Map.groupBy(
      Object.values(savings).filter((s) => !s.no),
      (s) => s.label,
    ),
  );
  /** The entry's edits in the app, under the list. */
  const saved = $derived(
    (comparison ? tab.savedEdits : []).map((s) => ({
      ...s,
      words: updating.wordsOf(s.edit),
    })),
  );
  const inUse = $derived(saved.filter((s) => !s.aside).length);
  /** What Remove just took out, and of which entry. */
  let removed = $state({ row: '', text: '' });
  /** What a press on Update does. */
  const does = $derived.by(() => {
    const { toWrite, toSave, toFile, unpicked } = updating;
    const all = [
      toFile &&
        `change ${formatNumber(toFile)} ${plural(toFile, 'value')} in this file`,
      toWrite && `update ${formatNumber(toWrite)} ${plural(toWrite, 'change')}`,
      toSave && `save ${formatNumber(toSave)} ${plural(toSave, 'edit')}`,
    ].filter((s) => typeof s === 'string');
    const text =
      all.join(', ') || (unpicked ? 'update' : 'keep what Foundry has');
    return text[0].toUpperCase() + text.slice(1);
  });
  const takesBack = $derived(updating.takesBack);
  const putsBack = $derived(updating.putsBack);
  /** What was changed in the file since the update, so an undo leaves it. */
  const fileStayText = (values: readonly { what: string }[]) =>
    values.length
      ? `${values.map((v) => v.what).join(' and ')} ${plural(values.length, 'was', 'were')} changed in this file since, so that stays.`
      : '';
  /** Of the edits the update saved, those an undo leaves. `others`: some that it doesn't. */
  const stayText = (n: number, others: number) =>
    !n
      ? ''
      : others
        ? `${formatNumber(n)} ${plural(n, "stays, as what it's", "stay, as what they're")} in was sent or updated since.`
        : "The edits it saved in the app stay, as what they're in was sent or updated since.";
  /** What an undo did to the file and the edits in the app; '' for nothing. */
  const tookBackText = ({
    saved: out = 0,
    back = 0,
    stay = 0,
    inFile = [],
    fileStay = [],
    fileSent = [],
    fileLeft = [],
  }: Partial<typeof takesBack> &
    Pick<
      NonNullable<typeof result>,
      'inFile' | 'fileStay' | 'fileSent' | 'fileLeft'
    >) =>
    [
      fileText(inFile, 'file'),
      result?.error ? leftText(fileLeft) : '',
      sentText(fileSent),
      fileStayText(fileStay),
      out &&
        `${formatNumber(out)} ${plural(out, 'edit')} it saved in the app ${plural(out, 'was', 'were')} taken back too.`,
      back &&
        `${formatNumber(back)} earlier ${plural(back, 'edit is as it was', 'edits are as they were')}.`,
      stayText(stay, out),
    ]
      .filter(Boolean)
      .join(' ');
  /** What an update wrote into the file; '' for nothing. */
  const inFileText = $derived(
    result?.did === 'update' ? fileText(result.inFile ?? [], 'foundry') : '',
  );
  const savedText = (n: number) =>
    `${formatNumber(n)} ${plural(n, 'edit is', 'edits are')} saved in the app`;
  /** What became of earlier edits; '' for nothing. */
  const lessText = ({ taken = 0, cut = 0 }: { taken?: number; cut?: number }) =>
    [
      taken &&
        `${formatNumber(taken)} ${plural(taken, 'edit was', 'edits were')} taken out of the app, as this file has the same value as Foundry now.`,
      cut &&
        `${formatNumber(cut)} saved ${plural(cut, 'edit covers', 'edits cover')} less now, as this file has part of Foundry's value itself.`,
    ]
      .filter(Boolean)
      .join(' ');
  const movedText = $derived.by(() => {
    const { moved, movedAfter: did } = updating;
    const told = [
      fileText(did.inFile, 'foundry'),
      did.saved && `${savedText(did.saved)}.`,
      lessText(did),
    ]
      .filter(Boolean)
      .join(' ');
    // A saved part can be what the app took another one for.
    if (told && moved === 'file')
      return `${told} After that, what differs isn't what was listed, so nothing was updated yet.`;
    const what = moved === 'foundry' ? 'Foundry' : 'The file';
    return `${what} changed since this list was made, so nothing was updated. ${told}`.trim();
  });
  const has = (id: Section) => sections.some((s) => s.id === id);

  const parts = $derived(page && row ? page.partsOf(row) : []);
  const toLookAt = $derived(parts.filter((p) => p.stand === 'look'));
  const toPrepare = $derived(
    parts.filter((p) => p.stand === 'new' || p.stand === 'changed'),
  );

  const isPartial = $derived(
    !!result?.outcome &&
      (result.outcome.failed.length > 0 ||
        result.outcome.packs.some(
          (p) => p.failed.length || p.notRemoved?.length,
        )),
  );

  /** All of them: each is something to act on. */
  const names = (of: readonly { name: string }[]) =>
    of.map((n) => n.name).join(', ');
  const lost = $derived(comparison?.lost ?? []);
  const ownLost = $derived(lost.filter((l) => !l.row));
  /** What a send took out goes back first, by itself, unless an update carries it. */
  const ownGroups = $derived(
    [true, false].flatMap((bySend) => {
      const docs = ownLost.filter((l) => !!l.bySend === bySend);
      return docs.length ? [{ bySend, docs, back: backOf(docs) }] : [];
    }),
  );
  /** The group Undo is shown with: what it puts back now. */
  const undoGroup = $derived(
    ownGroups.find(
      (g) => g.back === 'can' && g.bySend && updating.undoesSend,
    ) ?? ownGroups.findLast((g) => g.back === 'can'),
  );
  const them = (docs: readonly unknown[]) => plural(docs.length, 'it', 'them');
  const isNo = (back: Back) => back === 'none' || back === 'stuck';
  function howBack({ bySend, docs, back }: (typeof ownGroups)[number]): string {
    const it = them(docs);
    if (back !== 'can') return noBackText(docs, back);
    if (updating.undoesSend)
      return bySend
        ? `Undo puts ${it} back.`
        : `After that, another Undo puts ${it} back, and takes back the rest of that update too.`;
    return `Undo puts ${it} back, and takes back the rest of ${bySend ? 'the last' : 'that'} update too.`;
  }
  /** Sending the entry itself again is enough, not all that goes with it. */
  const isOwn = (docs: readonly LostOne[]): boolean =>
    !!page && !!row && docs.every((l) => page.ownDocsOf(row).has(l.key));
  /** What there is for those no Undo puts back as things stand, or nobody knows of. */
  function noBackText(
    docs: readonly LostOne[],
    back: Back,
    whose?: string,
  ): string {
    if (back === 'unread') return unreadBack(them(docs), docs);
    return `${cantBack(them(docs), back, whose)} ${
      isOwn(docs)
        ? 'Replace with a new copy, on the Send card,'
        : 'Replace everything, under More options on the Send to Foundry page,'
    } sends this file's version.`;
  }
  /** By the entry whose Undo has them; no name for one that's gone from the file. */
  const lostElsewhere = $derived.by(() => {
    const by = new Map<string, LostOne[]>();
    for (const l of lost)
      if (l.row) by.set(l.row, [...(by.get(l.row) ?? []), l]);
    return [...by].map(([id, docs]) => ({
      id,
      entry: page?.rows.find((r) => r.id === id)?.name,
      docs,
      back: backOf(docs),
    }));
  });
  /** Those the list has with no pick. */
  const unsure = $derived(
    (comparison?.unsure ?? []).filter((u) =>
      comparison!.differences.some((d) => d.doc === u.key && !d.pick),
    ),
  );
  const unsureFiles = $derived([...new Set(unsure.flatMap((u) => u.files))]);

  const timeOf = (at: string | number) =>
    new Date(at).toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
    });

  // A result on screen has been seen, so it goes when the card is left.
  $effect(() => {
    if (result) untrack(() => tab.seen());
  });

  // An update can be undone whatever else the card shows.
  const toUndo = $derived(updating.toUndo);
  $effect(() => {
    if (toUndo) untrack(() => void updating.readUndo());
  });

  let root = $state<HTMLElement>();
  const press = (fn: () => unknown, focus?: string) => {
    removed = { row: '', text: '' };
    return pressIn(() => root, fn, focus);
  };
  const remove = (edit: SavedEdit) =>
    void press(async () => {
      const { id, name } = row!;
      await tab.removeEdit(edit.id);
      if (!page!.edits.some((e) => e.id === edit.id))
        removed = { row: id, text: editText(edit, name) };
    }, '.update-removed');
</script>

{#snippet alsoTakesBack()}
  {#each putsBack.back as v, i (i)}
    {v.what} goes back to {v.file ?? 'nothing'} in this file.
  {/each}
  {sentText(putsBack.sent)}
  {fileStayText(putsBack.stay)}
  {#if takesBack.saved && takesBack.stay}
    {formatNumber(takesBack.saved)} of the edits it saved in the app {plural(
      takesBack.saved,
      'is',
      'are',
    )} taken back too.
  {:else if takesBack.saved}
    The edits it saved in the app are taken back too.
  {:else if takesBack.back}
    The edits it changed in the app are put back too.
  {/if}
  {stayText(takesBack.stay, takesBack.saved)}
{/snippet}

{#snippet undoControl()}
  {#if updating.asksUndo}
    <div class="foundry-tab-notice">
      <p>
        {#if updating.undoesSend}
          Foundry changed since that send, or the entry was sent again. Undo puts
          back what the send took out, over any edits made since.
        {:else}
          Foundry changed since that update, or the entry was sent again. Undoing
          it puts back what was there before the update, over any edits made
          since. Something the update added is removed, even if it was edited in
          Foundry since, unless another entry goes with it.
          {@render alsoTakesBack()}
        {/if}
      </p>
      <div class="update-actions">
        <Button
          size="small"
          data-action="confirm-undo"
          disabled={tab.blocked}
          onclick={() =>
            void press(() => updating.undo({ evenIfChanged: true }), UNDONE)}
        >
          Undo anyway
        </Button>
        <Button
          variant="text"
          size="small"
          data-action="cancel-undo"
          onclick={() =>
            void press(
              () => updating.dropQuestion(),
              '[data-action="undo-update"]',
            )}
        >
          Cancel
        </Button>
      </div>
    </div>
  {:else if undoable}
    <div class="update-actions update-undo">
      <Button
        variant="text"
        size="small"
        data-action="undo-update"
        disabled={tab.blocked}
        onclick={() => void press(() => tab.undo(), UNDONE)}
      >
        {updating.undoesSend ? 'Undo' : 'Undo last update'}
      </Button>
      <span class="update-muted">
        {updating.undoesSend ? 'Sent' : 'Made'}
        {shortDay(undoable)}, {timeOf(undoable)}.
        {@render alsoTakesBack()}
      </span>
    </div>
  {/if}
{/snippet}

{#snippet goToSend()}
  <div>
    <Button
      variant="primary"
      size="small"
      data-action="go-to-send"
      onclick={() => onopen('send')}
    >
      Go to Send
    </Button>
  </div>
{/snippet}

{#snippet checked()}
  <p class="update-checked">
    <span class="update-muted">
      Compared with {world?.world} at {timeOf(updating.comparedAt)}
    </span>
    <Button
      variant="text"
      size="small"
      data-action="compare-again"
      disabled={tab.blocked}
      onclick={() => void press(() => tab.compare(), CHECK_AGAIN)}
    >
      Check again
    </Button>
  </p>
{/snippet}

{#if page && row}
  <div
    class="update-card"
    role="group"
    aria-label="Update in Foundry"
    tabindex="-1"
    bind:this={root}
  >
    <RunNote {tab} />
    {#if sending}<SendProgress progress={tab.progress} />{/if}

    {#if result}
      <div class="update-result" role="status" tabindex="-1" data-outcome>
        {#if result.error}
          <StatusText as="p" variant="error">
            {result.did === 'update'
              ? 'The update stopped'
              : result.bySend
                ? "Couldn't put back what a send took out"
                : "Couldn't undo the last update"}: {result.error}
          </StatusText>
          {#if inFileText}<p>{inFileText}</p>{/if}
          {#if result.did === 'update' && result.saved}
            <p>
              {savedText(result.saved)} all the same.
            </p>
          {/if}
          {#if lessText(result)}<p>{lessText(result)}</p>{/if}
          {#if result.did === 'undo' && tookBackText(result)}
            <p>{tookBackText(result)}</p>
          {/if}
        {:else if result.did === 'undo'}
          <p>
            {result.bySend
              ? 'What a send took out of Foundry is back.'
              : 'The last update was undone.'}
            {tookBackText(result)}
          </p>
          {#if result.kept?.length}
            <StatusText as="p" variant="warning">
              Left as they are: {result.kept.join(', ')}. Either they were sent
              again since, or another entry goes with them, or another entry's
              update lost them, and its Undo puts them back.{undoable &&
              undoable === result.undid
                ? ' This Undo can be tried again.'
                : ''}
            </StatusText>
          {/if}
          {#if result.unread?.length}
            <p>
              The app can't tell for sure whether something else needs them, as
              it couldn't read this:
            </p>
            <ul>
              {#each result.unread as what, i (i)}<li>{what}</li>{/each}
            </ul>
          {/if}
        {:else if result.outcome}
          <p>
            {isPartial
              ? `Not all of it was updated in ${result.world}.`
              : result.picked
                ? `Updated in ${result.world}.`
                : inFileText || result.saved || lessText(result)
                  ? ''
                  : "Nothing was sent: Foundry's versions are kept."}{result.outcome.packs.some(
              (p) => p.reload,
            )
              ? ' Reload Foundry (F5) to see all of it.'
              : ''}
            {inFileText}
            {#if result.saved}
              {savedText(result.saved)}, so later sends have {plural(
                result.saved,
                'it',
                'them',
              )} too.
            {/if}
            {lessText(result)}
          </p>
          <SendProblems
            outcome={result.outcome}
            one="document"
            many="documents"
          />
        {/if}
      </div>
    {/if}

    {#if !world}
      <p>{tab.noWorld}.</p>
    {:else if updating.tooOld}
      <OldModuleNote />
    {:else if updating.inModule}
      <p>
        It was last sent to a module, and only what's in the world's own
        compendiums can be updated. Send it to the world first.
      </p>
      {@render goToSend()}
    {:else if updating.problem}
      <StatusText as="p" variant="error" role="status">
        Couldn't compare it with {world.world}: {updating.problem}
      </StatusText>
      <div>
        <Button
          size="small"
          data-action="compare-again"
          disabled={tab.blocked}
          onclick={() =>
            void press(
              () => Promise.all([updating.readUndo(), tab.compare()]),
              CHECK_AGAIN,
            )}
        >
          Try again
        </Button>
      </div>
    {:else if line.off}
      <p>{line.line}</p>
    {:else if updating.isGone}
      <p>
        It's gone from Foundry: {world.world} has none of it any more. Send puts it
        back.
      </p>
      {@render goToSend()}
      {@render checked()}
    {:else if updating.needsPreparing}
      <p>
        {#if toLookAt.length}
          {names(toLookAt)}
          {plural(toLookAt.length, 'needs', 'need')} a look first. Then you see what
          would change in Foundry.
        {:else if page.byHand}
          The text of {names(toPrepare)} is new or changed. Prepare it first, then
          you see what would change in Foundry.
        {:else}
          The text of {names(toPrepare)} is new or changed. Your AI app reads it,
          then you see what would change in Foundry.
        {/if}
      </p>
      <div>
        {#if toLookAt.length || page.byHand}
          <Button
            variant="primary"
            size="small"
            data-action="go-to-prepare"
            onclick={() => onopen('prepare')}
          >
            Go to Prepare
          </Button>
        {:else}
          <Button
            variant="primary"
            size="small"
            data-action="prepare-and-compare"
            disabled={tab.blocked}
            onclick={() => void press(() => tab.prepare())}
          >
            Prepare and compare
          </Button>
        {/if}
      </div>
    {:else}
      {#if comparison && tab.isUnprepared}
        <p class="update-muted">
          {page.prepared(row) === 'look'
            ? 'It needs a look, so for now'
            : "It isn't prepared, so"}
          {updating.wentAsText
            ? 'it goes as text.'
            : 'this is about its text and fields only.'}
        </p>
      {/if}
      {#if updating.moved}
        <p class="foundry-tab-notice" role="status" tabindex="-1" data-outcome>
          {movedText} This is the new list. Your picks are kept where both versions
          are still the same.
        </p>
      {/if}

      {#each ownGroups as g (g.bySend)}
        <div class="foundry-tab-notice">
          <p>
            {g.bySend ? 'A send' : `An update of ${row.name}`} took {names(
              g.docs,
            )} out of Foundry without meaning to. Nobody removed {them(g.docs)} there.
            {howBack(g)}
          </p>
          {#if g === undoGroup}{@render undoControl()}{/if}
          {#if isNo(g.back) && isOwn(g.docs)}{@render goToSend()}{/if}
        </div>
      {/each}
      {#each lostElsewhere as { id, entry, docs, back } (id)}
        <div class="foundry-tab-notice">
          <p>
            An update of {entry ?? "an entry that isn't in this file any more"} took
            {names(docs)} out of Foundry without meaning to. Nobody removed {them(
              docs,
            )} there.
            {back === 'can'
              ? `Go Back, put the cursor in ${entry} and open Update there: Undo last update gets ${them(docs)} back.`
              : noBackText(
                  docs,
                  back,
                  entry ? `Undo last update for ${entry}` : 'Undo',
                )}
          </p>
          {#if isNo(back) && isOwn(docs)}{@render goToSend()}{/if}
        </div>
      {/each}
      {#if unsure.length}
        <div class="foundry-tab-notice">
          <p>
            {names(unsure)}
            {plural(unsure.length, "isn't", "aren't")} in Foundry. Someone removed
            {plural(unsure.length, 'it', 'them')} there, or an update or a send took
            {plural(unsure.length, 'it', 'them')} out without meaning to. This app
            can't tell, as it can't read what that kept:
          </p>
          <ul>
            {#each unsureFiles as file (file)}<li>{file}</li>{/each}
          </ul>
          <p>
            Check again once {plural(
              unsureFiles.length,
              'that file',
              'those files',
            )} can be read, or pick a version below.
          </p>
        </div>
      {/if}

      {#if comparison}
        {#if updating.isCurrent && !updating.hasWork && !lost.length}
          <StatusText as="p" variant="ok">
            Foundry has the latest version{has('foundry') || added.length
              ? ', with the edits made there'
              : ''}{has('left') ? ', without what was left out' : ''}.
            {#if inUse}
              {formatNumber(inUse)} saved {plural(
                inUse,
                'edit stands',
                'edits stand',
              )} in for what this file says.
            {/if}
          </StatusText>
        {/if}
        {#each sections as { id, label, differences } (id)}
          <section class="update-section">
            <h3>{label}</h3>
            {#if id === 'pick' && comparison.noCopy}
              <p class="foundry-tab-notice">
                This was sent before the app kept copies, so it can't tell who
                changed what. Pick a version of each. Next time it will know.
              </p>
            {/if}
            {#if id === 'pick' && differences.length > 1}
              <div class="update-actions">
                <Button
                  size="small"
                  data-action="pick-all-foundry"
                  disabled={updating.isLocked}
                  onclick={() => updating.pickAll('foundry')}
                >
                  All from Foundry
                </Button>
                <Button
                  size="small"
                  data-action="pick-all-file"
                  disabled={updating.isLocked}
                  onclick={() => updating.pickAll('file')}
                >
                  All from this file
                </Button>
              </div>
            {/if}
            {#each differences as d (d.id)}
              <DifferenceTable
                difference={d}
                pick={picks[d.id]}
                disabled={updating.isLocked}
                onpick={(side) => updating.pick(d.id, side)}
                saving={savings[d.id]}
                held={updating.isHeld}
                onsave={(on) => updating.keepInApp(d.id, on)}
              />
            {/each}
          </section>
        {/each}
        {#if added.length}
          <section class="update-section">
            <h3>Added in Foundry</h3>
            <p class="update-muted">
              An update leaves {plural(added.length, 'this', 'these')} in Foundry,
              saved in the app or not.
            </p>
            {#each added as a (a.id)}
              <DifferenceTable
                difference={a}
                saving={savings[a.id]}
                held={updating.isHeld}
                onsave={(on) => updating.keepInApp(a.id, on)}
              />
            {/each}
          </section>
        {/if}
        {#each ticks as [label, [{ does: what }]] (label)}
          <p class="update-muted">“{label}”: {what}</p>
        {/each}
        {#if removed.text && removed.row === row.id}
          <p class="update-removed" role="status" tabindex="-1" data-outcome>
            Removed from the app: {removed.text}. Nothing changed in Foundry yet.
          </p>
        {/if}
        {#if saved.length}
          <section class="update-section">
            <h3>Saved in the app</h3>
            {#each saved as { edit, aside, words } (edit.id)}
              <DifferenceTable
                difference={edit}
                {words}
                aside={aside ? whyAside(edit, page.edits) : ''}
                held={tab.blocked}
                onremove={() =>
                  remove({ ...edit, value: words.saved ?? edit.value })}
              />
            {/each}
          </section>
        {/if}
      {/if}

      {#if !updating.isCurrent}
        {#if !sending}
          <p class="update-muted" role="status">
            {comparison ? 'Checking again…' : 'Checking…'}
          </p>
        {/if}
      {:else}
        {@render checked()}
      {/if}
      {#if comparison && updating.hasWork}
        <div class="update-actions update-bar">
          <Button
            variant="primary"
            size="small"
            data-action="update-entry"
            disabled={!updating.canUpdate}
            onclick={() => void press(() => tab.update())}
          >
            {does}
          </Button>
          {#if updating.unpicked}
            <span class="update-muted">
              {formatNumber(updating.unpicked)} still
              {plural(updating.unpicked, 'needs', 'need')} a pick
            </span>
          {/if}
        </div>
      {/if}
    {/if}
    {#if !ownLost.length}{@render undoControl()}{/if}
  </div>
{/if}

<style>
  /* ── Update Card - Base ───────────────────────────────────────────────── */
  .update-card {
    display: grid;
    gap: var(--space-3);
    font-size: var(--text-sm);
    overflow-wrap: anywhere;

    /* StatusText's too. */
    & :global(p) {
      margin: 0;
    }
  }

  .update-muted {
    color: var(--text-muted);
  }

  /* ── Update Card - Result ─────────────────────────────────────────────── */
  .update-result {
    display: grid;
    gap: var(--space-2);

    & ul {
      margin: 0;
      padding-inline-start: var(--space-4);
    }
  }

  /* ── Update Card - Sections ───────────────────────────────────────────── */
  .update-section {
    display: grid;
    gap: var(--space-2);

    & h3 {
      margin: 0;
      color: var(--text-faint);
      font-size: var(--text-xs);
      font-weight: normal;
      letter-spacing: var(--tracking-wide);
      text-transform: uppercase;
    }
  }

  /* ── Update Card - Actions ────────────────────────────────────────────── */
  .update-actions,
  .update-checked {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-1) var(--space-2);
  }

  /* The button's text lines up with the rest. */
  .update-undo {
    margin-inline-start: calc(-1 * var(--hm-space-1-5));
  }

  /* In reach however long the list is: over the pane's own padding too. */
  .update-bar {
    position: sticky;
    inset-block-end: calc(-1 * var(--hm-space-1-5));
    padding-block: var(--space-2);
    background: var(--bg-panel);

    /* It names all it does, which can be longer than the pane is wide. */
    & :global(.button) {
      white-space: normal;
    }
  }
</style>
