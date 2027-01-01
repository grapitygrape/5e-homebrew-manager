<!--
  Build New Source - turns pasted text or a markdown book into a new homebrew
  file and its Foundry version, or starts from a homebrew file there already,
  through the same request queue as Send to Foundry. `?file=<name>` reopens a run and resumes it from what is on disk;
  a started or adopted run puts its file there, and the empty page lists runs.
  Dev only for now (the nav entry and +page.ts).
  Logic: lib/state/build-page.svelte.ts → lib/build-run.ts, engine/build.
-->
<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { goto } from '$app/navigation';
  import { page as route } from '$app/state';
  import { homeDir } from '@tauri-apps/api/path';
  import { INTAKE_CHANGED } from '#lib/intake-agent.ts';
  import { buildPageFor, newBuildPage } from '#lib/state/build-page.svelte.ts';
  import { runtime } from '#lib/state/runtime.svelte.ts';
  import BuildView from './BuildView.svelte';

  const wanted = $derived(route.url.searchParams.get('file') ?? '');
  let page = $state.raw(newBuildPage());
  // The desktop app installs the skill under the user's home folder.
  let home = $state<string>();

  // The address picks the run: the first time on this page, then whenever it
  // names a run this page isn't showing (a link from the list, back, the nav).
  let first = true;
  $effect(() => {
    const file = wanted;
    untrack(() => {
      if (!first && page.shows(file)) return;
      if (file) page = buildPageFor(file);
      else {
        if (!first) page = newBuildPage();
        void page.load();
      }
      first = false;
    });
  });

  // A run started here or adopted from an agent goes in the address, so the
  // desktop app (no address bar) and a reload find it again.
  $effect(() => {
    const at = page.address;
    if (at && at !== untrack(() => wanted))
      void goto(`/build?file=${encodeURIComponent(at)}`, { replace: true, reset: false });
  });

  onMount(() => {
    if (runtime.tauri) void homeDir().then((h) => (home = h)).catch(() => undefined);
    // A coding agent ran a step on this run (lib/intake-agent.ts): read its files again.
    const changed = (e: Event) => {
      const { file: at, op } = (e as CustomEvent<{ file?: string; op?: string }>).detail ?? {};
      if (at) void page.agentChanged(at, op ?? '');
    };
    window.addEventListener(INTAKE_CHANGED, changed);
    return () => window.removeEventListener(INTAKE_CHANGED, changed);
  });
</script>

<BuildView {page} {home} />
