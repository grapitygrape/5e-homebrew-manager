/**
 * engine/tag-registry.ts — the 5etools `{@tag ...}` enrichers that reference
 * content by name, and which pipe slot holds the source and the display text.
 *
 * The JSON renderer owns the list. The link audit and the editor's tag
 * completion read it through here, so they always agree with what the
 * renderer displays. A new tag goes in the renderer's source, then re-sync.
 */
export * from './json-renderer/core/tag-registry.ts';
