/** Tests for engine/intake — families, the gate, prompts, reply checks, the
 * overlay and a dry run through the synced exporter, on made-up records. */
import { describe, it, expect } from 'vitest';
import { RULES } from '../intake/templates.ts';
import {
  applyIntakeOverlay,
  brewFamilies,
  checkCall,
  checkReply,
  emptyIntakeState,
  emptyOverlay,
  gateAll,
  gateFamily,
  onlyRecords,
  hasMechanics,
  intakeOverlayText,
  loose,
  markerSideData,
  markReplied,
  markSent,
  noteKind,
  overlayRecord,
  parseIntakeOverlay,
  parseReplyText,
  planIntake,
  prepareIntake,
  promptForCall,
  quoteIn,
  readExport,
  untag,
  withAccepted,
  type ExportLike,
  type ReplyInput,
} from '../intake/index.ts';
import { intakeReference } from '../json-renderer/foundry/intake/index.ts';
import {
  brewRules,
  brewSource,
  exportForFoundry,
} from '../json-renderer/foundry/index.ts';

const refs = intakeReference();

const brew = {
  _meta: { sources: [{ json: 'TestBrew', abbreviation: 'TB', full: 'Test Brew' }] },
  class: [
    {
      name: 'Tinker',
      source: 'TestBrew',
      hd: { number: 1, faces: 8 },
      proficiency: ['int', 'con'],
      classFeatures: ['Spark Jolt|Tinker|TestBrew|1', 'Gear Lore|Tinker|TestBrew|1'],
    },
  ],
  classFeature: [
    {
      name: 'Spark Jolt',
      source: 'TestBrew',
      className: 'Tinker',
      classSource: 'TestBrew',
      level: 1,
      entries: [
        'As a Bonus Action, you touch a creature and deal {@damage 1d6} lightning damage to it. You can use this feature twice, and regain all uses when you finish a Long Rest.',
      ],
    },
    {
      name: 'Gear Lore',
      source: 'TestBrew',
      className: 'Tinker',
      classSource: 'TestBrew',
      level: 1,
      entries: ['You know a great deal about clockwork.'],
    },
  ],
  spell: [
    {
      name: 'Ember Lash',
      source: 'TestBrew',
      level: 1,
      school: 'V',
      time: [{ number: 1, unit: 'action' }],
      range: { type: 'point', distance: { type: 'feet', amount: 30 } },
      components: { v: true, s: true },
      duration: [{ type: 'instant' }],
      entries: [
        'A whip of fire lashes one creature you can see within range. The target must make a Dexterity saving throw. It takes {@damage 2d6} fire damage on a failed save, or half as much on a successful one.',
      ],
    },
  ],
  monster: [
    {
      name: 'Clockwork Hound',
      source: 'TestBrew',
      size: ['M'],
      type: 'construct',
      ac: [13],
      hp: { average: 22, formula: '4d8 + 4' },
      speed: { walk: 40 },
      str: 14,
      dex: 14,
      con: 12,
      int: 3,
      wis: 10,
      cha: 1,
      passive: 10,
      cr: '1',
      trait: [
        {
          name: 'Overheat',
          entries: [
            'When the hound drops to 0 hit points, each creature within 5 feet of it must make a {@dc 11} Dexterity saving throw, taking 7 ({@damage 2d6}) fire damage on a failed save.',
          ],
        },
      ],
    },
  ],
  background: [
    {
      name: 'Tinkerer',
      source: 'TestBrew',
      entries: [
        { type: 'entries', name: 'Feature: Workshop', entries: ['You can find a workbench in any town.'] },
      ],
    },
  ],
};

const exporter = (b: Record<string, unknown>) =>
  exportForFoundry(b, { source: brewSource(b), rules: brewRules(b), packs: {} }, { folders: false }) as unknown as ExportLike;

