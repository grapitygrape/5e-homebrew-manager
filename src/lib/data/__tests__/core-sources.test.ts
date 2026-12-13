/** Tests for core source abbreviations and colours read from the site. */
import { describe, it, expect } from 'vitest';
import { parseCoreSources } from '../core-sources.ts';

// Shapes copied from the site's js/parser.js and css/main.css.
const PARSER_JS = `
Parser.SRC_TRB = "TRB";
Parser.SRC_XTRB = "XTRB";
Parser.SRC_TSG = "TSG";
Parser.SRC_TST_ABC = "TST-ABC";
Parser.SRC_PS_PREFIX = "PS";
Parser.SRC_PSA = \`\${Parser.SRC_PS_PREFIX}A\`;
Parser.SOURCE_JSON_TO_FULL[Parser.SRC_TRB] = "Test Rules Book (2014)";
Parser.SOURCE_JSON_TO_ABV = {};
Parser.SOURCE_JSON_TO_ABV[Parser.SRC_TRB] = "TRB'14";
Parser.SOURCE_JSON_TO_ABV[Parser.SRC_XTRB] = "TRB'24";
Parser.SOURCE_JSON_TO_ABV[Parser.SRC_PSA] = "PSA";
`;

const MAIN_CSS =
  '.ve-source__TSG,.ve-source__TPA,.ve-source__TRB{color:#4a6898 !important;border-color:#4a6898 !important}' +
  '.ve-night-mode .ve-source__TRB{color:#337ab7 !important}' +
  '.ve-source__XTRB{color:#ed7c00 !important}' +
  '.ve-night-mode .ve-source__XTRB{color:#d98d2a !important}' +
  '.ve-source__TST-ABC{color:#123456 !important}' +
  '.unrelated{color:#ffffff}';

describe('parseCoreSources', () => {
  const ix = parseCoreSources(PARSER_JS, MAIN_CSS);

  it('maps a json id to its display abbreviation and night colour', () => {
    expect(ix.get('xtrb')).toEqual({
      json: 'XTRB',
      abbreviation: "TRB'24",
      color: '#d98d2a',
    });
    expect(ix.get('trb')).toEqual({
      json: 'TRB',
      abbreviation: "TRB'14",
      color: '#337ab7',
    });
  });
  it('takes the colour from a grouped selector', () => {
    expect(ix.get('tsg')?.color).toBe('#4a6898');
  });
  it('keeps the json id when there is no abbreviation entry', () => {
    expect(ix.get('tsg')?.abbreviation).toBe('TSG');
  });
  it('reads constants with trailing comments and template prefixes', () => {
    expect(ix.get('tst-abc')).toEqual({
      json: 'TST-ABC',
      abbreviation: 'TST-ABC',
      color: '#123456',
    });
    expect(ix.get('psa')?.abbreviation).toBe('PSA');
  });
  it('leaves the colour empty for a source with no rule', () => {
    expect(ix.get('psa')?.color).toBe('');
  });
  it('is empty when the files are missing', () => {
    expect(parseCoreSources('', '').size).toBe(0);
  });
});
