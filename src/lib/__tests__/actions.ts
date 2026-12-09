/**
 * Find buttons, links and menu items in server-rendered HTML by their
 * `data-action` hook, so tests pin which actions show without pinning how
 * they're worded. Labels change often; an action's name doesn't.
 */

/** Every opening tag marked `data-action="name"`. */
export function actionTags(html: string, name: string): string[] {
  const re = new RegExp(`<[a-z][\\w-]*\\b[^>]*\\sdata-action="${name}"[^>]*>`, 'g');
  return html.match(re) ?? [];
}

/** The first opening tag marked `data-action="name"`, or '' when it isn't drawn. */
export const actionTag = (html: string, name: string): string =>
  actionTags(html, name)[0] ?? '';

export const hasAction = (html: string, name: string): boolean =>
  actionTags(html, name).length > 0;

/** True when the tag carries the `disabled` attribute (not just the word). */
export const isDisabled = (tag: string): boolean =>
  /\sdisabled(?:=|\s|>|\/)/.test(tag);