describe('families', () => {
  const families = brewFamilies(brew);
  it('groups a class with its features, and keys records as side data matches them', () => {
    const cls = families.find((f) => f.id === 'class:tinker|testbrew')!;
    expect(cls.records.map((r) => r.key.name)).toEqual(['Tinker', 'Spark Jolt', 'Gear Lore']);
    expect(cls.records[0].parent).toBe(true);
    expect(cls.records[1].id).toBe('classfeature|spark jolt|testbrew|tinker|testbrew|1');
    expect(cls.records[1].sideKey).toBe('foundryClassFeature');
  });
  it("makes a creature's traits its records and a background's feature a record", () => {
    const hound = families.find((f) => f.kind === 'creature')!;
    expect(hound.records[1].key).toMatchObject({ prop: 'trait', name: 'Overheat', monsterName: 'Clockwork Hound' });
    const bg = families.find((f) => f.kind === 'background')!;
    expect(bg.records.map((r) => r.key.prop)).toEqual(['background', 'backgroundFeature']);
    expect(bg.records[1].key.name).toBe('Workshop');
  });
  it('writes one flag-only marker per record', () => {
    const m = markerSideData(families);
    expect(m.foundryClassFeature).toHaveLength(2);
    expect(m.foundryClassFeature[0]).toMatchObject({ className: 'Tinker', level: 1, _merge: { flags: true } });
  });
  it('keeps the gate to named records, gap or not, with a background beside its feature', () => {
    const ctx = prepareIntake(brew, { exporter, refs });
    const all = gateAll(ctx, { all: new Set(ctx.families.map((f) => f.id)) });
    const bg = ctx.families.find((f) => f.kind === 'background')!;
    const feature = bg.records[1];
    const ids = new Set(['classfeature|gear lore|testbrew|tinker|testbrew|1', feature.id, 'feat|no such feat|testbrew']);
    const { gated, missing } = onlyRecords(all, ids);
    const picked = [...gated.values()].flat().map((g) => g.record.id);
    expect(picked).toContain('classfeature|gear lore|testbrew|tinker|testbrew|1');
    expect(picked).toContain(feature.id);
    expect(picked).not.toContain('classfeature|spark jolt|testbrew|tinker|testbrew|1');
    expect(gated.get(bg.id)!.map((g) => g.record.key.prop)).toEqual(['background', 'backgroundFeature']);
    expect(missing).toEqual(['feat|no such feat|testbrew']);
  });
});

