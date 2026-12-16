<!--
  Build New Source - turns pasted text or a markdown book into a new homebrew
  file and its Foundry version, through the same request queue as Prepare for
  Foundry. `?file=<name>` reopens a run and resumes it from what is on disk.
  Dev only for now (the nav entry and +page.ts).
  Logic: lib/state/build-page.svelte.ts → lib/build-run.ts, engine/build.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import { page as route } from '$app/state';
  import { homeDir } from '@tauri-apps/api/path';
  import { INTAKE_CHANGED } from '#lib/intake-agent.ts';
  import { BuildPage } from '#lib/state/build-page.svelte.ts';
  import { runtime } from '#lib/state/runtime.svelte.ts';
  import BuildView from './BuildView.svelte';

  const file = route.url.searchParams.get('file') ?? '';
  const page = new BuildPage();
  // The desktop app installs the skill under the user's home folder.
  let home = $state<string>();

  onMount(() => {
    if (file) void page.open(file);
    else void page.load();
    if (runtime.tauri) void homeDir().then((h) => (home = h)).catch(() => undefined);
    // A coding agent ran a step on this run (lib/intake-agent.ts): read its files again.
    const changed = (e: Event) => {
      const at = (e as CustomEvent<{ file: string }>).detail?.file;
      if (at && !page.busy && (at === page.file || (!page.file && !file))) {
        if (!page.file) page.file = at;
        void page.refresh();
      }
    };
    window.addEventListener(INTAKE_CHANGED, changed);
    return () => window.removeEventListener(INTAKE_CHANGED, changed);
  });
</script>

<BuildView {page} {home} />
