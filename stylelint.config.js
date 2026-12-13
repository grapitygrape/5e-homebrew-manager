/** @type {import('stylelint').Config} */
export default {
  customSyntax: 'postcss-html',
  // Generated copies of mimic-ui and the JSON renderer, linted at their source.
  ignoreFiles: ['src/lib/ui/mimic/**', 'src/lib/engine/json-renderer/**'],
  rules: {
    'declaration-block-single-line-max-declarations': 1,
  },
};
