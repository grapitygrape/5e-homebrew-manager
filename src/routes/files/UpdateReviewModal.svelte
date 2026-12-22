<!--
  UpdateReviewModal - what "Update from repo" will do to an edited file: the
  edits it keeps, the repo's changes it brings in, and each entry both sides
  changed, for the user to decide. Nothing is chosen in advance, and Update
  waits until every clash is settled.
-->
<script lang="ts">
  import DiffLines from '#lib/components/parser/DiffLines.svelte';
  import EntityLabel from '#lib/components/parser/EntityLabel.svelte';
  import {
    editProblem,
    type ClashChoice,
    type UpdateItem,
    type UpdatePlan,
  } from '#lib/engine/brew-update.ts';
  import Button from '#lib/ui/Button.svelte';
  import Modal from '#lib/ui/Modal.svelte';
  import StatusText from '#lib/ui/StatusText.svelte';
  import TextareaInput from '#lib/ui/TextareaInput.svelte';
  import { errorText, plural } from '#lib/util.ts';
  import UpdateItemList from './UpdateItemList.svelte';
  import { changeLines, valueText } from './update-lines.ts';

  let {
    name,
    plan,
    onapply,
    onclose,
  }: {
    name: string;
    plan: UpdatePlan;
    /** Writes the update; throws with the reason when it can't. */
    onapply: (choices: Record<string, ClashChoice>) => Promise<void>;
    onclose: () => void;
  } = $props();

  let picks = $state<Record<string, ClashChoice['use']>>({});
  let drafts = $state<Record<string, string>>({});
  let applying = $state(false);
  let failed = $state('');

  const of = (kind: UpdateItem['kind']) =>
    plan.theirs.filter((i) => i.kind === kind);

  /** A hand edit as its value, or what's wrong with it. */
  function readDraft(item: UpdateItem): { value: unknown } | { problem: string } {
    try {
      const value: unknown = JSON.parse(drafts[item.id] ?? '');
      const problem = editProblem(item, value);
      return problem ? { problem } : { value };
    } catch (e) {
      return { problem: `Not valid JSON: ${errorText(e)}` };
    }
  }

  const problems = $derived(
    Object.fromEntries(
      plan.clashes
        .filter((item) => picks[item.id] === 'edited')
        .map((item) => {
          const read = readDraft(item);
          return [item.id, 'problem' in read ? read.problem : ''];
        }),
    ),
  );
  const undecided = $derived(
    plan.clashes.filter((item) => !picks[item.id] || problems[item.id]).length,
  );

  function pick(item: UpdateItem, use: ClashChoice['use']) {
    if (use === 'edited')
      drafts[item.id] ??= valueText(item.mine ?? item.theirs);
    picks[item.id] = use;
  }

  async function apply() {
    const choices: Record<string, ClashChoice> = {};
    for (const item of plan.clashes) {
      const use = picks[item.id];
      if (use !== 'edited') {
        choices[item.id] = { use };
        continue;
      }
      const read = readDraft(item);
      if ('problem' in read) return;
      choices[item.id] = { use, value: read.value };
    }
    applying = true;
    failed = '';
    try {
      await onapply(choices);
    } catch (e) {
      failed = errorText(e);
    } finally {
      applying = false;
    }
  }
</script>