describe('the export, read by record', () => {
  const ctx = prepareIntake(brew, { exporter, refs });
  it("finds each record's document, and a creature's trait on its actor", () => {
    expect(ctx.reading.byRecord.get('spell|ember lash|testbrew')?.data.type).toBe('spell');
    const trait = ctx.reading.byRecord.get('trait|overheat|testbrew|clockwork hound|testbrew');
    expect(trait?.actor?.type).toBe('npc');
  });
  it('reads structured gaps or, without them, sorts notes', () => {
    expect(noteKind("fireball isn't in the world's compendia")).toBe('world');
    expect(noteKind('its damage on a hit isn\'t read')).toBe('model');
    expect(hasMechanics({ entries: ['You know a great deal.'] })).toBe(false);
    expect(hasMechanics({ entries: ['As a Bonus Action, you do it.'] })).toBe(true);
  });
  it('gates a feature with no activity whose text has a bonus action, not one with none', () => {
    const fam = ctx.family.get('class:tinker|testbrew')!;
    const g = gateFamily(fam, ctx.reading.byRecord);
    const ids = g.map((x) => x.record.key.name);
    expect(ids).not.toContain('Gear Lore');
    expect(ids).not.toContain('Tinker');
  });
  it('plans calls and builds prompts with the reference data and the records', () => {
    const gated = gateAll(ctx, { all: new Set(['spell:spell|ember lash|testbrew']) });
    const calls = planIntake(ctx, emptyIntakeState(), gated);
    const spell = calls.find((c) => c.kind === 'spell')!;
    expect(spell.records[0].id).toBe('spell|ember lash|testbrew');
    const prompt = promptForCall(ctx, spell).text;
    expect(prompt).toContain('RULES');
    expect(prompt).toContain(`dnd5e system (${refs.dnd5e}`);
    expect(prompt).toContain('"name":"Ember Lash"');
    expect(prompt).toContain("converter's reading");
  });
  it('asks once about a trait the brew repeats word for word', () => {
    const hound = (brew.monster as { trait: unknown[] }[])[0];
    const twice = { ...brew, monster: [{ ...hound, trait: [hound.trait[0], hound.trait[0]] }] };
    const c2 = prepareIntake(twice, { exporter, refs });
    const gated = gateAll(c2, { all: new Set(['creature:clockwork hound|testbrew']) });
    const call = planIntake(c2, emptyIntakeState(), gated).find((c) => c.kind === 'creature')!;
    const ids = call.records.map((r) => r.id);
    expect(ids.filter((id) => id === 'trait|overheat|testbrew|clockwork hound|testbrew')).toHaveLength(1);
    expect(new Set(ids).size).toBe(ids.length);
  });
  it('asks once about a trait two creatures share, and gives the other a copy with its own activity ids', () => {
    const hound = (brew.monster as Record<string, unknown>[])[0];
    const two = { ...brew, monster: [hound, { ...hound, name: 'Brass Hound' }] };
    const c2 = prepareIntake(two, { exporter, refs });
    const gated = gateAll(c2, { all: new Set(['creature:clockwork hound|testbrew', 'creature:brass hound|testbrew']) });
    const calls = planIntake(c2, emptyIntakeState(), gated).filter((c) => c.kind === 'creature');
    const lead = 'trait|overheat|testbrew|clockwork hound|testbrew';
    const twin = 'trait|overheat|testbrew|brass hound|testbrew';
    expect(calls.map((c) => c.records.map((r) => r.id))).toEqual([[lead]]);
    const acts = (id: string) => Object.keys((c2.reading.byRecord.get(id)!.data.system as { activities: object }).activities);
    const [leadAct] = acts(lead);
    const [twinAct] = acts(twin);
    expect(twinAct).toBeTruthy();
    expect(twinAct).not.toBe(leadAct);

    const key = { prop: 'trait', name: 'Overheat', source: 'TestBrew', monsterName: 'Clockwork Hound', monsterSource: 'TestBrew' };
    const res = checkCall(c2, calls[0], `\`\`\`json\n${JSON.stringify({
      records: [{
        key,
        verdict: 'change',
        why: 'The blast sets creatures alight.',
        activities: [{ quote: 'each creature within 5 feet of it must make', foundryId: leadAct, effects: [{ foundryId: 'scorched' }] }],
        effects: [{ quote: 'taking 7', foundryId: 'scorched', name: 'Scorched', statuses: ['burning'] }],
      }],
    })}\n\`\`\``);
    expect(res.records.map((r) => [r.id, r.verdict, r.errors])).toEqual([[lead, 'change', []], [twin, 'change', []]]);
    const copy = res.records[1].side!.entry;
    expect(copy).toMatchObject({ monsterName: 'Brass Hound' });
    expect((copy.activities as { foundryId?: string }[]).map((a) => a.foundryId)).toEqual([twinAct]);
  });
});

