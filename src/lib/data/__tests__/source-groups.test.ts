/** Tests for the site blocklist's one-click source groups, read from parser.js. */
import { describe, it, expect } from 'vitest';
import {
  parseSourceGroupRules,
  sourceGroupsFor,
  type GroupableSource,
} from '../source-groups.ts';

// Shapes copied from the site's js/parser.js.
const PARSER_JS = `
Parser.SRC_PHB = "PHB";
Parser.SRC_XPHB = "XPHB";
Parser.SRC_XDMG = "XDMG";
Parser.SRC_CMA = "CMA";
Parser.SRC_TSE = "TSE";
Parser.SRC_CMB_TG = "CMB-TG";
Parser.SRC_CMC = "CMC";
Parser.SRC_NSA = "NSA";
Parser.SRC_PS_PREFIX = "PS";
Parser.SRC_UA_PREFIX = "UA";
Parser.SRC_UA_ONE_PREFIX = "XUA";
Parser.SRC_MCVX_PREFIX = "MCV";
Parser.SOURCE_JSON_TO_DATE = {};
Parser.SOURCE_JSON_TO_DATE[Parser.SRC_PHB] = "2014-08-19";
Parser.SOURCE_JSON_TO_DATE[Parser.SRC_TSE] = "2019-11-19";
Parser.SOURCE_JSON_TO_DATE[Parser.SRC_XPHB] = "2024-09-17";
Parser.SOURCE_JSON_TO_DATE[Parser.SRC_XDMG] = "2024-11-12";
Parser.SOURCE_JSON_TO_DATE[Parser.SRC_CMC] = "2025-01-01";
Parser.SOURCES_NON_STANDARD_WOTC = new Set([
	Parser.SRC_NSA,
]);
// The comedy set
Parser.SOURCES_COMEDY = new Set([
	Parser.SRC_CMA,
	Parser.SRC_CMB_TG,
	Parser.SRC_CMC,
]);
Parser.SOURCES_NON_FR = new Set([
	Parser.SRC_TSE,
	Parser.SRC_CMC,
]);
`;

const rules = parseSourceGroupRules(PARSER_JS);

const src = (
  source: string,
  extra: Partial<GroupableSource> = {},
): GroupableSource => ({
  source,
  isHomebrew: false,
  isPartnered: false,
  isDependency: false,
  ...extra,
});

describe('parseSourceGroupRules', () => {
  it('reads the sets as lowercased json ids', () => {
    expect([...(rules?.comedy ?? [])]).toEqual(['cma', 'cmb-tg', 'cmc']);
    expect([...(rules?.nonFr ?? [])]).toEqual(['tse', 'cmc']);
    expect(rules?.modernFrom).toBe('2024-09-17');
  });
  it('is null when parser.js is missing or lacks a set', () => {
    expect(parseSourceGroupRules('')).toBeNull();
    expect(
      parseSourceGroupRules(PARSER_JS.replace('SOURCES_COMEDY', 'X')),
    ).toBeNull();
  });
});

describe('sourceGroupsFor', () => {
  it('puts official books in their sets and splits by the XPHB date', () => {
    expect(sourceGroupsFor(src('PHB'), rules)).toEqual(['classic']);
    expect(sourceGroupsFor(src('XDMG'), rules)).toEqual(['modern']);
    expect(sourceGroupsFor(src('TSE'), rules)).toEqual(['nonFr', 'classic']);
    expect(sourceGroupsFor(src('CMC'), rules)).toEqual([
      'comedy',
      'nonFr',
      'modern',
    ]);
  });
  it('treats UA, PS and MCV prefixes and the WotC set as non-standard', () => {
    for (const id of ['UA2024Foo', 'XUAFoo', 'PSQ', 'MCV9TS', 'NSA'])
      expect(sourceGroupsFor(src(id), rules)).toContain('nonstandard');
  });
  it('counts an undated official source as 2014 rules, as the site does', () => {
    expect(sourceGroupsFor(src('CMA'), rules)).toContain('classic');
  });
  it('judges a brew by UA prefix and declared edition only', () => {
    expect(sourceGroupsFor(src('PSBrew', { isHomebrew: true }), rules)).toEqual(
      ['modern'],
    );
    expect(sourceGroupsFor(src('UABrew', { isHomebrew: true }), rules)).toEqual(
      ['nonstandard', 'modern'],
    );
    expect(
      sourceGroupsFor(
        src('OldBrew', { isHomebrew: true, edition: 'classic' }),
        rules,
      ),
    ).toEqual(['classic']);
  });
  it('marks partnered brews unless a local brew depends on them', () => {
    const partnered = { isHomebrew: true, isPartnered: true };
    expect(sourceGroupsFor(src('P', partnered), rules)).toContain('partnered');
    expect(
      sourceGroupsFor(src('P', { ...partnered, isDependency: true }), rules),
    ).not.toContain('partnered');
  });
  it('still knows partnered without rules', () => {
    expect(
      sourceGroupsFor(src('P', { isHomebrew: true, isPartnered: true }), null),
    ).toEqual(['partnered']);
    expect(sourceGroupsFor(src('PHB'), null)).toEqual([]);
  });
});
