// Generated copy of 5etools-rebuild src/reward/index.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/reward — the rewards renderer: resolved records (resolve.ts) →
 * RewardView → output. Built to match upstream's rewards page;
 * scripts/reward-parity.ts checks it against upstream's own renderer.
 */
export * from './resolve.ts';
export * from './view.ts';
export * from './doc.ts';
export { rewardBodyHtml, rewardToHtml } from './html.ts';
export { rewardToClipboard, rewardToText } from './text.ts';
export { rewardToMarkdown, type MarkdownOptions } from './markdown.ts';
export { rewardToDiscordEmbed } from './discord.ts';
export * from './coverage.ts';
