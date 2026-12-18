<!--
  BuildView - the Build New Source page's body, over a BuildPage (lib/state/
  build-page.svelte.ts): your content, the source's details, the call size,
  the run (stage strip, the agent that answers on the desktop, requests to
  answer, failures) and, once the run is
  saved, what to do next. Kept apart from +page.svelte so a test can render
  it over a state class with a fake io.
-->
<script lang="ts">
  import View from '#lib/ui/View.svelte';
  import ViewHeader from '#lib/ui/ViewHeader.svelte';
  import Banner from '#lib/ui/Banner.svelte';
  import Button from '#lib/ui/Button.svelte';
  import Link from '#lib/ui/Link.svelte';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import SelectInput from '#lib/ui/SelectInput.svelte';
  import StatusText from '#lib/ui/StatusText.svelte';
  import TextInput from '#lib/ui/TextInput.svelte';
  import TextareaInput from '#lib/ui/TextareaInput.svelte';
  import AnswerRoute from '#lib/components/intake/AnswerRoute.svelte';
  import WaitingCall from '#lib/components/intake/WaitingCall.svelte';
  import SendToFoundry from '#lib/components/build/SendToFoundry.svelte';
  import MakeChanges from '#lib/components/build/MakeChanges.svelte';
  import LastChange from '#lib/components/build/LastChange.svelte';
  import { runtime } from '#lib/state/runtime.svelte.ts';
  import { CALL_SIZE_PRESETS } from '#lib/engine/intake/index.ts';
  import { passageLine, type Coverage } from '#lib/engine/convert/index.ts';
  import { plural } from '#lib/util.ts';
  import { STAGE_LABEL, type BuildPage, type BuildBusy } from '#lib/state/build-page.svelte.ts';
  import type { BuildListing } from '#lib/engine/build/index.ts';
  import { AGENTS, MAX_AT_ONCE, agentLabel, agentMissing, type AgentId } from '#lib/agent-answer.ts';

  let {
    page,
    home,
    desktop = runtime.tauri,
  }: {
    page: BuildPage;
    home?: string;
    /** Only the desktop app can start the creator's agent. */
    desktop?: boolean;
  } = $props();

  const busyText: Record<Exclude<BuildBusy, ''>, string> = {
    load: 'Reading…',
    start: 'Reading the text and writing the first requests…',
    pdf: 'Reading the PDF…',
    check: 'Checking replies…',
    'save-again': 'Saving the Foundry version…',
    change: 'Applying the change…',
    'accept-loss': 'Accepting the loss…',
    agent: 'Your agent is answering the requests…',
  };

  let picker = $state<HTMLInputElement>();
  let pdfPicker = $state<HTMLInputElement>();
  // The input and the form are fixed once a run exists.
  const locked = $derived(!!page.busy || !!page.build);
  const message = $derived(
    `Run the homebrew intake on "${page.file}"${page.files?.dataRoot ? `, app data "${page.files.dataRoot}"` : ''}.`,
  );
  const answered = $derived(page.files?.replied.length ?? 0);

  async function openMarkdown(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const f = input.files?.[0];
    if (!f) return;
    page.loadText(await f.text());
    input.value = '';
  }

  async function openPdf(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const f = input.files?.[0];
    // Cleared at once so choosing the same file again still fires.
    const file = f ? { name: f.name, arrayBuffer: () => f.arrayBuffer() } : null;
    input.value = '';
    if (file) await page.readPdf(file);
  }

  // Call size: a preset, or a number typed in.
  const kTokens = (n: number) => `${Math.round(n / 1000)}k`;
  const percent = (c: Coverage) => `${c.percent.toFixed(1)}%`;

  const sizeChoice = $derived(
    page.custom || !CALL_SIZE_PRESETS.includes(page.callTokens) ? 'custom' : String(page.callTokens),
  );
</script>

