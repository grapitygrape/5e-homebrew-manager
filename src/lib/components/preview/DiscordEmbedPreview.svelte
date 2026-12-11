<!--
  DiscordEmbedPreview — an embed drawn the way Discord lays one out: color
  bar, title, description, inline fields three to a row, footer. Shows how
  much of Discord's 6000-character budget it uses.
-->
<script lang="ts">
  import type { DiscordEmbed } from '#lib/engine/preview.ts';
  import { discordMarkdownToHtml } from '#lib/discord-markdown.ts';

  let { embed, length }: { embed: DiscordEmbed; length: number } = $props();

  const LIMIT = 6000;
  const color = $derived(
    embed.color != null
      ? `#${embed.color.toString(16).padStart(6, '0')}`
      : undefined,
  );
</script>

<div class="discord-embed-frame">
  <article class="discord-embed" style:--discord-embed-color={color}>
    <!-- A bare entry's embed can be untitled. -->
    {#if embed.title}
      <h4 class="discord-embed-title">
        {#if embed.url}<a href={embed.url} target="_blank" rel="noreferrer"
            >{embed.title}</a
          >{:else}{embed.title}{/if}
      </h4>
    {/if}
    {#if embed.description}
      <div class="discord-embed-text">
        {@html discordMarkdownToHtml(embed.description)}
      </div>
    {/if}
    {#if embed.fields.length}
      <dl class="discord-embed-fields">
        {#each embed.fields as field, i (i)}
          <div
            class="discord-embed-field"
            class:discord-embed-field-wide={!field.inline}
          >
            <dt>{field.name}</dt>
            <dd class="discord-embed-text">
              {@html discordMarkdownToHtml(field.value)}
            </dd>
          </div>
        {/each}
      </dl>
    {/if}
    {#if embed.footer?.text}
      <footer class="discord-embed-footer">{embed.footer.text}</footer>
    {/if}
  </article>
  <p
    class="discord-embed-budget"
    class:discord-embed-budget-over={length > LIMIT}
  >
    {length.toLocaleString()} / {LIMIT.toLocaleString()} characters
  </p>
</div>

<style>
  /* ── Discord Embed - Frame ──────────────────────────────────────────────── */
  /* Discord's own dark theme, so the preview reads as the real thing. */
  .discord-embed-frame {
    padding: var(--space-3);
    border-radius: var(--radius-sm);
    background: oklch(0.29 0.01 270);
    color: oklch(0.86 0.01 270);
    font-family: 'gg sans', 'Noto Sans', system-ui, sans-serif;
    font-size: 0.875rem;
    line-height: 1.375;
  }

  /* ── Discord Embed - Card ───────────────────────────────────────────────── */
  .discord-embed {
    display: grid;
    gap: var(--space-2);
    padding-block: var(--space-2) var(--space-3);
    padding-inline: var(--space-3) var(--space-4);
    border-inline-start: 0.25rem solid
      var(--discord-embed-color, oklch(0.4 0.01 270));
    border-radius: 0.25rem;
    background: oklch(0.25 0.01 270);
  }

  .discord-embed-title {
    margin: 0;
    color: oklch(0.96 0 0);
    font-size: 1rem;
    font-weight: 600;

    & a {
      color: oklch(0.7 0.13 250);
      text-decoration: none;
    }
  }

  .discord-embed-text {
    overflow-wrap: anywhere;

    /* :where() keeps these below the spacing rule that follows. */
    & :global(:where(p, ul, ol, blockquote)) {
      margin: 0;
    }

    & :global(* + *) {
      margin-block-start: 0.5rem;
    }

    & :global(:is(ul, ol)) {
      padding-inline-start: 1.25rem;
    }

    & :global(a) {
      color: oklch(0.7 0.13 250);
    }

    & :global(code) {
      padding-inline: 0.2em;
      border-radius: 0.2rem;
      background: oklch(0.2 0.01 270);
      font-size: 0.85em;
    }
  }

  /* ── Discord Embed - Fields ─────────────────────────────────────────────── */
  .discord-embed-fields {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(7rem, 1fr));
    gap: var(--space-2);
    margin: 0;

    & dt {
      color: oklch(0.96 0 0);
      font-weight: 600;
    }

    & dd {
      margin: 0;
    }
  }

  .discord-embed-field-wide {
    grid-column: 1 / -1;
  }

  /* ── Discord Embed - Footer ─────────────────────────────────────────────── */
  .discord-embed-footer {
    color: oklch(0.72 0.01 270);
    font-size: 0.75rem;
  }

  .discord-embed-budget {
    margin-block: var(--space-2) 0;
    color: oklch(0.72 0.01 270);
    font-size: 0.75rem;
    text-align: end;
  }

  .discord-embed-budget-over {
    color: var(--danger);
  }
</style>
