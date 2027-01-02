<!--
  BuildView - the Build New Source page's body, over a BuildPage (lib/state/
  build-page.svelte.ts). Five steps, all on the page at once, the one in hand
  open: add your book (a text, or a homebrew file there already), name it
  (nothing starts until the name is confirmed),
  convert (what will happen, who answers, then the run), review the
  conversion (what is worth a look, and changes to make), send to Foundry
  (where the brew is now: the file and Foundry). The page opens on the runs kept in the app data, so a run is found
  again after leaving. Kept apart from +page.svelte so a test can render it
  over a state class with a fake io.
-->
<script lang="ts">
  import { goto } from '$app/navigation';
  import View from '#lib/ui/View.svelte';
  import ViewHeader from '#lib/ui/ViewHeader.svelte';
  import Badge from '#lib/ui/Badge.svelte';
  import Banner from '#lib/ui/Banner.svelte';
  import Button from '#lib/ui/Button.svelte';
  import Link from '#lib/ui/Link.svelte';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import Panel from '#lib/ui/Panel.svelte';
  import SelectInput from '#lib/ui/SelectInput.svelte';
  import StatusText from '#lib/ui/StatusText.svelte';
  import Steps from '#lib/ui/Steps.svelte';
  import StepList from '#lib/ui/StepList.svelte';
  import StepStatus, { STEP_LABELS } from '#lib/components/deploy/StepStatus.svelte';
  import TextInput from '#lib/ui/TextInput.svelte';
  import TextareaInput from '#lib/ui/TextareaInput.svelte';
  import AnswerRoute from '#lib/components/intake/AnswerRoute.svelte';
  import WaitingCall from '#lib/components/intake/WaitingCall.svelte';
  import ConversionSummary from '#lib/components/build/ConversionSummary.svelte';
  import LastChange from '#lib/components/build/LastChange.svelte';
  import { runtime } from '#lib/state/runtime.svelte.ts';
  import { foundryEnabled } from '#lib/state/foundry-enabled.svelte.ts';
  import { CALL_SIZE_PRESETS } from '#lib/engine/intake/index.ts';
  import type { Coverage } from '#lib/engine/convert/index.ts';
  import { formatLocalDate, plural } from '#lib/util.ts';
  import { BUSY_TEXT, PAGE_STEPS, type BuildPage, type WaitingRequest } from '#lib/state/build-page.svelte.ts';
  import { brewFileName, fileNameProblem, listingState } from '#lib/engine/build/index.ts';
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

  let picker = $state<HTMLInputElement>();
  let pdfPicker = $state<HTMLInputElement>();
  /** The name of the markdown file opened, for step 1's summary; pasted text has none. */
  let bookName = $state('');
  /** The homebrew file chosen in the list, before Use this file. */
  let chosenFile = $state('');
  /** What the run is or will be made from is a homebrew file, not a text. */
  const fromFile = $derived(!!page.picked || !!page.build?.fromFile);
  /** Step 1 opened again with Change after the details were confirmed. */
  let editingBook = $state(false);
  /** Another file name for a run whose own can't be written; the suggestion until something is typed. */
  let typedName = $state<string | null>(null);
  const newName = $derived(typedName ?? (page.build ? brewFileName(page.build.source) : ''));
  /** The file name, id and abbreviation: opened when one can't be used, and never closed while it's being typed. */
  let moreOpen = $state(false);
  $effect(() => {
    if (page.problems.length) moreOpen = true;
  });
  // The input and the form are fixed once a run exists.
  const locked = $derived(!!page.busy || !!page.build);
  const message = $derived(
    `Run the homebrew intake on "${page.file}"${page.files?.dataRoot ? `, app data "${page.files.dataRoot}"` : ''}.`,
  );
  const answered = $derived(page.files?.replied.length ?? 0);
  const words = $derived(page.input.trim() ? page.input.trim().split(/\s+/).length : 0);
  /** Step 1 is open until the name is confirmed, unless Change opened it again. */
  const bookOpen = $derived(!page.build && (!page.detailsConfirmed || editingBook));
  const stopLabel = $derived(page.dropping ? 'Stopping…' : page.stopping ? 'Stop now' : 'Stop');
  const resumeLabel = $derived(
    page.build?.agentRun === 'stopped' || !page.waiting.length ? 'Resume' : `Answer the ${page.waiting.length} waiting`,
  );
  const landed = $derived(!!page.build?.landedAt);
  const percentDone = $derived(page.requests.total ? Math.round((page.requests.done / page.requests.total) * 100) : 0);
  const sharedRuns = $derived(page.shows('') ? page.runs : []);
  /**
   * Which measure held the run: the text the file lost, or the PDF pages the
   * text never had (a Markdown export that stopped early, say).
   */
  const lossLine = $derived.by(() => {
    const c = page.coverage;
    if (!c) return '';
    if (c.pdf && c.pdf.percent < c.markdown.percent)
      return `Your text holds only ${percent(c.pdf)} of the PDF's words (the file kept ${percent(c.markdown)} of your text)`;
    return `Only ${percent(c.markdown)} of your text's words made it into the file`;
  });

  async function openMarkdown(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const f = input.files?.[0];
    if (!f) return;
    page.loadText(await f.text());
    bookName = f.name;
    editingBook = false;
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

  async function useFile() {
    await page.pickFile(chosenFile);
    if (page.picked) editingBook = false;
  }

  function changeBook() {
    if (page.picked) page.unpickFile();
    else editingBook = true;
  }

  function confirm() {
    page.confirmDetails();
    editingBook = false;
  }

  async function discardOpenBuild() {
    if (await page.discardBuild(page.file)) await goto('/build', { replace: true });
  }

  async function changeFileName() {
    await page.changeFileName(newName);
    if (!page.nameProblem) typedName = null;
  }

  /** The strip's steps move the view to their card. */
  function goToStep(i: number) {
    document.getElementById(`build-step-${i + 1}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  // The agent's models are read once it is picked (it starts for a moment to say): in Convert, or for Make changes.
  $effect(() => {
    if (desktop && (page.step === 2 || page.stage === 'done') && page.agent && page.agent.id !== 'api' && page.agentOptions === null && !page.readingOptions)
      void page.loadAgentOptions();
  });

  // Call size: a preset, or a number typed in.
  const kTokens = (n: number) => `${Math.round(n / 1000)}k`;
  const percent = (c: Coverage) => `${c.percent.toFixed(1)}%`;
  const when = (iso?: string) => (iso ? formatLocalDate(Date.parse(iso)) : '');

  const sizeChoice = $derived(
    page.custom || !CALL_SIZE_PRESETS.includes(page.callTokens) ? 'custom' : String(page.callTokens),
  );
</script>

{#snippet stepNumber(i: number)}
  <span
    class="build-step-number"
    class:build-step-number-current={page.step === i}
    class:build-step-number-done={page.step > i}
    aria-hidden="true"
    >{#if page.step > i}<i class="fa-sharp-duotone fa-regular fa-check"></i>{:else}{i + 1}{/if}</span
  >
{/snippet}

{#snippet agentPicker()}
  <div class="build-row build-agent">
    <label class="build-agent-pick">
      {page.stage === 'done' ? 'Made by' : 'Answered by'}
      <SelectInput
        value={page.agent?.id ?? ''}
        data-action="agent-pick"
        disabled={!!page.busy && page.busy !== 'agent'}
        onchange={(e) => page.chooseAgent((e.currentTarget as HTMLSelectElement).value as AgentId | '')}
      >
        <option value="">{page.stage === 'done' ? 'None' : "None: I'll answer them myself"}</option>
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
    {#if page.agent && page.agent.id !== 'api'}
      {#each page.agentOptions ?? [] as o (o.category)}
        <label class="build-agent-pick">
          {o.category === 'model' ? 'Model' : 'Thinking'}
          <SelectInput
            value={page.agentSetting(o.category)}
            data-action={o.category === 'model' ? 'agent-model' : 'agent-thinking'}
            disabled={!!page.busy && page.busy !== 'agent'}
            onchange={(e) => page.setAgentSetting(o.category, (e.currentTarget as HTMLSelectElement).value)}
          >
            {#each o.choices as c (c.value)}<option value={c.value}>{c.name}</option>{/each}
          </SelectInput>
        </label>
      {/each}
    {/if}
    {#if page.build}
      {#if page.busy === 'agent'}
        <Button
          data-action="stop-agent"
          disabled={page.dropping}
          title={page.stopping
            ? "Drop the answers under way too. Their requests wait for Resume."
            : 'Start no more requests; the ones under way finish'}
          onclick={() => page.stopAgent()}
          >{stopLabel}</Button
        >
      {:else if page.agent && page.canAnswer}
        <!-- Only after Stop, or once an API or custom agent has what it needs: picking one is the go-ahead. -->
        <Button variant="primary" data-action="resume-agent" onclick={page.resumeAgent}
          >{resumeLabel}</Button
        >
      {/if}
    {/if}
  </div>
  {#if page.agent && agentMissing(page.agent)}<StatusText as="p" variant="warning">{agentMissing(page.agent)}</StatusText>{/if}
  <p class="build-muted">
    {#if page.agent?.id === 'api'}
      The backup to an agent: any provider with an OpenAI-compatible API, or a model server on this computer. The key
      comes from <code>HBM_API_KEY</code> (or the provider's own, such as <code>OPENAI_API_KEY</code>) in your
      environment or the data folder's <code>.env</code>; the app never saves it.
    {:else if page.agent && page.readingOptions}
      Asking {agentLabel(page.agent)} which models it offers…
    {:else if page.agent && page.optionsError}
      Couldn't ask {agentLabel(page.agent)} for its models ({page.optionsError}). It answers with its own default.
    {:else if page.agent && page.agentOptions && !page.agentOptions.length}
      {agentLabel(page.agent)} doesn't say which model it uses, so it answers with its own default.
    {:else if page.stage === 'done'}
      Your agent makes the change on your own sign-in and plan. It sees only the picked records and what you asked: it
      gets no files and may not run anything.
    {:else}
      {#if page.build}Picking an agent sets it answering the requests, a few at a time; Stop finishes the ones under way.
        A change of model or thinking applies from the next request.{:else}Once you press Start, your coding agent
        answers the requests on your own sign-in and plan, a few at a time, and the run carries on as each answer is
        checked.{/if}
      It sees only the request: it gets no files and may not run anything. Pick "None" to answer them yourself.
    {/if}
  </p>
{/snippet}

{#snippet waitingCalls(calls: WaitingRequest[])}
  <div class="build-waiting">
    {#each calls as w (w.call.id)}
      <div class="build-waiting-call">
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
        <Button
          size="small"
          variant="text"
          data-action="leave-out"
          disabled={!!page.busy}
          title={w.build
            ? "Go on without these sections. They're listed as left out."
            : 'Go on without their Foundry details. Send to Foundry can ask for them again.'}
          aria-label="Leave this out: {w.call.label}"
          onclick={() => page.leaveOut(w.call.id)}>Leave this out</Button
        >
      </div>
    {/each}
  </div>
{/snippet}

<!-- The header's primary button: what the step in hand needs next. -->
{#snippet stepAction()}
  {#if page.step >= 3 && page.sendReady}
    {#if foundryEnabled.on}
      <Link variant="primary" data-action="step-action" href="/files/foundry?file={encodeURIComponent(page.file)}"
        >Send to Foundry</Link
      >
    {/if}
  {:else if page.nameProblem}
    <Button
      variant="primary"
      data-action="step-action"
      disabled={!!page.busy || !!fileNameProblem(newName)}
      onclick={changeFileName}>Change the file name</Button
    >
  {:else if page.build && page.busy === 'agent'}
    <Button variant="primary" data-action="step-action" disabled={page.dropping} onclick={() => page.stopAgent()}
      >{stopLabel}</Button
    >
  {:else if page.build && page.canAnswer}
    <Button variant="primary" data-action="step-action" onclick={page.resumeAgent}>{resumeLabel}</Button>
  {:else if page.saveFailed}
    <Button variant="primary" data-action="step-action" onclick={page.finishSave}>Save the Foundry version</Button>
  {:else if page.build}
    <Button variant="primary" data-action="step-action" disabled={!!page.busy} onclick={() => page.check()}
      >Check replies</Button
    >
  {:else if page.step === 2}
    <Button variant="primary" data-action="step-action" disabled={!page.canStart} onclick={page.start}>Start</Button>
  {:else if page.step === 1}
    <Button
      variant="primary"
      data-action="step-action"
      disabled={!!page.busy || page.problems.length > 0}
      onclick={confirm}>Use these details</Button
    >
  {:else}
    <Button variant="primary" data-action="step-action" disabled={locked} onclick={() => picker?.click()}
      >Open a .md file</Button
    >
  {/if}
{/snippet}

<View width="wide">
  <ViewHeader class="build-header">
    <div class="build-header-text">
      <h1>Build New Source</h1>
      <p>
        Convert one of your files to Foundry format. This is an <strong>experimental</strong> tool to help creators batch convert their own content into Foundry as a <em>first draft</em>. This won't get everything right and will still require eyes on all output, but will fill in 95% of all the Foundry content for you automatically, in compendia you can set up in your new module.
      </p>
    </div>
    <div class="build-header-actions">
      {#if page.build}
        <Link variant="text" data-action="all-builds" href="/build">All builds</Link>
        <Button
          data-action="discard-build"
          disabled={page.atWork}
          title={page.atWork ? 'Stop the run, or wait for it to finish, first' : 'Take this build off the list. Its homebrew file stays.'}
          onclick={discardOpenBuild}>Discard build</Button
        >
      {/if}
      {@render stepAction()}
    </div>
  </ViewHeader>

  {#if page.banner}
    <Banner tone={page.banner.tone} text={page.banner.text} ondismiss={() => (page.banner = null)} />
  {/if}
  <!-- Always drawn, so a screen reader hears the text when it is filled in. -->
  <div class="build-progress" role="status">{page.busy ? BUSY_TEXT[page.busy] : ''}</div>
  {#if page.loadError}
    <EmptyState variant="error">Couldn't read this run: {page.loadError}</EmptyState>
  {/if}

  <!-- ── Your builds ───────────────────────────────────────────────────── -->
  {#if sharedRuns.length}
    <h2 class="build-heading" id="build-runs-title">Your builds</h2>
    <Panel flush class="build-runs" aria-labelledby="build-runs-title">
      {#each [...page.openRuns, ...page.doneRuns] as r (r.file)}
        {@const s = listingState(r, when)}
        <div class="build-run">
          <div class="build-run-text">
            <strong>{r.full ?? r.file}</strong>
            <span class="build-muted">{s.line} · {r.file}</span>
          </div>
          <Badge variant={s.tone}>{s.pill}</Badge>
          <Link size="small" variant="outlined" data-action="open-run" href="/build?file={encodeURIComponent(r.file)}"
            >{s.action}</Link
          >
          <Button
            size="small"
            variant="text"
            data-action="discard-build"
            disabled={!!page.busy}
            aria-label="Discard the build of {r.full ?? r.file}"
            onclick={() => page.discardBuild(r.file)}>Discard</Button
          >
        </div>
      {/each}
    </Panel>
    <h2 class="build-heading">Start a new build</h2>
  {/if}

  <div class="build-steps">
    <Steps steps={[...PAGE_STEPS]} current={page.step} canGoTo={(i) => i < page.step} onselect={goToStep} />
  </div>

  <!-- ── 1 Add your book ───────────────────────────────────────────────── -->
  <section
    id="build-step-1"
    class="build-step"
    class:build-step-current={page.step === 0}
    aria-labelledby="build-book-title"
  >
    <div class="build-step-head">
      {@render stepNumber(0)}
      <h2 id="build-book-title">Add your book</h2>
      {#if !bookOpen}
        <span class="build-muted build-step-summary">
          {#if fromFile}A homebrew file you had: <code>{page.file}</code>{:else}
          {bookName || (page.build ? 'Your text' : 'Pasted text')}{words ? ` · ${words.toLocaleString()} words` : ''}
          · {#if page.build}{page.build.pdf ? `PDF: ${page.build.pdf.name}` : 'This run has no PDF.'}{:else if page.pdf}PDF: {page.pdf.name} · {page.pdf.pages}
            {plural(page.pdf.pages, 'page')}{:else}No PDF{/if}
          {/if}
        </span>
        {#if !page.build}
          <Button size="small" variant="text" data-action="edit-book" disabled={!!page.busy} onclick={changeBook}
            >Change</Button
          >
        {/if}
      {/if}
    </div>
    {#if bookOpen}
      <div class="build-drop">
        <TextareaInput
          mono
          rows={6}
          placeholder="Paste the book's text or Markdown here, or open its .md file"
          aria-label="Text or markdown to build from"
          disabled={locked}
          bind:value={page.input}
          onblur={() => !page.source && page.guess()}
        />
        <div class="build-row">
          <Button variant="primary" data-action="open-markdown" disabled={locked} onclick={() => picker?.click()}
            >Open a .md file</Button
          >
          <span class="build-muted">Only have a PDF? Make the Markdown first with a PDF converter such as marker, then open it here.</span>
        </div>
        <input
          bind:this={picker}
          class="build-file-input"
          type="file"
          accept=".md,.markdown,.txt"
          tabindex="-1"
          aria-label="Open a markdown file"
          onchange={openMarkdown}
        />
      </div>
      <div class="build-row build-row-split">
        <div>
          <strong>The book's PDF</strong> <span class="build-muted">· optional, recommended</span>
          <p class="build-muted">With it, tables and stat blocks the text garbled are checked against the real pages.</p>
        </div>
        <div class="build-row">
          {#if page.pdf}
            <span data-field="pdf-name">{page.pdf.name} · {page.pdf.pages} {plural(page.pdf.pages, 'page')}</span>
            <Button data-action="remove-pdf" size="small" disabled={locked} onclick={() => page.removePdf()}>Remove PDF</Button>
          {:else}
            <Button data-action="pick-pdf" disabled={locked} onclick={() => pdfPicker?.click()}>Add the PDF…</Button>
          {/if}
        </div>
        <input
          bind:this={pdfPicker}
          class="build-file-input"
          type="file"
          accept=".pdf,application/pdf"
          tabindex="-1"
          aria-label="Choose the book's PDF"
          onchange={openPdf}
        />
      </div>
      {#if page.pdfError}<StatusText as="p" variant="error" role="alert">{page.pdfError}</StatusText>{/if}
      {#if page.startable.length}
        <div class="build-from-file">
          <div>
            <strong>Or start from a homebrew file</strong>
            <p class="build-muted">
              Your agent fills in what Foundry needs and checks every entry against its text. The file stays as it is
              until you ask for a change.
            </p>
          </div>
          <div class="build-from-file-pick">
            <SelectInput aria-label="Homebrew file to start from" data-action="choose-file" disabled={locked} bind:value={chosenFile}>
              <option value="">Pick a file…</option>
              {#each page.startable as f (f)}<option value={f}>{f}</option>{/each}
            </SelectInput>
            <Button data-action="use-file" disabled={locked || !chosenFile} onclick={useFile}>Use this file</Button>
          </div>
        </div>
      {/if}
    {/if}
  </section>

  <!-- ── 2 Name it ─────────────────────────────────────────────────────── -->
  <section
    id="build-step-2"
    class="build-step"
    class:build-step-current={page.step === 1}
    class:build-step-waiting={page.step < 1}
    aria-labelledby="build-name-title"
  >
    <div class="build-step-head">
      {@render stepNumber(1)}
      <h2 id="build-name-title">Name it</h2>
      {#if page.source && (page.detailsConfirmed || page.build)}
        <span class="build-muted build-step-summary">
          {page.source.full} · {page.source.author} · {page.source.rules} rules · <code>{page.file}</code>
        </span>
        {#if !page.build && !fromFile}
          <Button size="small" variant="text" data-action="edit-details" disabled={!!page.busy} onclick={() => page.editDetails()}
            >Change</Button
          >
        {/if}
      {/if}
    </div>
    {#if !page.source}
      <p class="build-muted">
        Title, author and rules edition. They're suggested from your text, and nothing starts until you confirm them.
      </p>
    {:else if !page.detailsConfirmed && !page.build}
      {@const source = page.source}
      <p>This is the name you, your players and Foundry will see. Check it before anything starts.</p>
      <div class="build-form">
        <label class="build-form-wide">
          Book title
          <TextInput
            value={source.full}
            aria-invalid={page.titleDoubt ? 'true' : undefined}
            oninput={(e) => page.setField('full', e.currentTarget.value)}
          />
          {#if page.titleDoubt}<StatusText variant="warning">{page.titleDoubt}</StatusText>{/if}
        </label>
        {#if page.pdfDetails}
          {@const d = page.pdfDetails}
          <p class="build-form-wide build-suggestion">
            <span
              >From the PDF's name: <strong>{d.full}</strong>{#if d.author}, by <strong>{d.author}</strong>{/if}</span
            >
            <Button size="small" data-action="use-pdf-details" onclick={() => page.usePdfDetails()}>Use this</Button>
          </p>
        {/if}
        <label>
          Author or publisher
          <TextInput value={source.author} oninput={(e) => page.setField('author', e.currentTarget.value)} />
        </label>
        <fieldset class="build-rules">
          <legend>Rules edition</legend>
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
        </fieldset>
      </div>
      <div class="build-saved-as">
        <span class="build-muted">It will be saved as</span>
        <code>{page.file}</code>
        <span class="build-muted">in your homebrew folder, and listed in Manage Homebrew Files.</span>
        <details bind:open={moreOpen}>
          <summary>File name, short id and abbreviation</summary>
          <div class="build-form">
            <label class="build-form-wide">
              File
              <TextInput value={page.file} oninput={(e) => page.setField('file', e.currentTarget.value)} />
            </label>
            <label>
              Short id
              <TextInput value={source.json} oninput={(e) => page.setField('json', e.currentTarget.value)} />
            </label>
            <label>
              Abbreviation
              <TextInput value={source.abbreviation} oninput={(e) => page.setField('abbreviation', e.currentTarget.value)} />
            </label>
          </div>
        </details>
      </div>
      {#each page.problems as p (p)}<StatusText as="p" variant="warning">{p}</StatusText>{/each}
      <div class="build-row">
        {#if page.freeId}
          <Button data-action="use-free-id" disabled={!!page.busy} onclick={() => page.setField('json', page.freeId)}
            >Use {page.freeId} as the short id</Button
          >
        {/if}
        <Button
          variant="primary"
          data-action="confirm-details"
          disabled={!!page.busy || page.problems.length > 0}
          onclick={confirm}>Use these details</Button
        >
        <Button variant="text" data-action="guess-source" disabled={!!page.busy || !page.input.trim()} onclick={() => page.guess()}
          >Guess again from the text</Button
        >
      </div>
    {:else if page.nameProblem}
      <StatusText as="p" variant="warning"
        >{page.nameProblem} The homebrew file can't be written under this name. Your answers are kept.</StatusText
      >
      <div class="build-form">
        <label class="build-form-wide">
          New file name
          <TextInput value={newName} disabled={!!page.busy} oninput={(e) => (typedName = e.currentTarget.value)} />
          {#if fileNameProblem(newName)}<StatusText variant="warning">{fileNameProblem(newName)}</StatusText>{/if}
        </label>
      </div>
      <div class="build-row">
        <Button
          variant="primary"
          data-action="change-file-name"
          disabled={!!page.busy || !!fileNameProblem(newName)}
          onclick={changeFileName}>Change the file name</Button
        >
      </div>
    {/if}
  </section>

  <!-- ── 3 Convert ─────────────────────────────────────────────────────── -->
  <section
    id="build-step-3"
    class="build-step"
    class:build-step-current={page.step === 2}
    class:build-step-waiting={page.step < 2}
    aria-labelledby="build-convert-title"
  >
    <div class="build-step-head">
      {@render stepNumber(2)}
      <h2 id="build-convert-title">Convert</h2>
      {#if page.busy === 'agent' && page.agent}
        <Badge variant="positive">{agentLabel(page.agent)} is answering</Badge>
      {:else if page.build && page.waiting.length && page.step === 2}
        <Badge variant="warning">{page.waiting.length} {plural(page.waiting.length, 'request')} waiting</Badge>
      {/if}
      {#if page.step > 2}
        <span class="build-muted build-step-summary">{page.requests.total} {plural(page.requests.total, 'request')} answered</span>
      {/if}
    </div>

    {#if !page.build}
      <p class="build-muted">What will happen, once you press Start:</p>
      <ol class="build-plan">
        {#if fromFile}
        <li>Your agent fills in what Foundry needs: actions, saves, damage, uses. Answers the file already has are kept.</li>
        <li>It reads every finished entry against its text, and does the wrong ones again.</li>
        <li>Fixes it finds for the homebrew file are offered on Send to Foundry. Nothing is written until you add them.</li>
        {:else}
        <li>The app reads stat blocks, spells, items and chapters by itself.</li>
        <li>Sections it couldn't read go to your AI agent as requests. You'll see each one.</li>
        <li>The homebrew file is written. From here it exists, even if you stop.</li>
        <li>Your agent fills in what Foundry needs: actions, saves, damage, uses.</li>
        {/if}
      </ol>
      {#if desktop}
        {@render agentPicker()}
      {:else}
        <p class="build-muted">
          You answer the requests with Claude Code or a chat. The desktop app can also start your own agent to answer
          them for you.
        </p>
      {/if}
      <div class="build-row">
        <Button variant="primary" data-action="start-build" disabled={!page.canStart} onclick={page.start}>Start</Button>
        {#if !page.detailsConfirmed}<span class="build-muted">Confirm the name first.</span>{:else}{#each page.problems as p (p)}<StatusText
              variant="warning">{p}</StatusText
            >{/each}{/if}
      </div>
      <details class="build-advanced" open={!!page.sizeProblem}>
        <summary>Advanced: request size</summary>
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
          <span class="build-muted">Bigger requests mean fewer of them, but more to check in each answer.</span>
        </div>
        {#if page.sizeProblem}<StatusText as="p" variant="warning">{page.sizeProblem}</StatusText>{/if}
      </details>
    {:else if page.step === 2}
      <div class="build-meter">
        <div class="build-meter-text">
          <strong>{page.strip.find((s) => s.state === 'active')?.label ?? 'Working'}</strong>
          <span class="build-muted"
            >{page.requests.done} of {page.requests.total} {plural(page.requests.total, 'request')} answered</span
          >
        </div>
        <progress max="100" value={percentDone} aria-label="Requests answered"></progress>
      </div>
      <StepList aria-label="Stages">
        {#each page.strip as s (s.key)}
          <!-- Running only while something works on the stage; one waiting on you stays a plain circle. -->
          {@const state = s.state === 'done' ? (s.warn ? 'warn' : 'done') : s.state === 'active' && page.busy ? 'running' : 'pending'}
          <li class:build-stage-active={s.state === 'active'} aria-current={s.state === 'active' ? 'step' : undefined}>
            <StepStatus {state} label={s.warn ? 'Done, some sections left out' : STEP_LABELS[state]} />
            {s.label}{#if s.progress}{' · '}{s.progress}{/if}{#if s.answeredBy}{' · '}{s.answeredBy}{/if}
          </li>
        {/each}
      </StepList>
      <p class="build-note">
        You can leave this page. The run carries on while the app is open, and it's listed under Your builds and on the
        Dashboard.
      </p>
      {#if desktop}{@render agentPicker()}{/if}

      <!-- The Make changes card is in step 4 once the run is done; until then the result stays with the run. -->
      {#if page.lastChange && page.stage !== 'done' && !landed}<LastChange change={page.lastChange} />{/if}

      {#if page.failed.length && !landed}
        <details class="build-by-hand" open>
          <summary>{page.failed.length} {plural(page.failed.length, 'section')} couldn't be converted so far; nothing else is held up</summary>
          <ul>
            {#each page.failed as f, i (i)}
              {@const heading = page.headings[f.section] ?? f.section}
              <li><strong>{heading}</strong>{f.name && f.name !== heading ? ` · ${f.name}` : ''}: {f.reason}</li>
            {/each}
          </ul>
        </details>
      {/if}

      {#if desktop && page.agent}
        <!-- With an agent, only what it couldn't finish is shown: the rest is its to answer. -->
        {#if page.needsYou.length}
          <div class="build-by-hand">
            <h3 class="build-subhead">
              {page.needsYou.length} {plural(page.needsYou.length, 'request')} {agentLabel(page.agent)} couldn't finish
            </h3>
            <p class="build-muted">
              Each says why. Answer it yourself here, press Resume to let the agent try again, or leave a section out to go
              on without it.
            </p>
            {@render waitingCalls(page.needsYou)}
          </div>
        {/if}
      {:else}
      <details class="build-by-hand" open>
        <summary>
          Answer by hand{page.waiting.length ? ` (${page.waiting.length} waiting)` : ''}
        </summary>
        <AnswerRoute {message} {answered} {desktop} {home} />
        <div class="build-row">
          <Button
            data-action="check-replies"
            disabled={!!page.busy}
            title="Check the answers that came back and carry the run on"
            onclick={() => page.check()}>Check replies{page.unchecked ? ` (${page.unchecked})` : ''}</Button
          >
          {#if page.files?.dir}<span class="build-muted">The requests and answers are in <code>{page.files.dir}</code>.</span>{/if}
        </div>
        {#if page.waiting.length}
          {@render waitingCalls(page.waiting)}
        {/if}
      </details>
      {/if}
    {/if}
  </section>


  <!-- ── 4 Review conversion ───────────────────────────────────────────── -->
  <section
    id="build-step-4"
    class="build-step"
    class:build-step-current={page.step === 3}
    class:build-step-waiting={page.step < 3}
    aria-labelledby="build-review-title"
  >
    <div class="build-step-head">
      {@render stepNumber(3)}
      <h2 id="build-review-title">Review conversion</h2>
      {#if !landed}<span class="build-muted build-step-summary"
          >{fromFile ? 'Opens when you press Start' : 'Opens when the homebrew file is written'}</span
        >{/if}
    </div>
    {#if !landed}
      <p class="build-muted">See what was kept and what was left out, and ask for changes before it goes to Foundry.</p>
    {:else}
      <!-- Every note is under its type in the Conversion summary; the loss that holds the run is said here too. -->
      {#if page.lossWaiting}
        <StatusText as="p" variant="warning" data-slot="loss-waiting">
          {lossLine}, so the run waits for you: see Book under <a href="#build-conversion-summary">Conversion summary</a>.
        </StatusText>
      {/if}

      {#if page.saveLeft && !page.busy}
        <StatusText as="p" variant="warning" data-slot="read-left">
          Your agent stopped before it had checked every Foundry entry against the book. Press Resume to go on, or pick
          "None" to finish without that check.
        </StatusText>
      {/if}

      {#if page.answeredSummary.length}
        <h3 class="build-subhead">Who answered</h3>
        <ul class="build-answered">
          {#each page.answeredSummary as a (a.label)}<li>{a.label}: {a.by}</li>{/each}
        </ul>
      {/if}

      <!-- A change sends the run back to Foundry, and more can be asked meanwhile.
           The agent picker is Convert's while that step is open, so the page has one. -->
      <ConversionSummary {page} picker={page.step === 2 ? undefined : agentPicker} />
    {/if}
  </section>

  <!-- ── 5 Send to Foundry ─────────────────────────────────────────────── -->
  <section
    id="build-step-5"
    class="build-step"
    class:build-step-current={page.step === 4}
    class:build-step-waiting={page.step < 4}
    aria-labelledby="build-send-step-title"
  >
    <div class="build-step-head">
      {@render stepNumber(4)}
      <h2 id="build-send-step-title">Send to Foundry</h2>
      {#if !landed}<span class="build-muted build-step-summary">Opens when the Foundry version is saved</span>{/if}
    </div>
    {#if !landed}
      <p class="build-muted">
        Send it to a Foundry world. Nothing reaches Foundry until you press the button.
      </p>
    {:else}
      <p class="build-headline">
        {page.source?.full ?? page.file}
        {#if page.sent}is in Foundry ({page.sent.world}).{:else if page.sendReady}is built. It isn't in Foundry yet.{:else}has
          its homebrew file. Foundry details are still being filled in.{/if}
      </p>

      <!-- ── Where it is now ── -->
      <h3 class="build-subhead">Where it is now</h3>
      <div class="build-where">
        <div class="build-where-row">
          <strong>Homebrew file</strong>
          <Badge variant="positive">Saved</Badge>
          <span class="build-where-detail"
            ><code>{page.file}</code> in your homebrew folder{#if page.fixesWaiting}<span data-slot="fixes-waiting"
                >. {page.fixesWaiting} {plural(page.fixesWaiting, 'entry has a fix', 'entries have fixes')} it could take: add them
                on Send to Foundry</span
              >{/if}</span
          >
          <Link size="small" variant="outlined" data-action="open-in-files" href="/files">Open in Manage Homebrew Files</Link>
        </div>
        <div class="build-where-row">
          <strong>Foundry</strong>
          {#if page.sent}
            <Badge variant="positive">Sent</Badge>
            <span class="build-where-detail">To {page.sent.world}, {when(page.sent.at)}. Send again after a change.</span>
          {:else if page.sendReady}
            <Badge>Not sent</Badge>
            <span class="build-where-detail"
              >{#if page.toLookAt}{page.toLookAt}
                {plural(page.toLookAt, 'entry needs', 'entries need')} a look before you send.{:else}Everything is ready to
                send.{/if}{#if page.snapshotDir}{' '}A copy is saved at <code>{page.snapshotDir}</code>.{/if}</span
            >
          {:else if page.saveFailed}
            <Badge variant="warning">Not saved</Badge>
            <span class="build-where-detail">The Foundry details are filled in, but saving the Foundry version didn't work.</span>
            <Button size="small" data-action="finish-save" onclick={page.finishSave}>Save the Foundry version</Button>
          {:else}
            <Badge>Not ready</Badge>
            <span class="build-where-detail">Send opens once the Foundry details are filled in.</span>
          {/if}
          {#if page.sendReady && foundryEnabled.on}
            <Link
              size="small"
              variant={page.sent ? 'outlined' : 'primary'}
              data-action="send-to-foundry"
              href={`/files/foundry?file=${encodeURIComponent(page.file)}`}>Send to Foundry</Link
            >
          {/if}
        </div>
      </div>
      {#if page.sendReady}
        <div class="build-slots">
          {#if !foundryEnabled.on}
            <p class="build-muted">Foundry is turned off in Settings, so there's nothing to send to.</p>
          {/if}
          <div class="build-save-again">
            <Button
              size="small"
              data-action="save-again"
              disabled={!!page.busy}
              title="Save the Foundry version again from the file as it is now"
              onclick={page.saveAgain}>Save the Foundry version again</Button
            >
            <span class="build-muted">After editing the file, so the saved copy has the edits too.</span>
          </div>
        </div>
      {/if}

      <p class="build-muted build-another">
        <Link size="small" variant="text" href="/build">Build another book</Link>
      </p>
    {/if}
  </section>
</View>

<style>
  /* ── Build - Header ────────────────────────────────────────────────────── */
  :global(.build-header) {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    justify-content: space-between;
    gap: var(--space-3);
  }

  .build-header-text {
    flex: 1 1 20rem;
  }

  .build-header-actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--hm-space-1-5);
  }

  /* ── Build - Layout ────────────────────────────────────────────────────── */
  .build-heading {
    margin-block: var(--space-2) var(--hm-space-2-5);
    margin-inline: 0;
    font-size: var(--text-lg);
  }

  .build-steps {
    --steps-space-after: var(--space-3);
  }

  .build-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
  }

  .build-row-split {
    justify-content: space-between;

    & p {
      margin: 0;
    }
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

  /* ── Build - From A File ───────────────────────────────────────────────── */
  .build-from-file {
    display: grid;
    gap: var(--space-2);

    & p {
      margin: 0;
    }
  }

  .build-from-file-pick {
    display: grid;
    grid-template-columns: minmax(0, 28rem) auto;
    justify-content: start;
    gap: var(--space-2);
  }

  /* ── Build - Run List ──────────────────────────────────────────────────── */
  .build-run {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2) var(--space-3);
    padding-block: var(--space-3);
    padding-inline: var(--space-5);

    &:not(:first-child) {
      border-block-start: 1px solid var(--border);
    }
  }

  .build-run-text {
    display: grid;
    flex: 1;
    min-inline-size: 16rem;
  }

  /* ── Build - Step Cards ────────────────────────────────────────────────── */
  .build-step {
    display: grid;
    gap: var(--space-3);
    margin-block-end: var(--space-3);
    padding-block: var(--space-4);
    padding-inline: var(--space-5);
    border-radius: var(--radius);
    background: var(--panel-bg);
    box-shadow: var(--panel-shadow);

    & :is(h2, h3, p, ol, ul) {
      margin: 0;
    }

    & ul {
      display: grid;
      gap: var(--space-1);
      padding-inline-start: var(--space-5);
      font-size: var(--text-sm);
    }
  }

  /* Steps not reached yet sit back: an outline, no fill. */
  .build-step-waiting {
    background: none;
    box-shadow: inset 0 0 0 1px var(--border-strong);
  }

  .build-step-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2) var(--space-3);

    & h2 {
      font-size: var(--text-lg);
    }
  }

  .build-step-summary {
    flex: 1;
    text-align: end;
  }

  .build-step-number {
    display: grid;
    flex: none;
    place-items: center;
    inline-size: 1.75rem;
    block-size: 1.75rem;
    border-radius: 50%;
    background: var(--bg-field);
    box-shadow: inset 0 0 0 1px var(--border-strong);
    color: var(--text-muted);
    font-size: var(--text-sm);
    font-weight: var(--font-weight-semibold);
  }

  .build-step-number-current {
    background: var(--gold);
    box-shadow: none;
    color: var(--button-primary-text);
  }

  .build-step-number-done {
    background: color-mix(in oklab, var(--ok) 16%, transparent);
    box-shadow: none;
    color: var(--ok);
  }

  /* ── Build - Book ──────────────────────────────────────────────────────── */
  .build-drop {
    display: grid;
    gap: var(--space-2);
  }

  /* ── Build - Name Form ─────────────────────────────────────────────────── */
  .build-form {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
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
    font-size: var(--text-sm);

    & legend {
      margin-block-end: var(--space-1);
      padding: 0;
      color: var(--text-muted);
    }

    & label {
      display: inline-flex;
      align-items: center;
      gap: var(--space-1);
    }
  }

  .build-suggestion {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
    font-size: var(--text-sm);
  }

  .build-saved-as {
    display: grid;
    gap: var(--space-1);
    padding-block: var(--space-2);
    padding-inline: var(--space-3);
    border-radius: var(--radius-sm);
    background: var(--bg-field);

    & summary {
      color: var(--gold);
      font-size: var(--text-sm);
      cursor: pointer;
    }

    & .build-form {
      margin-block-start: var(--space-2);
    }
  }

  /* ── Build - Convert ───────────────────────────────────────────────────── */
  .build-plan {
    display: grid;
    gap: var(--space-1);
    padding-inline-start: var(--space-5);
  }

  .build-meter {
    display: grid;
    gap: var(--space-1);

    & progress {
      inline-size: 100%;
      accent-color: var(--gold);
    }
  }

  .build-meter-text {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--space-2);
  }

  /* The stage in hand, in the shared StepList. */
  .build-stage-active {
    color: var(--text-main);
    font-weight: var(--font-weight-medium);
  }

  .build-note {
    padding-block: var(--space-2);
    padding-inline: var(--space-3);
    border-radius: var(--radius-sm);
    background: var(--bg-field);
    font-size: var(--text-sm);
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

  :is(.build-advanced, .build-by-hand) {
    display: grid;
    gap: var(--space-2);

    & > summary {
      color: var(--text-muted);
      font-size: var(--text-sm);
      cursor: pointer;
    }
  }

  .build-waiting {
    display: grid;
    gap: var(--space-1);
  }

  .build-waiting-call {
    display: grid;
    grid-template-columns: 1fr auto;
    align-items: start;
    gap: var(--space-2);
  }

  /* ── Build - Agent ─────────────────────────────────────────────────────── */
  .build-agent-pick {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    font-size: var(--text-sm);
    white-space: nowrap;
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

  /* ── Build - Review ────────────────────────────────────────────────────── */
  .build-headline {
    font-size: var(--text-lg);
    font-weight: var(--font-weight-semibold);
  }

  .build-subhead {
    color: var(--text-muted);
    font-size: var(--text-sm);
    font-weight: var(--font-weight-medium);
  }

  .build-answered {
    margin: 0;
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  .build-where {
    display: grid;
  }

  .build-where-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2) var(--space-3);
    padding-block: var(--space-2);
    border-block-start: 1px solid var(--border);

    & > strong {
      inline-size: 8rem;
    }
  }

  .build-where-detail {
    flex: 1;
    min-inline-size: 14rem;
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  .build-slots {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(16rem, 1fr));
    gap: var(--space-3);
  }

  .build-save-again {
    display: grid;
    align-content: start;
    justify-items: start;
    gap: var(--space-1);
  }

  .build-another {
    text-align: end;
  }
</style>