describe('reply checks', () => {
  const ctx = prepareIntake(brew, { exporter, refs });
  const gated = gateAll(ctx, { all: new Set(['spell:spell|ember lash|testbrew']) });
  const call = planIntake(ctx, emptyIntakeState(), gated).find((c) => c.kind === 'spell')!;
  const doc = ctx.reading.byRecord.get('spell|ember lash|testbrew')!;
  const actId = Object.keys(doc.data.system as Record<string, unknown> & { activities: object }).length
    ? Object.keys((doc.data.system as { activities: Record<string, unknown> }).activities)[0]
    : '';
  const key = { prop: 'spell', name: 'Ember Lash', source: 'TestBrew' };
  const reply = (rec: Record<string, unknown>) => `\`\`\`json\n${JSON.stringify({ records: [{ key, ...rec }] })}\n\`\`\``;

  it('parses a fenced reply, and one with prose around it', () => {
    expect(parseReplyText(reply({ verdict: 'keep' })).reply).toBeDefined();
    expect(parseReplyText('Here: {"records": [],}').reply).toBeDefined();
    expect(parseReplyText('no json').error).toBeDefined();
  });

  it('accepts a change grounded in the text, and the dry run applies it', () => {
    const res = checkCall(ctx, call, reply({
      verdict: 'change',
      why: 'The lash leaves the target burning.',
      activities: [{ quote: 'A whip of fire lashes one creature you can see within range.', foundryId: actId, effects: [{ foundryId: 'lashed' }] }],
      effects: [{ quote: 'A whip of fire lashes one creature', foundryId: 'lashed', name: 'Lashed', statuses: ['burning'], duration: { value: 1, units: 'rounds' } }],
    }));
    const r = res.records[0];
    expect(r.errors).toEqual([]);
    expect(r.verdict).toBe('change');
    expect(r.side?.array).toBe('foundrySpell');
    expect(r.side?.entry._merge).toEqual({ activities: true, effects: true });
    expect(res.dry.get(r.id)?.after.join('\n')).toContain('effect "Lashed"');
  });

  it('rejects invented dice, half without the word, unknown enums and keys, and unquoted mechanics', () => {
    const res = checkCall(ctx, call, reply({
      verdict: 'change',
      why: 'x',
      activities: [
        { quote: 'A whip of fire', type: 'save', save: { ability: ['wisdom'] }, damage: { onSave: 'half', parts: [{ number: 3, denomination: 8, types: ['fire'] }] } },
        { quote: 'This sentence is not in the spell.', type: 'utility', activation: { type: 'action' } },
      ],
      effects: [{ quote: 'A whip of fire', foundryId: 'bad-id', name: 'X', changes: [{ key: 'system.attack.roll.mode', mode: 'add', value: '1' }] }],
    }));
    const errs = res.records[0].errors.join('\n');
    expect(res.records[0].verdict).toBe('invalid');
    expect(errs).toContain("3d8 isn't in the record's text");
    expect(errs).toContain('"wisdom"');
    expect(errs).toContain('quote not in the record');
    expect(errs).toContain('must be 1-16 letters or digits');
    expect(errs).toContain("isn't one dnd5e's own content uses");
  });

  it('takes a die count or size worked out in brackets, as Foundry parses it, and still refuses a bare one', () => {
    const roll = (formula: string) =>
      checkCall(ctx, call, reply({
        verdict: 'change',
        why: 'x',
        activities: [{ quote: 'A whip of fire lashes one creature you can see within range.', foundryId: actId, roll: { formula } }],
      })).records[0].errors.filter((e) => e.includes('formula'));
    expect(roll('(@item.level)d6')).toEqual([]);
    expect(roll('(1 + @abilities.wis.mod)d8 + @mod')).toEqual([]);
    expect(roll('(floor(@item.level / 2))d8')).toEqual([]);
    // Foundry's dice grammar takes a bracketed size too (client/dice/grammar.pegjs, DiceTerm faces).
    expect(roll('1d(6 + 2 * floor((@details.level + 1) / 6)) + max(@abilities.str.mod, @abilities.dex.mod)')).toEqual([]);
    expect(roll('@prof d6').join('\n')).toContain("isn't a number, dice or a function");
  });

  it('rewrites an old change key through SHIM_FIELDS, with a warning', () => {
    const res = checkCall(ctx, call, reply({
      verdict: 'change',
      why: 'x',
      effects: [{ quote: 'A whip of fire', foundryId: 'fast', name: 'Fast', changes: [{ key: 'system.attributes.movement.walk', mode: 'add', value: '10' }] }],
    }));
    expect(res.records[0].warnings.join('\n')).toContain('old name');
    expect((res.records[0].side?.entry.effects as { changes: { key: string }[] }[])[0].changes[0].key).toBe(
      'system.attributes.movement.speeds.walk',
    );
  });

  it("keeps the converter's activity when an added one of its type would take its place", () => {
    const res = checkCall(ctx, call, reply({
      verdict: 'change',
      why: 'The lash can be repeated later.',
      activities: [{ quote: 'A whip of fire lashes one creature you can see within range.', type: 'damage', name: 'Lash Again', activation: { type: 'bonus', override: true }, consumption: { spellSlot: false }, damage: { parts: [{ number: 2, denomination: 6, types: ['fire'] }] } }],
    }));
    const r = res.records[0];
    expect(r.errors).toEqual([]);
    const acts = r.side?.entry.activities as { foundryId?: string; name?: string }[];
    expect(acts.map((a) => a.foundryId ?? a.name)).toEqual([actId, 'Lash Again']);
    const after = res.dry.get(r.id)?.after.join('\n') ?? '';
    expect(after).toContain('Lash Again');
    expect(after.match(/^\s+damage/gm)?.length).toBe(2);
  });

  it('marks a record the reply left out invalid', () => {
    const res = checkCall(ctx, call, '```json\n{"records": []}\n```');
    expect(res.records[0].verdict).toBe('invalid');
    expect(res.records[0].errors[0]).toContain('left it out');
  });

  it('reads a "change" with only a note and leftOut as keep', () => {
    const res = checkCall(
      ctx,
      call,
      reply({
        verdict: 'change',
        why: 'Nothing here dnd5e can run.',
        leftOut: [{ quote: 'A whip of fire lashes one creature you can see within range.', reason: 'flavour' }],
      }),
    );
    expect(res.records[0]).toMatchObject({ verdict: 'keep', errors: [] });
    expect(res.records[0].warnings.join(' ')).toContain('read as "keep"');
  });

  it('asks a failed record again once, with what failed, then leaves it to the creator', () => {
    const id = 'spell|ember lash|testbrew';
    const sent = [{ key, hash: call.records[0].hash }];
    const spellCall = (s: ReturnType<typeof emptyIntakeState>) => planIntake(ctx, s, gated).find((c) => c.kind === 'spell');
    let s = markSent(emptyIntakeState(), { id: call.id, sentAt: 't0' }, sent);
    s = markReplied(s, call.id, [{ id, outcome: 'invalid', reason: 'Light Candle: no activation type' }], 't1');

    const again = spellCall(s)!;
    expect(again.id).not.toBe(call.id);
    expect(promptForCall(ctx, again, s).text).toContain('Light Candle: no activation type');

    s = markSent(s, { id: again.id, sentAt: 't2' }, sent);
    s = markReplied(s, again.id, [{ id, outcome: 'invalid', reason: 'still no activation type' }], 't3');
    expect(s.records[id]).toMatchObject({ status: 'invalid', reason: 'still no activation type' });
    expect(spellCall(s)).toBeUndefined();
  });
});

