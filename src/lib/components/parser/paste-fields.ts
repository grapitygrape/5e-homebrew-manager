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
    "Paste the model's reply. Its JSON is merged into the editor: an entry with the same name and source replaces the one there, the rest are added. A whole file's _meta merges too: a new source is added beside this one, and so are dependencies and other _meta values this file lacks. Ctrl+Z undoes it. Nothing is saved to disk.",
  placeholder: '```json\n{ "spell": [ … ] }\n```',
};
