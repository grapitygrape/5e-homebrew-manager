/** @type {import('stylelint').Config} */
export default {
  customSyntax: 'postcss-html',
  // Generated copies from mimic-ui and 5etools-rebuild, linted there.
  ignoreFiles: ['src/lib/ui/mimic/**', 'src/lib/engine/rebuild/**'],
  rules: {
    'declaration-block-single-line-max-declarations': 1,
  },
};
