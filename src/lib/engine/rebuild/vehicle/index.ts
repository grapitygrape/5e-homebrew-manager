// Generated copy of 5etools-rebuild src/vehicle/index.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/vehicle — the vehicles renderer: resolved records (resolve.ts) →
 * VehicleView → output, for vehicles and vehicle upgrades. Built to match
 * upstream's vehicles page; scripts/vehicle-parity.ts checks it against
 * upstream's own renderer.
 */
export * from './resolve.ts';
export * from './view.ts';
export * from './doc.ts';
export { vehicleToHtml } from './html.ts';
export { vehicleToClipboard, vehicleToText } from './text.ts';
export { vehicleToMarkdown, type MarkdownOptions } from './markdown.ts';
export { vehicleCard, vehicleToDiscordEmbed } from './discord.ts';
export * from './coverage.ts';