<Modal title="Update {name}" {onclose}>
  <div class="update-review">
    {#if plan.ambiguous.length}
      <StatusText as="p" variant="error" class="update-review-blocked">
        You edited {plan.ambiguous.map((a) => a.name).join(', ')}, and this file
        has more than one entry with that name and source, so there's no telling
        which one is yours. Make this update by hand.
      </StatusText>
    {/if}

    {#if plan.clashes.length}
      <section class="update-review-clashes">
        <h3 class="update-review-heading">
          You both changed ({plan.clashes.length}): choose for each
        </h3>
        {#each plan.clashes as item (item.id)}
          <fieldset class="update-review-clash" data-slot="clash">
            <legend class="update-review-legend">
              <EntityLabel type={item.prop} name={item.name} />
            </legend>
            <p class="update-review-key">
              {#if item.mine === undefined}
                You removed it. The repo changed it to:
              {:else if item.theirs === undefined}
                The repo removed it. Yours is:
              {:else}
                <span>− yours</span> <span>+ the repo's</span>
              {/if}
            </p>
            <DiffLines
              lines={item.theirs === undefined
                ? changeLines(undefined, item.mine)
                : changeLines(item.mine, item.theirs)}
            />
            <div class="update-review-choices">
              <label
                ><input
                  type="radio"
                  name={item.id}
                  data-action="clash-mine"
                  checked={picks[item.id] === 'mine'}
                  onchange={() => pick(item, 'mine')}
                />
                {item.mine === undefined ? 'Leave it out' : 'Keep mine'}</label
              >
              <label
                ><input
                  type="radio"
                  name={item.id}
                  data-action="clash-theirs"
                  checked={picks[item.id] === 'theirs'}
                  onchange={() => pick(item, 'theirs')}
                />
                {item.theirs === undefined
                  ? 'Remove it, as the repo did'
                  : "Use the repo's"}</label
              >
              <label
                ><input
                  type="radio"
                  name={item.id}
                  data-action="clash-edited"
                  checked={picks[item.id] === 'edited'}
                  onchange={() => pick(item, 'edited')}
                />
                Edit by hand</label
              >
            </div>
            {#if picks[item.id] === 'edited'}
              <TextareaInput
                mono
                rows={12}
                spellcheck={false}
                aria-label="{item.name} as JSON"
                data-field="clash-json"
                bind:value={drafts[item.id]}
              />
              {#if problems[item.id]}
                <StatusText variant="error">{problems[item.id]}</StatusText>
              {/if}
            {/if}
          </fieldset>
        {/each}
      </section>
    {/if}

    <UpdateItemList heading="Your edits, kept" items={plan.mine} side="mine" />
    <UpdateItemList
      heading="Removed by the repo"
      items={of('removed')}
      side="theirs"
    />
    <UpdateItemList
      heading="Updated by the repo"
      items={of('changed')}
      side="theirs"
    />
    <UpdateItemList
      heading="Added by the repo"
      items={of('added')}
      side="theirs"
    />
  </div>

  {#snippet footer()}
    {#if failed}
      <StatusText variant="error">{failed}</StatusText>
    {:else if undecided}
      <StatusText
        >{undecided} {plural(undecided, 'clash', 'clashes')} to settle</StatusText
      >
    {/if}
    <Button onclick={onclose} data-action="cancel-update">Cancel</Button>
    <Button
      variant="primary"
      data-action="apply-update"
      disabled={applying || undecided > 0 || plan.ambiguous.length > 0}
      onclick={apply}>{applying ? 'Updating…' : 'Update'}</Button
    >
  {/snippet}
</Modal>

<style>
  /* ── Update Review - Layout ───────────────────────────────────────────── */
  .update-review,
  .update-review-clashes {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }

  .update-review {
    flex: 1;
    min-block-size: 0;
    overflow-y: auto;
  }

  .update-review-heading {
    margin: 0;
    font-size: var(--text-sm);
  }

  /* ── Update Review - Clashes ──────────────────────────────────────────── */
  .update-review-clash {
    min-inline-size: 0;
    margin: 0;
    padding: var(--space-2) var(--space-3) var(--space-3);
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
  }

  .update-review-legend {
    display: flex;
    align-items: baseline;
    gap: var(--space-2);
    padding-inline: var(--space-1);
  }

  .update-review-key {
    display: flex;
    gap: var(--space-3);
    margin: 0;
    font-size: var(--text-xs);
    color: var(--text-muted);
  }

  .update-review-choices {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-3);
    margin-block: var(--space-2);
    font-size: var(--text-sm);
  }
</style>