{#snippet runLinks(runs: BuildListing[])}
  <ul class="build-runs">
    {#each runs as r (r.file)}
      <li>
        <Link size="small" variant="text" data-action="open-run" href="/build?file={encodeURIComponent(r.file)}"
          >{r.full ?? r.file}</Link
        >
        <span class="build-muted">{STAGE_LABEL[r.stage]} · {r.file}</span>
      </li>
    {/each}
  </ul>
{/snippet}

<View width="wide">
  <ViewHeader>
    <h1>Build New Source</h1>
    <p>
      Turn pasted text or a markdown book into a new homebrew file and its Foundry version. Claude Code, or a
      chat, answers the requests; the manager checks what comes back and writes the file.
    </p>
  </ViewHeader>

  {#if page.banner}
    <Banner tone={page.banner.tone} text={page.banner.text} ondismiss={() => (page.banner = null)} />
  {/if}
  <!-- Always drawn, so a screen reader hears the text when it is filled in. -->
  <div class="build-progress" role="status">{page.busy ? busyText[page.busy] : ''}</div>
  {#if page.loadError}
    <EmptyState variant="error">Couldn't read this run: {page.loadError}</EmptyState>
  {/if}

  <!-- ── Runs ──────────────────────────────────────────────────────────── -->
  {#if page.shows('') && page.runs.length}
    <section class="build-section" aria-labelledby="build-runs-title">
      <h2 id="build-runs-title">Your runs</h2>
      {#if page.openRuns.length}
        <h3>Unfinished</h3>
        {@render runLinks(page.openRuns)}
      {/if}
      {#if page.doneRuns.length}
        <h3>Done</h3>
        {@render runLinks(page.doneRuns)}
      {/if}
    </section>
  {/if}

  <!-- ── 1 Your content ─────────────────────────────────────────────────── -->
  <section class="build-section" aria-labelledby="build-content-title">
    <h2 id="build-content-title"><span class="build-step">1</span> Your content</h2>
    <TextareaInput
      mono
      rows={8}
      placeholder="Paste the text or markdown of the book here"
      aria-label="Text or markdown to build from"
      disabled={locked}
      bind:value={page.input}
      onblur={() => !page.source && page.guess()}
    />
    <div class="build-row">
      <Button data-action="open-markdown" disabled={locked} onclick={() => picker?.click()}>Open .md</Button>
      <input
        bind:this={picker}
        class="build-file-input"
        type="file"
        accept=".md,.markdown,.txt"
        tabindex="-1"
        aria-label="Open a markdown file"
        onchange={openMarkdown}
      />
      <Button data-action="guess-source" disabled={locked || !page.input.trim()} onclick={() => page.guess()}
        >Guess the details</Button
      >
      {#if page.build}
        <span class="build-muted"
          >{page.build.pdf ? `PDF: ${page.build.pdf.name}` : 'This run has no PDF.'}</span
        >
      {:else}
        <Button data-action="pick-pdf" disabled={locked} onclick={() => pdfPicker?.click()}>Choose PDF…</Button>
        <input
          bind:this={pdfPicker}
          class="build-file-input"
          type="file"
          accept=".pdf,application/pdf"
          tabindex="-1"
          aria-label="Choose the book's PDF"
          onchange={openPdf}
        />
        {#if page.pdf}
          <span data-field="pdf-name"
            >{page.pdf.name} · {page.pdf.pages} {plural(page.pdf.pages, 'page')}</span
          >
          <Button data-action="remove-pdf" size="small" disabled={locked} onclick={() => page.removePdf()}
            >Remove PDF</Button
          >
        {:else}
          <span class="build-muted"
            >Optional. With the PDF, tables and stat blocks the text garbles are checked against its pages.</span
          >
        {/if}
      {/if}
    </div>
    {#if page.pdfError}<StatusText as="p" variant="error" role="alert">{page.pdfError}</StatusText>{/if}
  </section>

  <!-- ── 2 Source ───────────────────────────────────────────────────────── -->
  <section class="build-section" aria-labelledby="build-source-title">
    <h2 id="build-source-title"><span class="build-step">2</span> Source</h2>
    {#if page.source}
      {@const source = page.source}
      <div class="build-form">
        <label>
          Title
          <TextInput
            value={source.full}
            disabled={locked}
            oninput={(e) => page.setField('full', e.currentTarget.value)}
          />
        </label>
        <label>
          Abbreviation
          <TextInput
            value={source.abbreviation}
            disabled={locked}
            oninput={(e) => page.setField('abbreviation', e.currentTarget.value)}
          />
        </label>
        <label>
          Id
          <TextInput
            value={source.json}
            disabled={locked}
            oninput={(e) => page.setField('json', e.currentTarget.value)}
          />
        </label>
        <label>
          Author
          <TextInput
            value={source.author}
            disabled={locked}
            oninput={(e) => page.setField('author', e.currentTarget.value)}
          />
        </label>
        <fieldset class="build-rules" disabled={locked}>
          <legend>Rules</legend>
          <label>
            <input
              type="radio"
              name="build-rules"
              value="2024"
              checked={source.rules === '2024'}
              onchange={() => page.setField('rules', '2024')}
            />
            2024
          </label>
          <label>
            <input
              type="radio"
              name="build-rules"
              value="2014"
              checked={source.rules === '2014'}
              onchange={() => page.setField('rules', '2014')}
            />
            2014
          </label>
        </fieldset>
        <label class="build-form-wide">
          File
          <TextInput
            value={page.file}
            disabled={locked}
            oninput={(e) => page.setField('file', e.currentTarget.value)}
          />
        </label>
      </div>
      {#each page.problems as p (p)}<StatusText as="p" variant="warning">{p}</StatusText>{/each}
    {:else}
      <p class="build-muted">Paste or open some text and the details are guessed from it for you to confirm.</p>
    {/if}
  </section>

  <!-- ── Call size ──────────────────────────────────────────────────────── -->
  <section class="build-section" aria-labelledby="build-size-title">
    <h2 id="build-size-title">Call size</h2>
    {#if page.build}
      <p class="build-muted">
        This run's requests hold up to about {kTokens(page.runCallTokens)} tokens of text each. It was set when the
        run started.
      </p>
    {:else}
      <div class="build-row">
        <label class="build-size">
          Tokens per request
          <SelectInput
            value={sizeChoice}
            disabled={locked}
            onchange={(e) => page.chooseSize((e.currentTarget as HTMLSelectElement).value)}
          >
            {#each CALL_SIZE_PRESETS as n (n)}<option value={String(n)}>{kTokens(n)} tokens</option>{/each}
            <option value="custom"
              >{sizeChoice === 'custom' ? `${kTokens(page.callTokens)} tokens (custom)` : 'Custom…'}</option
            >
          </SelectInput>
        </label>
        {#if page.custom}
          <TextInput
            class="build-size-custom"
            type="number"
            min="1000"
            step="1000"
            aria-label="Tokens of text per request"
            aria-invalid={page.sizeProblem ? 'true' : undefined}
            disabled={locked}
            value={page.customText}
            oninput={(e) => page.setCustomText(e.currentTarget.value)}
          />
        {/if}
        <span class="build-muted">Bigger requests mean fewer prompts, but more to check in each answer.</span>
      </div>
      {#if page.sizeProblem}<StatusText as="p" variant="warning">{page.sizeProblem}</StatusText>{/if}
    {/if}
    {#if !page.build}
      <div class="build-row">
        <Button variant="primary" data-action="start-build" disabled={!page.canStart} onclick={page.start}
          >Start run</Button
        >
      </div>
    {/if}
  </section>

  <!-- ── 3 Run ──────────────────────────────────────────────────────────── -->
  {#if page.build}
    <section class="build-section" aria-labelledby="build-run-title">
      <h2 id="build-run-title"><span class="build-step">3</span> Run</h2>
      <AnswerRoute {message} {answered} {desktop} {home} />
      <ol class="build-strip" aria-label="Stages">
        {#each page.strip as step (step.key)}
          <li
            class="build-strip-step"
            class:build-strip-done={step.state === 'done'}
            class:build-strip-active={step.state === 'active'}
            aria-current={step.state === 'active' ? 'step' : undefined}
          >
            {step.label}{step.state === 'done' ? ' ✓' : ''}{step.progress ? ` ${step.progress}` : ''}
          </li>
        {/each}
      </ol>
      <div class="build-row">
        <Button
          data-action="check-replies"
          disabled={!!page.busy}
          title="Check the answers that came back and carry the run on"
          onclick={() => page.check()}>Check replies{page.unchecked ? ` (${page.unchecked})` : ''}</Button
        >
        {#if page.files?.dir}<span class="build-muted">The requests and answers are in <code>{page.files.dir}</code>.</span>{/if}
      </div>

      {#if desktop}
        <div class="build-row build-agent">
          <label class="build-agent-pick">
            Answer with
            <SelectInput
              value={page.agent?.id ?? ''}
              disabled={!!page.busy}
              onchange={(e) => page.chooseAgent((e.currentTarget as HTMLSelectElement).value as AgentId | '')}
            >
              <option value="">Pick your agent…</option>
              {#each AGENTS as a (a.id)}<option value={a.id}>{a.label}</option>{/each}
            </SelectInput>
          </label>
          {#if page.agent?.id === 'custom'}
            <TextInput
              class="build-agent-command"
              aria-label="The command that starts your agent"
              placeholder="my-agent --acp"
              disabled={!!page.busy}
              value={page.agent.command ?? ''}
              onchange={(e) => page.setAgentField('command', e.currentTarget.value)}
            />
          {:else if page.agent?.id === 'api'}
            <TextInput
              class="build-agent-url"
              aria-label="The API's base URL"
              placeholder="https://api.openai.com/v1"
              disabled={!!page.busy}
              value={page.agent.baseUrl ?? ''}
              onchange={(e) => page.setAgentField('baseUrl', e.currentTarget.value)}
            />
            <TextInput
              class="build-agent-model"
              aria-label="The model to ask"
              placeholder="Model"
              disabled={!!page.busy}
              value={page.agent.model ?? ''}
              onchange={(e) => page.setAgentField('model', e.currentTarget.value)}
            />
            <label class="build-agent-pick">
              At once
              <TextInput
                class="build-agent-at-once"
                type="number"
                min="1"
                max={String(MAX_AT_ONCE)}
                disabled={!!page.busy}
                value={String(page.agent.concurrency ?? 1)}
                onchange={(e) => page.setAgentField('concurrency', e.currentTarget.value)}
              />
            </label>
          {/if}
          {#if page.busy === 'agent'}
            <Button data-action="stop-agent" disabled={page.stopping} onclick={() => page.stopAgent()}
              >{page.stopping ? 'Stopping…' : 'Stop'}</Button
            >
          {:else if page.agent}
            <Button variant="primary" data-action="answer-with-agent" disabled={!page.canAnswer} onclick={page.answerWithAgent}
              >Answer {page.waiting.length} {plural(page.waiting.length, 'request')} with {agentLabel(page.agent)}</Button
            >
          {/if}
        </div>
        {#if page.agent && agentMissing(page.agent)}<StatusText as="p" variant="warning">{agentMissing(page.agent)}</StatusText>{/if}
        <p class="build-muted">
          {#if page.agent?.id === 'api'}
            The backup to an agent: any provider with an OpenAI-compatible API, or a model server on this computer. The
            key comes from <code>HBM_API_KEY</code> (or the provider's own, such as <code>OPENAI_API_KEY</code>) in your
            environment or the data folder's <code>.env</code>; the app never saves it.
          {:else}
            Your coding agent answers on your own sign-in and plan, a few requests at a time, and the run carries on as
            each answer is checked. It sees only the request: it gets no files and may not run anything.
          {/if}
        </p>
      {/if}

      <!-- The Make changes card is in the Done section; until the run is there, the result stays here. -->
      {#if page.lastChange && page.stage !== 'done'}<LastChange change={page.lastChange} />{/if}

      {#if page.waiting.length}
        <div class="build-waiting">
          <h3>
            Waiting for an answer
            <span class="build-muted">{page.waiting.length}</span>
          </h3>
          {#each page.waiting as w (w.call.id)}
            <WaitingCall
              call={w.call}
              names={w.names}
              noun={w.build ? 'section' : 'record'}
              error={page.pasteError[w.call.id]}
              disabled={!!page.busy}
              oncopy={() => page.copyPrompt(w.call.id)}
              onsend={(provider) => page.sendPrompt(w.call.id, provider)}
              onsave={(text) => page.savePaste(w.call.id, text)}
            />
          {/each}
        </div>
      {/if}
    </section>
  {/if}

  {#if page.coverage}
    {@const c = page.coverage}
    <section class="build-section build-failures" aria-labelledby="build-coverage-title">
      <h2 id="build-coverage-title">Text kept</h2>
      <p>
        {percent(c.markdown)} of your text's words are in the file{#if c.pdf}, and {percent(c.pdf)} of the PDF's{/if}.
      </p>
      {#if c.markdown.passages.length}
        <p class="build-muted">Missing from the file, longest first:</p>
        <ul>
          {#each c.markdown.passages as p, i (i)}<li>{passageLine(p)}</li>{/each}
        </ul>
      {/if}
      {#if c.pdf?.passages.length}
        <p class="build-muted">In the PDF but not in the file (your text may have lost these too), longest first:</p>
        <ul>
          {#each c.pdf.passages as p, i (i)}<li>{passageLine(p)}</li>{/each}
        </ul>
      {/if}
      {#if page.lossWaiting}
        <StatusText as="p" variant="warning">
          Too much is missing for the run to finish by itself. Check what's listed; if the file can do without it,
          accept the loss.
        </StatusText>
        <div class="build-row">
          <Button data-action="accept-loss" disabled={!!page.busy} onclick={page.acceptLoss}>Accept the loss</Button>
        </div>
      {:else if page.build?.lossAcceptedAt}
        <p class="build-muted">You accepted the loss.</p>
      {/if}
    </section>
  {/if}

  {#if page.leftOut}
    <section class="build-section build-failures" aria-labelledby="build-failures-title">
      <h2 id="build-failures-title">Left out ({page.leftOut})</h2>
      {#if page.failed.length}
        <p class="build-muted">These didn't make it into the file. Everything else was kept.</p>
        <ul>
          {#each page.failed as f, i (i)}
            {@const heading = page.headings[f.section] ?? f.section}
            <li>
              <strong>{heading}</strong>{f.name && f.name !== heading ? ` · ${f.name}` : ''}: {f.reason}
            </li>
          {/each}
        </ul>
      {/if}
      {#if page.foundryFailed.length}
        <p class="build-muted">
          These are in the file, but their Foundry answer failed the checks, so they go to Foundry without it.
          Prepare for Foundry can ask again.
        </p>
        <ul>
          {#each page.foundryFailed as f (f.id)}
            <li><strong>{f.name}</strong>: {f.reason}</li>
          {/each}
        </ul>
      {/if}
    </section>
  {/if}

  {#if page.converterNotes.length}
    <section class="build-section build-failures" aria-labelledby="build-converter-notes-title">
      <h2 id="build-converter-notes-title">The converter's notes ({page.converterNotes.length})</h2>
      <p class="build-muted">What the converter couldn't read for sure when the run started. Check these in the file.</p>
      <ul>
        {#each page.converterNotes as n, i (i)}
          <li>{n}</li>
        {/each}
      </ul>
    </section>
  {/if}

  <!-- ── 4 Done ─────────────────────────────────────────────────────────── -->
  {#if page.stage === 'done'}
    <section class="build-section" aria-labelledby="build-done-title">
      <h2 id="build-done-title"><span class="build-step">4</span> Done</h2>
      <p>
        <strong>Homebrew file</strong>: <code>{page.file}</code>
        <Link size="small" href="/files">Open in Manage Homebrew Files</Link>
        <Link size="small" href="/parser?file={encodeURIComponent(page.file)}">Open in Parser</Link>
      </p>
      <p>
        <strong>Foundry version</strong> (saved):
        {#if page.snapshotDir}<code>{page.snapshotDir}</code>{/if}
        <Button
          size="small"
          data-action="save-again"
          disabled={!!page.busy}
          title="Save the Foundry version again from the file as it is now"
          onclick={page.saveAgain}>Save again</Button
        >
      </p>
      {#if page.missingScores !== null}
        <StatusText as="p" variant="warning">
          No PDF was given:
          {#if page.missingScores}
            {page.missingScores} {plural(page.missingScores, 'creature')} may be missing ability scores;
          {/if}
          tables weren't checked against the page.
        </StatusText>
      {/if}
      <div class="build-slots">
        <SendToFoundry file={page.file} />
        <MakeChanges {page} />
      </div>
    </section>
  {/if}
</View>

<style>
  /* ── Build - Layout ────────────────────────────────────────────────────── */
  .build-section {
    display: grid;
    gap: var(--space-2);
    margin-block-end: var(--space-5);

    & h2,
    & h3 {
      margin: 0;
      font-size: var(--text-lg);
    }

    & h3 {
      font-size: var(--text-base);
    }

    & p {
      margin: 0;
    }
  }

  .build-step {
    display: inline-grid;
    place-items: center;
    inline-size: 1.5rem;
    block-size: 1.5rem;
    margin-inline-end: var(--space-1);
    border: 1px solid var(--border);
    border-radius: 50%;
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  .build-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
  }

  .build-muted {
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  .build-progress {
    color: var(--text-muted);
    font-size: var(--text-sm);

    &:not(:empty) {
      margin-block-end: var(--space-3);
    }
  }

  .build-file-input {
    display: none;
  }

  /* ── Build - Source Form ───────────────────────────────────────────────── */
  .build-form {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr));
    gap: var(--space-3);

    & label {
      display: grid;
      gap: var(--space-1);
      font-size: var(--text-sm);
    }
  }

  .build-form-wide {
    grid-column: 1 / -1;
  }

  .build-rules {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-3);
    margin: 0;
    padding: 0;
    border: 0;

    & legend {
      padding: 0;
      font-size: var(--text-sm);
    }

    & label {
      display: inline-flex;
      align-items: center;
      gap: var(--space-1);
    }
  }

  .build-size {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    font-size: var(--text-sm);
  }

  .build-row :global(.build-size-custom) {
    inline-size: 7rem;
  }

  /* ── Build - Agent ─────────────────────────────────────────────────────── */
  .build-agent-pick {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    font-size: var(--text-sm);
  }

  .build-agent :global(:where(.build-agent-command, .build-agent-url)) {
    inline-size: 16rem;
  }

  .build-agent :global(.build-agent-model) {
    inline-size: 12rem;
  }

  .build-agent :global(.build-agent-at-once) {
    inline-size: 4rem;
  }

  /* ── Build - Stage Strip ───────────────────────────────────────────────── */
  .build-strip {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .build-strip-step {
    padding-block: var(--space-1);
    padding-inline: var(--space-3);
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    color: var(--text-faint);
    font-size: var(--text-sm);
  }

  .build-strip-done {
    color: var(--text-main);
  }

  .build-strip-active {
    border-color: var(--gold);
    color: var(--text-main);
  }

  /* ── Build - Run List ──────────────────────────────────────────────────── */
  .build-runs {
    display: grid;
    gap: var(--space-1);
    margin: 0;
    padding: 0;
    list-style: none;

    & li {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-2);
    }
  }

  /* ── Build - Requests And Failures ─────────────────────────────────────── */
  .build-waiting {
    display: grid;
    gap: var(--space-1);
  }

  .build-failures ul {
    display: grid;
    gap: var(--space-1);
    margin: 0;
    padding-inline-start: var(--space-5);
    font-size: var(--text-sm);
  }

  /* ── Build - Done ──────────────────────────────────────────────────────── */
  .build-slots {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(16rem, 1fr));
    gap: var(--space-3);
  }
</style>
