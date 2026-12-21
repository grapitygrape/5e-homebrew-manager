/**
 * Text for the Builder's paste fields, shared by the Homebrew wizard and the
 * Merge in JSON dialog so both read the same.
 */
export const CONVERT_FIELD = {
  label: 'Content to convert',
  intro:
    'Paste rules text, a statblock, a table or a PDF excerpt. The next step builds a prompt for an AI model: the guides, the rules for this file, and the reply format the last step reads. Run it with your agent or copy it. Nothing is converted here.',
  placeholder: 'Paste the text to convert.',
};

/** Fix issues' last step: the agent's reply, or one pasted in. */
export const REVIEW_FIELD = {
  label: 'Reply with the fixes',
  intro:
    "The agent's reply, or paste in a model's. Read its notes on what it changed and couldn't fix. Update your file merges its JSON into the editor, replacing the entries it fixed; nothing is saved until you save.",
  placeholder: '```json\n{ "spell": [ … ] }\n```',
};

export const MERGE_FIELD = {
  label: 'Converted JSON',
  intro:
    "Paste in JSON to merge into this file. Make sure it has a parent type (e.g. `{ \"spell\": [ … ] }`) at a minimum, or it can be a whole file and `meta` content will be merged in, creating additional sources as needed. Duplicate entries are replaced.",
  placeholder: '```json\n{ "spell": [ … ] }\n```',
};