describe('native fields, options and scales', () => {
  const input: ReplyInput = {
    id: 'classfeature|keen gears|testbrew|tinker|testbrew|3',
    key: { prop: 'classFeature', name: 'Keen Gears', source: 'TestBrew', className: 'Tinker', classSource: 'TestBrew', level: 3 },
    sideKey: 'foundryClassFeature',
    quoteText: {
      entries: [
        'You gain proficiency in the Perception skill.',
        'Choose one of the following options.',
        { type: 'entries', name: 'Cog', entries: ['A cog.'] },
        { type: 'entries', name: 'Spring', entries: ['A spring.'] },
        'Your reach is 5 feet, or 10 feet at 9th level.',
      ],
    },
    raw: { name: 'Keen Gears', source: 'TestBrew', className: 'Tinker', classSource: 'TestBrew', level: 3, entries: [] },
    doc: { pack: 'class', data: { _id: 'x', type: 'feat', system: { identifier: 'keen-gears', activities: {} } }, notes: [] },
    scales: new Set(),
    hasSideData: false,
  };
  it('takes a native field from the kind list, options naming sub-entries, and a new scale', () => {
    const { records } = checkReply(
      {
        records: [
          {
            key: input.key,
            verdict: 'change',
            why: 'x',
            native: [{ field: 'skillProficiencies', value: [{ perception: true }], quote: 'You gain proficiency in the Perception skill.' }],
            options: [{ names: ['Cog', 'Spring'], count: 1, quote: 'Choose one of the following options.' }],
            scales: [{ identifier: 'reach', type: 'distance', scale: { 3: 5, 9: 10 }, quote: 'Your reach is 5 feet, or 10 feet at 9th level.' }],
            activities: [{ quote: 'Your reach is 5 feet', type: 'utility', activation: { type: 'action' }, range: { value: '@scale.keen-gears.reach', units: 'ft' } }],
          },
        ],
      },
      [input],
      refs,
    );
    expect(records[0].errors).toEqual([]);
    expect(records[0].native?.[0].field).toBe('skillProficiencies');
    expect((records[0].side?.entry.advancement as { type: string }[])[0].type).toBe('ScaleValue');
  });
  it('refuses a native field outside the list and options that name nothing in the record', () => {
    const { records } = checkReply(
      {
        records: [
          {
            key: input.key,
            verdict: 'change',
            why: 'x',
            native: [{ field: 'speed', value: 40, quote: 'You gain proficiency in the Perception skill.' }],
            options: [{ names: ['Wheel'], quote: 'Choose one of the following options.' }],
          },
        ],
      },
      [input],
      refs,
    );
    const errs = records[0].errors.join('\n');
    expect(errs).toContain('not a field this record may propose');
    expect(errs).toContain('"Wheel" isn\'t a named entry');
  });

  it("doesn't blame a reply for schema messages the file already has", () => {
    // A made-up validator: the file's own _meta always fails (a source id
    // too short); a record fails only for what the reply would add.
    const validate = (doc: Record<string, unknown>) => {
      const out = ['/_meta/sources/0/json: Must NOT have fewer than 6 characters.'];
      const feature = (doc.classFeature as Record<string, unknown>[] | undefined)?.[0];
      if (feature && Array.isArray(feature.skillProficiencies) && 'flying' in (feature.skillProficiencies[0] as object))
        out.push('/classFeature/0/skillProficiencies/0: must NOT have additional properties');
      return out;
    };
    const ask = (value: unknown) =>
      checkReply(
        {
          records: [
            {
              key: input.key,
              verdict: 'change',
              why: 'x',
              native: [{ field: 'skillProficiencies', value, quote: 'You gain proficiency in the Perception skill.' }],
              activities: [{ quote: 'Your reach is 5 feet', type: 'utility', activation: { type: 'action' } }],
            },
          ],
        },
        [input],
        refs,
        { validate, meta: { sources: [{ json: 'TB' }] } },
      ).records[0];
    const good = ask([{ perception: true }]);
    expect(good.errors).toEqual([]);
    expect(good.verdict).toBe('change');
    const bad = ask([{ flying: true }]);
    expect(bad.errors.join('\n')).toContain('schema (native): /classFeature/0/skillProficiencies/0');
    expect(bad.errors.join('\n')).not.toContain('_meta');
  });
});

