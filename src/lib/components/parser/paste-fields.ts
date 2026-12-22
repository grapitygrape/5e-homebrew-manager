/**
 * Text for the Builder's paste fields: the Homebrew wizard's and Fix
 * issues'.
 */
export const CONVERT_FIELD = {
  label: 'Content to convert or merge',
  intro:
    "Paste text for your homebrew content that you want to add to this file, then optionally prompt your agent to convert it into valid JSON. Paste homebrew JSON you've already built to merge it straight into this file.",
  placeholder: 'Content to convert or merge...',
};

/** Fix issues' last step: the agent's reply, or one pasted in. */
export const REVIEW_FIELD = {
  label: 'Fixed JSON',
  intro:
    "The JSON from the reply, or paste in a model's whole reply. Update your file merges it into the editor, replacing the entries it fixed; nothing is saved until you save.",
  placeholder: '```json\n{ "spell": [ … ] }\n```',
};

export const MERGE_FIELD = {
  label: 'Converted JSON',
  intro:
    "Paste in JSON to merge into this file. Make sure it has a parent type (e.g. `{ \"spell\": [ … ] }`) at a minimum, or it can be a whole file and `meta` content will be merged in, creating additional sources as needed. Duplicate entries are replaced.",
  placeholder: '```json\n{ "spell": [ … ] }\n```',
};
