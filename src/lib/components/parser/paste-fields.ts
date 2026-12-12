/**
 * Text for the Builder's paste fields, shared by the Homebrew wizard and the
 * Merge in JSON dialog so both read the same.
 */
export const CONVERT_FIELD = {
  label: 'Content to convert',
  intro:
    'Paste rules text, a statblock, a table or a PDF excerpt. The next step copies a prompt for an AI model: where the guides and data are, the rules for this file, and the reply format the last step reads. Nothing is converted here.',
  placeholder: 'Paste the text to convert.',
};

export const MERGE_FIELD = {
  label: 'Converted JSON',
  intro:
    "Paste in JSON to merge into this file. Make sure it has a parent type (e.g. `{ \"spell\": [ … ] }`) at a minimum, or it can be a whole file and `meta` content will be merged in, creating additional sources as needed. Duplicate entries are replaced.",
  placeholder: '```json\n{ "spell": [ … ] }\n```',
};