describe('the overlay', () => {
  const brewWithSide = {
    ...brew,
    spell: [{ ...brew.spell[0], foundrySystem: { 'uses.max': '1' } }],
    foundryClassFeature: [{ name: 'Spark Jolt', source: 'TestBrew', className: 'Tinker', classSource: 'TestBrew', level: 1, activities: [] }],
  };
  const rec = overlayRecord(
    {
      id: 'classfeature|spark jolt|testbrew|tinker|testbrew|1',
      key: { prop: 'classFeature', name: 'Spark Jolt', source: 'TestBrew', className: 'Tinker', classSource: 'TestBrew', level: 1 },
      verdict: 'change',
      why: 'x',
      errors: [],
      warnings: [],
      flags: [],
      sideData: 'remove',
      side: { array: 'foundryClassFeature', entry: { name: 'Spark Jolt', source: 'TestBrew', className: 'Tinker', classSource: 'TestBrew', level: 1, activities: [{ type: 'damage' }], _merge: { activities: true } } },
      native: [{ field: 'skillProficiencies', value: [{ arcana: true }], quote: 'q' }],
      leftOut: [],
      quotes: [],
      proposed: {},
    },
    { hash: 'h', call: 'c', dnd5e: refs.dnd5e, at: '2026-12-14T00:00:00Z' },
  );
  const overlay = withAccepted(emptyOverlay(), [rec]);

  it('applies to a copy: removes the creator side data review accepted, sets native fields, puts its entry first', () => {
    const before = structuredClone(brewWithSide);
    const { brew: out, report } = applyIntakeOverlay(brewWithSide, overlay);
    expect(brewWithSide).toEqual(before);
    const arr = out.foundryClassFeature as { activities: unknown[] }[];
    expect(arr).toHaveLength(1);
    expect(arr[0].activities).toEqual([{ type: 'damage' }]);
    expect((out.classFeature as { skillProficiencies?: unknown }[])[0].skillProficiencies).toEqual([{ arcana: true }]);
    expect(report).toMatchObject({ side: 1, native: 1, removed: 1 });
  });
  it('applies only native fields for a deploy', () => {
    const { brew: out } = applyIntakeOverlay(brewWithSide, overlay, { side: false });
    expect((out.foundryClassFeature as unknown[]).length).toBe(1);
    expect((out.classFeature as { skillProficiencies?: unknown }[])[0].skillProficiencies).toBeDefined();
  });
  it('round-trips through its file text', () => {
    const { overlay: back, problems } = parseIntakeOverlay(intakeOverlayText(overlay));
    expect(problems).toEqual([]);
    expect(back.records[rec.id].native?.[0].field).toBe('skillProficiencies');
  });
});

describe('text helpers', () => {
  it('shows tags as the site does', () => {
    expect(untag('{@dc 15} and {@damage 2d6} and {@creature hound|TestBrew|hounds}')).toBe('DC 15 and 2d6 and hounds');
    expect(untag('a {@adventure level of strain|TestBrew|12}')).toBe('a level of strain');
    expect(untag('{@quickref Cover||3||total cover}')).toBe('total cover');
  });
  it("shows 2024 statblock shorthands as the site does, so a reply can quote them", () => {
    expect(untag('{@actSave con} {@dc 15}. {@actSaveFail} Prone. {@actSaveFail 2} Out. {@actSaveSuccess} Half.')).toBe(
      'Constitution Saving Throw: DC 15. Failure: Prone. Second Failure: Out. Success: Half.',
    );
    expect(untag('{@actTrigger} It is hit. {@actResponse} It moves.')).toBe('Trigger: It is hit. Response: It moves.');
    expect(untag('{@atkr m} {@hit 7}, reach 5 ft. {@h}9')).toBe('Melee Attack Roll: +7, reach 5 ft. Hit: 9');
    const text = loose('{@actSave dex} {@dc 14}, each creature in a cone. {@actSaveFail} 21 ({@damage 6d6}) Cold damage.');
    expect(quoteIn('Dexterity Saving Throw: DC 14, each creature in a cone. Failure: 21 (6d6) Cold damage.', text)).toBe(true);
  });
  it('finds a quote loosely, across an ellipsis', () => {
    const text = loose('Each creature must make a {@dc 11} Dexterity saving throw, taking 7 ({@damage 2d6}) fire damage.');
    expect(quoteIn('must make a DC 11 Dexterity saving throw', text)).toBe(true);
    expect(quoteIn('Each creature … fire damage.', text)).toBe(true);
    expect(quoteIn('cold damage', text)).toBe(false);
  });
});

describe('the rules on keep and change', () => {
  // reply.ts refuses a "change" carrying none of these, so the prompt must
  // name them all and say where a note alone goes.
  it('name every field a change can carry, and send a note alone to keep', () => {
    const rule2 = RULES.split('\n').find((l) => l.startsWith('2. ')) ?? '';
    for (const f of ['activit', 'effect', '"system"', '"type"', '"native"', '"options"', '"scales"', '"sideData"'])
      expect(rule2).toContain(f);
    expect(rule2).toMatch(/note[^.]*answer "keep"/);
  });
});

void readExport;
