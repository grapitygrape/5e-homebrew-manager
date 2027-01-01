/** Tests for engine/intake — families, the gate, prompts, reply checks, the
 * overlay and a dry run through the synced exporter, on made-up records. */
import { describe, it, expect } from 'vitest';
import { kindGuide, RULES } from '../intake/templates.ts';
import {
  enumBlock,
  applyIntakeOverlay,
  brewFamilies,
  callSizeOptions,
  checkCall,
  checkReply,
  currentOverlay,
  emptyIntakeState,
  emptyOverlay,
  gateAll,
  findRecord,
  fixedParts,
  gateFamily,
  onlyRecords,
  hasMechanics,
  intakeOverlayText,
  loose,
  lostParts,
  namedConditions,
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
  replyInputs,
  quoteIn,
  quoteNear,
  readExport,
  readingOf,
  requestFresh,
  requestRedo,
  untag,
  finishedDocuments,
  secondReadPrompt,
  unreadDocuments,
  withAccepted,
  type ExportLike,
  type RecordDoc,
  type ReplyInput,
} from '../intake/index.ts';
import { attackAsWritten, setPath } from '../intake/reply.ts';
import type { CompendiumEntry } from '../json-renderer/foundry/dnd5e/types.ts';
import { intakeReference } from '../json-renderer/foundry/intake/index.ts';
import {
  brewRules,
  brewSource,
  exportForFoundry,
  showTables,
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
  exportForFoundry(b, { source: brewSource(b), rules: brewRules(b), packs: {}, world: { everySpell: true } }, { folders: false }) as unknown as ExportLike;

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

  it("takes an effect without a quote on its button's, and none without either", () => {
    const errs = (quote?: string) =>
      checkCall(ctx, call, reply({
        verdict: 'change',
        why: 'x',
        activities: [{ ...(quote && { quote }), foundryId: actId, effects: [{ foundryId: 'lashed' }] }],
        effects: [{ foundryId: 'lashed', name: 'Lashed', statuses: ['burning'], duration: { value: 1, units: 'rounds' } }],
      })).records[0].errors.join();
    expect(errs('A whip of fire lashes one creature you can see within range.')).toBe('');
    expect(errs()).toContain('effect Lashed: no quote');
  });

  it("takes a check with the caster's spellcasting ability", () => {
    const errs = (ability: string) =>
      checkCall(ctx, call, reply({
        verdict: 'change',
        why: 'x',
        activities: [{ quote: 'A whip of fire lashes one creature', type: 'check', name: 'Hold on', activation: { type: 'special' }, check: { associated: [], ability, dc: { calculation: 'spellcasting', formula: '' } } }],
      })).records[0].errors.join();
    expect(errs('spellcasting')).not.toContain('check ability');
    expect(errs('willpower')).toContain('check ability');
  });

  it('rejects invented dice, half without the word, unknown enums and keys, and unquoted mechanics', () => {
    const res = checkCall(ctx, call, reply({
      verdict: 'change',
      why: 'x',
      activities: [
        { quote: 'A whip of fire', type: 'save', save: { ability: ['wisdom'] }, damage: { onSave: 'half', parts: [{ number: 3, denomination: 8, types: ['fire'] }] } },
        { quote: 'This sentence is not in the spell.', type: 'utility', activation: { type: 'action' } },
      ],
      effects: [{ quote: 'A whip of fire', foundryId: '--', name: 'X', changes: [{ key: 'system.attack.roll.mode', mode: 'add', value: '1' }] }],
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

  it('puts a teleport where dnd5e reads its distance', () => {
    const tp = (teleport: object) => {
      const r = checkCall(ctx, call, reply({
        verdict: 'change',
        why: 'x',
        activities: [{ quote: 'A whip of fire lashes one creature you can see within range.', type: 'teleport', activation: { type: 'bonus' }, teleport }],
      })).records[0];
      return (r.side?.entry.activities as { type: string; teleport?: object }[] | undefined)?.find((a) => a.type === 'teleport')?.teleport;
    };
    expect(tp({ override: true, value: '30', units: 'ft' })).toEqual({ override: true, value: '30', units: 'ft' });
    expect(tp({ range: { value: '30', units: 'ft' } })).toEqual({ override: true, value: '30', units: 'ft' });
  });

  it("takes a cast's own DC as a formula, and checks it", () => {
    const errs = (save: string) =>
      checkCall(ctx, call, reply({
        verdict: 'change',
        why: 'x',
        activities: [{ quote: 'A whip of fire lashes one creature you can see within range.', type: 'cast', spell: { uuid: '@spell[Fog Cloud|PHB]', challenge: { override: true, save } } }],
      })).records[0].errors.join('\n');
    expect(errs('12 + @abilities.cha.mod')).not.toContain('its own save');
    expect(errs('12 + @charisma')).toContain('its own save');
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
    expect(acts.map((a) => a.name || a.foundryId)).toEqual([actId, 'Lash Again']);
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

  it('translates again as if for the first time, also after Stop, and keeps the old result in use until then', () => {
    const id = 'spell|ember lash|testbrew';
    const sent = [{ key, hash: call.records[0].hash }];
    const spellCall = (s: ReturnType<typeof emptyIntakeState>) => planIntake(ctx, s, gated).find((c) => c.kind === 'spell')!;
    let s = markSent(emptyIntakeState(), { id: call.id, sentAt: 't0' }, sent);
    s = markReplied(s, call.id, [{ id, outcome: 'change' }], 't1');
    s = requestRedo(s, id, 'Make it a ranged attack.', 't2');
    s = requestFresh(s, [id], 't3');

    const again = spellCall(s);
    expect(again.id).not.toBe(call.id);
    const old = new Map([[id, { verdict: 'change', why: 'the old answer' }]]);
    expect(promptForCall(ctx, again, s, old).text).toBe(promptForCall(ctx, call).text);

    const overlay = { ...emptyOverlay(), records: { [id]: { id, key, hash: 'h', call: call.id, dnd5e: '', acceptedAt: 't1', why: '' } } };
    s = markSent(s, { id: again.id, sentAt: 't4' }, sent);
    expect(spellCall(s).id).toBe(again.id);
    expect(currentOverlay(overlay, s)).toBe(overlay);
    s = markReplied(s, again.id, [{ id, outcome: 'keep' }], 't5');
    expect(currentOverlay(overlay, s).records).toEqual({});
  });

  it('asks once about a shared trait when all of it is translated again', () => {
    const hound = (brew.monster as Record<string, unknown>[])[0];
    const c2 = prepareIntake({ ...brew, monster: [hound, { ...hound, name: 'Brass Hound' }] }, { exporter, refs });
    const both = gateAll(c2, { all: new Set(['creature:clockwork hound|testbrew', 'creature:brass hound|testbrew']) });
    const calls = (s: ReturnType<typeof emptyIntakeState>) => planIntake(c2, s, both).filter((c) => c.kind === 'creature');
    const [first] = calls(emptyIntakeState());
    const recs = [...first.records, ...first.records.flatMap((r) => r.twins ?? [])];
    let s = markSent(emptyIntakeState(), { id: first.id, sentAt: 't0' }, recs);
    s = markReplied(s, first.id, recs.map((r) => ({ id: r.id, outcome: 'keep' as const })), 't1');
    const again = calls(requestFresh(s, recs.map((r) => r.id), 't2'));
    expect(again.map((c) => c.records.map((r) => r.id))).toEqual([first.records.map((r) => r.id)]);
  });
});

describe("a creature someone summons, and what a button's name doesn't do", () => {
  const S = 'TestBrew';
  const parts = {
    ...brew,
    monster: [
      {
        ...(brew.monster as Record<string, unknown>[])[0],
        name: 'Tin Spirit',
        summonedBySpell: `Call Tin|${S}`,
        trait: [{ name: 'Rust Cloud', entries: ["Each creature within 10 feet must make a Constitution saving throw against your spell save DC, taking 1d6 plus the spell's level acid damage on a failed save, or half as much on a success."] }],
      },
    ],
  };
  const ctx = prepareIntake(parts, { exporter, refs });
  const rec = [...ctx.record.values()].find((r) => r.key.name === 'Rust Cloud')!;
  const gated = gateAll(ctx, { all: new Set(ctx.families.map((f) => f.id)) });
  const calls = planIntake(ctx, emptyIntakeState(), gated);
  const call = calls.find((c) => c.records.some((r) => r.id === rec.id))!;
  const check = (activity: Record<string, unknown>, more: Record<string, unknown> = {}) =>
    checkCall(ctx, call, `\`\`\`json\n${JSON.stringify({ records: [{ key: rec.key, verdict: 'change', why: 'x', activities: [{ quote: 'Each creature within 10 feet must make a Constitution saving throw', activation: { type: 'action' }, ...activity }], ...more }] })}\n\`\`\``).records.find((r) => r.id === rec.id)!;
  const save = { type: 'save', save: { ability: ['con'], dc: { calculation: '', formula: '8 + @flags.dnd5e.summon.mod + @prof' } } };
  const acid = { number: 1, denomination: 6, bonus: '@flags.dnd5e.summon.level', types: ['acid'] };

  it("takes the summoner's numbers dnd5e writes on it, and the prompt names them", () => {
    expect(check({ ...save, damage: { onSave: 'half', parts: [acid] } }).errors).toEqual([]);
    const text = promptForCall(ctx, call).text;
    expect(text).toContain('@flags.dnd5e.summon.level');
    expect(text).toContain(`"summonedBySpell":"Call Tin|${S}"`);
  });

  it('refuses them anywhere else', () => {
    const spell = calls.find((c) => c.kind === 'spell')!;
    const res = checkCall(ctx, spell, `\`\`\`json\n${JSON.stringify({ records: [{ key: { prop: 'spell', name: 'Ember Lash', source: S }, verdict: 'change', why: 'x', activities: [{ quote: 'A whip of fire lashes one creature', type: 'damage', damage: { parts: [{ number: 2, denomination: 6, bonus: '@flags.dnd5e.summon.level', types: ['fire'] }] } }] }] })}\n\`\`\``);
    expect(res.records[0].errors.join()).toContain('@flags.dnd5e.summon.level');
  });

  it('reads a DC written without a space', () => {
    const bow = { ...brew, item: [{ name: 'Rime Bow', source: S, rarity: 'rare', wondrous: true, entries: ['On a hit, the target must make a Strength saving throw (DC10) or fall prone.'] }] };
    const own = prepareIntake(bow, { exporter, refs });
    const items = planIntake(own, emptyIntakeState(), gateAll(own, { all: new Set(own.families.map((f) => f.id)) })).find((c) => c.kind === 'item')!;
    const res = checkCall(own, items, `\`\`\`json\n${JSON.stringify({ records: [{ key: { prop: 'item', name: 'Rime Bow', source: S }, verdict: 'change', why: 'x', activities: [{ quote: 'the target must make a Strength saving throw (DC10)', type: 'save', activation: { type: 'special' }, save: { ability: ['str'], dc: { calculation: '', formula: '10' } } }] }] })}\n\`\`\``);
    expect(res.records[0].errors).toEqual([]);
  });

  it("leaves a creator's own buttons on a spell alone when the reply only adds an effect", () => {
    const theirs = structuredClone(parts) as typeof parts;
    (theirs.spell as Record<string, unknown>[])[0].foundryActivities = [{ type: 'utility', consumption: { spellSlot: false } }];
    const own = prepareIntake(theirs, { exporter, refs });
    const spells = planIntake(own, emptyIntakeState(), gateAll(own, { all: new Set(own.families.map((f) => f.id)) })).find((c) => c.kind === 'spell')!;
    const res = checkCall(own, spells, `\`\`\`json\n${JSON.stringify({ records: [{ key: { prop: 'spell', name: 'Ember Lash', source: S }, verdict: 'change', why: 'x', sideData: 'keep', effects: [{ quote: 'A whip of fire lashes one creature', foundryId: 'lashed', name: 'Lashed', statuses: ['burning'] }] }] })}\n\`\`\``);
    expect(res.records[0].errors).toEqual([]);
  });

  it('refuses half damage of nothing, and dice that are only in the name', () => {
    expect(check({ ...save, damage: { onSave: 'half' } }).errors.join()).toContain('with no damage');
    expect(check({ ...save, damage: { onSave: 'half' } }, { leftOut: [{ quote: 'taking 1d6', reason: 'the damage is what it just took, which no formula reads' }] }).errors).toEqual([]);
    expect(check({ type: 'utility', name: 'Rust (1d6 acid)' }).errors.join()).toContain('its name gives dice');
    expect(check({ type: 'utility', name: 'Rust', roll: { formula: '1d6' } }).errors).toEqual([]);
    expect(check({ type: 'utility', name: 'Rust', roll: { formula: 'd20 + 1' } }).errors).toEqual([]);
    expect(check({ type: 'utility', name: 'Rust', roll: { formula: 'dust' } }).errors.join()).toContain("isn't a number");
  });

  it('has dnd5e read what a transformation keeps', () => {
    const fox = { type: 'transform', transform: { mode: 'cr' }, settings: { keep: ['mental', 'bio'] }, profiles: [{ cr: '0', types: ['beast'] }] };
    const r = check(fox);
    expect(r.errors).toEqual([]);
    expect(JSON.stringify(r)).toContain('"customize":true');
    expect(check({ ...fox, settings: { keep: ['wits'] } }).errors.join()).toContain('"wits"');
  });

  it('refuses a summon that names no creature', () => {
    const summon = (p: Record<string, unknown>) => check({ type: 'summon', profiles: [{ count: '1', ...p }] }).errors.join();
    expect(summon({ name: 'Shadow' })).toContain('places nothing');
    expect(summon({ name: 'Shadow', uuid: '@creature[Shadow|MM]' })).toBe('');
  });

  describe('a summon of a creature of the same file', () => {
    const file = (spirit: Record<string, unknown>, spell: Record<string, unknown> = {}) => {
      const own = prepareIntake(
        {
          ...parts,
          spell: [{ ...(brew.spell as Record<string, unknown>[])[0], name: 'Call Tin', source: S, entries: ['You call forth a spirit of tin, which uses the tin spirit stat block.'], ...spell }],
          monster: [{ ...parts.monster[0], ...spirit }],
        },
        { exporter, refs },
      );
      const spells = planIntake(own, emptyIntakeState(), gateAll(own, { all: new Set(own.families.map((f) => f.id)) })).find((c) => c.kind === 'spell')!;
      const reply = (profile: Record<string, unknown>, more: Record<string, unknown> = {}, rest: Record<string, unknown> = {}) =>
        checkCall(own, spells, `\`\`\`json\n${JSON.stringify({ records: [{ key: { prop: 'spell', name: 'Call Tin', source: S }, verdict: 'change', why: 'x', activities: [{ quote: 'You call forth a spirit of tin', type: 'summon', activation: { type: 'action' }, profiles: [{ count: '1', ...profile }], ...more }], ...rest }] })}\n\`\`\``).records[0];
      const keep = () => checkCall(own, spells, `\`\`\`json\n${JSON.stringify({ records: [{ key: { prop: 'spell', name: 'Call Tin', source: S }, verdict: 'keep', why: 'x' }] })}\n\`\`\``).records[0];
      return { text: promptForCall(own, spells).text, reply, keep };
    };
    const words = { ac: [{ special: "11 + the spell's level" }], hp: { special: '20 + 5 for each spell level above 2nd' }, dex: 14 };
    const tag = `@creature[Tin Spirit|${S}]`;

    it('tells the prompt which creature it is, and what its document lacks', () => {
      const { text } = file(words);
      expect(text).toContain(`${tag}: its document has Armor Class 12, its stat block says "11 + the spell's level"; and 0 hit points, its stat block says "20 + 5 for each spell level above 2nd"`);
      expect(file({}).text).toContain(tag);
      expect(file({}).text).not.toContain('its document has');
      expect(file({ summonedBySpell: 'Other|X', name: 'Lead Hound' }).text).not.toContain('CREATURES of this file');
    });

    it('asks for the hit points and the Armor Class, unless the reply says why not', () => {
      const { reply } = file(words);
      const bare = reply({ uuid: tag }).errors.join();
      expect(bare).toContain('has 0 hit points');
      expect(bare).toContain('has Armor Class 12');
      expect(reply({ uuid: tag }, { bonuses: { ac: '@item.level - 1', hp: '20 + 5 * (@item.level - 2)' } }).errors).toEqual([]);
      expect(reply({ uuid: tag }, {}, { leftOut: [{ quote: 'stat block', reason: 'its Armor Class and hit points are the GM\'s to choose' }] }).errors).toEqual([]);
      expect(file({}).reply({ uuid: tag }).errors).toEqual([]);
    });

    it('refuses to keep a spell whose creature would arrive without hit points', () => {
      expect(file(words).keep().errors.join()).toContain('has 0 hit points');
      expect(file({}).keep().errors).toEqual([]);
    });

    it('links the creature that says this spell summons it, and refuses a name the file lacks', () => {
      const r = file({}).reply({ uuid: `@creature[Summoned Tin Spirit|${S}]` });
      expect(r.errors).toEqual([]);
      expect(JSON.stringify(r)).toContain(tag);
      expect(file({ summonedBySpell: undefined }).reply({ uuid: `@creature[Summoned Tin Spirit|${S}]` }).errors.join()).toContain(`It has ${tag}`);
      expect(file({}).reply({ uuid: '@creature[Shadow|MM]' }).errors).toEqual([]);
    });
  });

  it("takes dice that explode after a count in brackets, and an attack quoted by its tag's letters", () => {
    expect(check({ type: 'utility', name: 'Rust', roll: { formula: '(1 + @item.level)d6x' } }).errors.join()).not.toContain("isn't a number");
    expect(attackAsWritten('{@atk ms,rs} {@hit 7} to hit')).toBe('ms,rs {@hit 7} to hit');
    expect(untag('{@hitYourSpellAttack} to hit')).toBe('your spell attack modifier to hit');
  });

  it('asks for a damage type, unless the reply says there is none', () => {
    const { types: _t, ...bare } = acid;
    const typeless = { ...save, damage: { onSave: 'half', parts: [bare] } };
    expect(check(typeless).errors.join()).toContain('damage without a type');
    expect(check(typeless, { leftOut: [{ quote: 'taking 1d6', reason: 'the text gives this damage no type' }] }).errors).toEqual([]);
  });
});

describe('what an attack and a later button spend and add', () => {
  const S = 'TestBrew';
  /** A reply for one made-up record of a brew, checked. */
  const checking = (prop: string, record: Record<string, unknown>, quote: string, kind: string) => {
    const ctx = prepareIntake({ _meta: brew._meta, [prop]: [{ source: S, ...record }] }, { exporter, refs });
    const call = planIntake(ctx, emptyIntakeState(), gateAll(ctx, { all: new Set(ctx.families.map((f) => f.id)) })).find((c) => c.kind === kind)!;
    return (activity: Record<string, unknown>, more: Record<string, unknown> = {}) =>
      checkCall(ctx, call, `\`\`\`json\n${JSON.stringify({ records: [{ key: { prop, name: record.name, source: S }, parts: [{ says: 'x', held: 'y' }], verdict: 'change', why: 'x', activities: [{ quote, activation: { type: 'action' }, ...activity }], ...more }] })}\n\`\`\``).records[0].errors.join();
  };
  const die = { number: 1, denomination: 6, types: ['slashing'] };
  const strike = { type: 'attack', attack: { type: { value: 'melee', classification: 'unarmed' } } };

  it('takes a penalty of the proficiency bonus, and refuses the bonus counted twice', () => {
    const check = checking('feat', { name: 'Reckless Palm', entries: ['Your unarmed strike deals 1d6 slashing damage. You can subtract your proficiency bonus from its attack roll.'] }, 'subtract your proficiency bonus from its attack roll', 'feat');
    const damage = { parts: [{ ...die, bonus: '@mod' }] };
    expect(check({ ...strike, damage, attack: { ...strike.attack, bonus: '-@prof' } })).toBe('');
    expect(check({ ...strike, damage, attack: { ...strike.attack, bonus: '@prof + 1' } })).toContain('counts it twice');
  });

  it("asks for the modifier of an unarmed strike's damage", () => {
    const check = checking('feat', { name: 'Clawed Hand', entries: ['Your unarmed strike deals 1d6 slashing damage.'] }, 'Your unarmed strike deals 1d6 slashing damage', 'feat');
    expect(check({ ...strike, damage: { parts: [die] } })).toContain('no ability modifier');
    const whole = checking('feat', { name: 'Storm Palm', entries: ['Make an unarmed strike. On a hit, the target takes 6d10 lightning damage.'] }, 'On a hit, the target takes 6d10 lightning damage', 'feat');
    expect(whole({ ...strike, damage: { parts: [{ number: 6, denomination: 10, types: ['lightning'] }] } })).toBe('');
    expect(check({ ...strike, damage: { parts: [die] } }, { leftOut: [{ quote: 'deals 1d6 slashing damage', reason: 'the text adds no modifier' }] })).toBe('');
  });

  it("asks for the proficiency bonus a wonder's attack lacks", () => {
    const check = checking('item', { name: 'Core of Claws', wondrous: true, rarity: 'rare', entries: ['Your unarmed strikes deal 1d6 slashing damage.'] }, 'Your unarmed strikes deal 1d6 slashing damage', 'item');
    const damage = { includeBase: false, parts: [{ ...die, bonus: '@mod' }] };
    expect(check({ ...strike, damage })).toContain("doesn't add the proficiency bonus");
    expect(check({ ...strike, damage, attack: { ...strike.attack, bonus: '@prof' } })).toBe('');
  });

  it("leaves a check's ability out when the converter's has none", () => {
    const thief = { name: 'Snatcher', source: S, size: ['M'], type: 'humanoid', cr: '1', str: 10, dex: 16, con: 10, int: 10, wis: 10, cha: 10, reaction: [{ name: 'Snatch', entries: ['The snatcher makes a Dexterity ({@skill Sleight of Hand}) check and steals the weapon.'] }] };
    const ctx = prepareIntake({ _meta: brew._meta, monster: [thief] }, { exporter, refs });
    const call = planIntake(ctx, emptyIntakeState(), gateAll(ctx, { all: new Set(ctx.families.map((f) => f.id)) })).find((c) => c.kind === 'creature')!;
    const rec = [...ctx.record.values()].find((r) => r.key.name === 'Snatch')!;
    const system = ctx.reading.byRecord.get(rec.id)!.data.system as Record<string, Record<string, { type: string }>>;
    const [id] = Object.entries(system.activities).find(([, a]) => a.type === 'check')!;
    const res = checkCall(ctx, call, `\`\`\`json\n${JSON.stringify({ records: [{ key: rec.key, verdict: 'change', why: 'x', activities: [{ foundryId: id, quote: 'steals the weapon', activation: { type: 'reaction', condition: 'When it is hit' } }] }] })}\n\`\`\``).records.find((r) => r.id === rec.id)!;
    expect(res.errors).toEqual([]);
    expect(JSON.stringify(res.side)).not.toContain('"ability":""');
  });

  it('lets a button give back a pool counted in dice', () => {
    const check = checking('item', { name: 'Reactor', wondrous: true, rarity: 'rare', charges: 6, entries: ['You regain 2 expended reagent dice whenever you finish a short rest.'] }, 'You regain 2 expended reagent dice', 'item');
    expect(check({ type: 'utility', name: 'Regain 2 Reagent Dice', consumption: { targets: [{ type: 'itemUses', value: '-2' }] } })).toBe('');
    expect(check({ type: 'utility', name: 'Regain 2 Reagent Dice' })).toContain('its name gives dice');
  });

  it('takes a cost in dice that no feature holds, once leftOut says so', () => {
    const check = checking('feat', { name: 'Smoke Bomb', entries: ['Cost: 2 Gambit Dice. As an action, smoke fills the area.'] }, 'As an action, smoke fills the area', 'feat');
    const smoke = { type: 'utility', name: 'Smoke (2 Gambit Dice)' };
    expect(check(smoke)).toContain('its name gives dice');
    expect(check(smoke, { leftOut: [{ quote: 'Cost: 2 Gambit Dice', reason: 'no feature of the file holds them' }] })).toBe('');
    const sneak = checking('feat', { name: 'Tap Life', entries: ['Tap Life (Cost: 2d6). You forgo 2d6 of your Sneak Attack and learn how hurt the target is.'] }, 'learn how hurt the target is', 'feat');
    const tap = { type: 'utility', name: 'Tap Life (Cost: 2d6)' };
    expect(sneak(tap)).toContain('its name gives dice');
    expect(sneak(tap, { leftOut: [{ quote: 'You forgo 2d6 of your Sneak Attack', reason: 'the player rolls fewer dice' }] })).toBe('');
  });

  it("refuses a later button that spends the spell's slot again, and takes a roll of the user's Hit Die", () => {
    const spell = { name: 'Orbiting Stars', level: 4, school: 'V', time: [{ number: 1, unit: 'action' }], range: { type: 'point', distance: { type: 'self' } }, components: { v: true }, duration: [{ type: 'timed', duration: { type: 'minute', amount: 10 } }], entries: ['Two stars orbit you. A creature that hits you must succeed on a Constitution saving throw or be blinded.'] };
    const check = checking('spell', spell, 'A creature that hits you must succeed on a Constitution saving throw', 'spell');
    const later = { type: 'save', name: 'Flash', activation: { type: 'special', override: true }, save: { ability: ['con'], dc: { calculation: 'spellcasting' } } };
    expect(check(later)).toContain('would spend another spell slot');
    expect(check({ ...later, consumption: { spellSlot: false } })).not.toContain('would spend another spell slot');
    expect(check({ ...later, consumption: { spellSlot: true } })).not.toContain('would spend another spell slot');
    const feat = checking('feat', { name: 'Life Tap', entries: ['As an action, expend a Hit Die and roll it.'] }, 'expend a Hit Die and roll it', 'feat');
    expect(feat({ type: 'utility', roll: { formula: '1@attributes.hd.largest' }, consumption: { targets: [{ type: 'hitDice', target: 'largest', value: '1' }] } })).toBe('');
  });

  it('lets the casting of a spell cost something other than a slot, once the reply says so', () => {
    const spell = { name: 'Infuse Oil', level: 6, school: 'T', time: [{ number: 1, unit: 'action' }], range: { type: 'point', distance: { type: 'touch' } }, components: { v: true }, duration: [{ type: 'timed', concentration: true, duration: { type: 'minute', amount: 10 } }], entries: ['Its level is its cost in infusion points. The oil you touch glows.'] };
    const check = checking('spell', spell, 'The oil you touch glows', 'spell');
    const [ours] = exporter({ _meta: brew._meta, spell: [{ source: S, ...spell }] }).packs[0].documents;
    const [foundryId] = Object.keys((ours.data.system as { activities: object }).activities);
    const infuse = { foundryId, type: 'utility', name: 'Infuse', consumption: { spellSlot: false } };
    expect(check(infuse)).toContain('no button casts the spell');
    expect(check({ ...infuse, casting: true })).toBe('');
  });

  it("changes a weapon's range from the item put on it", () => {
    const check = checking('item', { name: 'Hushing Tube', wondrous: true, rarity: 'rare', entries: ['As an action, attach it to a weapon, whose range is halved.'] }, 'attach it to a weapon, whose range is halved', 'item');
    const changes = ['value', 'long'].map((k) => ({ key: `system.range.${k}`, mode: 'multiply', value: '0.5' }));
    expect(check({ type: 'enchant', effects: [{ foundryId: 'hushed' }], restrictions: { type: 'weapon', allowMagical: true } }, { effects: [{ quote: 'whose range is halved', foundryId: 'hushed', name: 'Hushed', type: 'enchantment', changes }] })).toBe('');
  });

  it('asks for an ability in the DC of someone who casts no spells', () => {
    const option = (cls: string) => ({ name: 'Low Sweep', featureType: ['X'], prerequisite: [{ level: { class: { name: cls, source: 'PHB' }, level: 3 } }], entries: ['The target must succeed on a Strength saving throw or fall prone.'] });
    const save = (calculation: string) => ({ type: 'save', save: { ability: ['str'], dc: { calculation } } });
    const check = (cls: string) => checking('optionalfeature', option(cls), 'The target must succeed on a Strength saving throw', 'feat');
    expect(check('Fighter')(save('spellcasting'))).toContain('casts no spells');
    expect(check('Fighter')(save('str'))).toBe('');
    expect(check('Bard')(save('spellcasting'))).toBe('');
  });

  it("takes the dice of the file's own class in an option for it", () => {
    const cls = { name: 'Vagrant', source: S, hd: { number: 1, faces: 10 }, classFeatures: [], classTableGroups: [{ colLabels: ['Grit Dice'], rows: Array.from({ length: 20 }, (_, i) => [{ type: 'dice', toRoll: [{ number: 1, faces: i < 10 ? 6 : 8 }] }]) }] };
    const file = { _meta: brew._meta, class: [cls], optionalfeature: [{ name: 'Gritty Blow', source: S, featureType: ['X'], entries: ['Roll three grit dice and add the highest two to the damage.'] }] };
    const own = prepareIntake(file, { exporter, refs });
    const call = planIntake(own, emptyIntakeState(), gateAll(own, { all: new Set(own.families.map((f) => f.id)) })).find((c) => c.kind === 'feat')!;
    const res = checkCall(own, call, `\`\`\`json\n${JSON.stringify({ records: [{ key: { prop: 'optionalfeature', name: 'Gritty Blow', source: S }, verdict: 'change', why: 'x', activities: [{ quote: 'Roll three grit dice', type: 'utility', activation: { type: 'special' }, roll: { formula: '3d(@scale.vagrant.grit-dice.faces)kh2' } }] }] })}\n\`\`\``);
    expect(res.records[0].errors).toEqual([]);
  });

  it("tells the second read what a class's values by level and starting gear are called", () => {
    const rows = Array.from({ length: 20 }, (_, i) => [{ type: 'dice', toRoll: [{ number: 1, faces: i < 10 ? 6 : 8 }] }]);
    const cls = { name: 'Vagrant', source: S, hd: { number: 1, faces: 10 }, classFeatures: [`Grit|Vagrant|${S}|1`], classTableGroups: [{ colLabels: ['Grit Dice'], rows }], startingEquipment: { defaultData: [{ _: [`Wax Hook|${S}`] }] } };
    const hook = { name: 'Wax Hook', source: S, type: 'M', weaponCategory: 'simple', dmg1: '1d6', dmgType: 'P', rarity: 'none' };
    const grit = { name: 'Grit', source: S, className: 'Vagrant', classSource: S, level: 1, entries: ['As an action, you roll a grit die and regain that many hit points.'] };
    const own = prepareIntake({ _meta: brew._meta, class: [cls], classFeature: [grit], item: [hook] }, { exporter, refs });
    const calls = planIntake(own, emptyIntakeState(), gateAll(own, { all: new Set(own.families.map((f) => f.id)) }));
    const heal = { quote: 'you roll a grit die and regain that many hit points', type: 'heal', activation: { type: 'action' }, healing: { custom: { enabled: true, formula: '@scale.vagrant.grit-dice' }, types: ['healing'] } };
    const results = Object.fromEntries(
      calls.map((c) => [c.id, checkCall(own, c, JSON.stringify({ records: c.records.map((r) => (r.key.prop === 'classFeature' ? { key: r.key, verdict: 'change', why: 'x', activities: [heal] } : { key: r.key, verdict: 'keep', why: 'x' })) }))]),
    );
    const records = Object.values(results).flatMap((r) => r.records);
    expect(records.flatMap((r) => r.errors)).toEqual([]);
    const state = { ...emptyIntakeState(), records: Object.fromEntries(calls.flatMap((c) => c.records.map((r) => [r.id, { key: r.key, hash: own.record.get(r.id)!.hash, status: r.key.prop === 'classFeature' ? 'proposed' : 'kept', call: c.id }]))), calls: Object.fromEntries(calls.map((c) => [c.id, { repliedAt: 't1' }])) };
    const files = { state, calls: calls.map((c) => ({ ...c, dnd5e: refs.dnd5e })), results, replied: calls.map((c) => c.id), overlay: emptyOverlay() };
    const read = unreadDocuments(own, files as unknown as Parameters<typeof unreadDocuments>[1]);
    const shown = (prop: string) => secondReadPrompt(read.filter((r) => own.record.get(r.id)!.key.prop === prop));
    expect(shown('class')).toContain('"formula":"@scale.vagrant.grit-dice"');
    expect(shown('class')).toContain('"key":"Wax Hook"');
    expect(shown('classFeature')).toContain('@scale.vagrant.grit-dice (dice; 1:d6 11:d8)');
  });

  it("leaves the cost of a creator's own button alone, and checks one the reply writes", () => {
    const own = { name: 'Green Flame', entries: ['As an action, you can spend 1 wick point to light a candle that sheds dim light for 1 hour.'], foundryActivities: [{ type: 'utility', foundryId: 'lightacandle0001', consumption: { targets: [{ type: 'itemUses', target: 'feat:wick-point', value: '1' }] } }] };
    const check = checking('feat', own, 'light a candle that sheds dim light for 1 hour', 'feat');
    const more = { sideData: 'keep' };
    expect(check({ foundryId: 'lightacandle0001', type: 'utility', duration: { value: '1', units: 'hour' } }, more)).toBe('');
    const rolls = { ...own, foundryActivities: [{ ...own.foundryActivities[0], consumption: {}, roll: { formula: '@flags.wax.die' } }] };
    const roll = checking('feat', rolls, 'light a candle that sheds dim light for 1 hour', 'feat');
    expect(roll({ foundryId: 'lightacandle0001', type: 'utility', roll: { formula: '@flags.wax.die + 1' } }, more)).toBe('');
    expect(roll({ foundryId: 'lightacandle0001', type: 'utility', roll: { formula: '@flags.wick.die' } }, more)).toContain('@flags.wick.die');
    expect(check({ type: 'utility', name: 'Snuff', consumption: { targets: [{ type: 'itemUses', target: 'feat:wick-point', value: '1' }] } }, more)).toContain('no feature of this file');
  });
});

describe('native fields and scales', () => {
  const input: ReplyInput = {
    id: 'classfeature|keen gears|testbrew|tinker|testbrew|3',
    key: { prop: 'classFeature', name: 'Keen Gears', source: 'TestBrew', className: 'Tinker', classSource: 'TestBrew', level: 3 },
    sideKey: 'foundryClassFeature',
    quoteText: {
      entries: [
        'You gain proficiency in the Perception skill.',
        'Your reach is 5 feet, or 10 feet at 9th level.',
      ],
    },
    raw: { name: 'Keen Gears', source: 'TestBrew', className: 'Tinker', classSource: 'TestBrew', level: 3, entries: [] },
    doc: { pack: 'class', data: { _id: 'x', type: 'feat', system: { identifier: 'keen-gears', activities: {} } }, notes: [] },
    scales: new Set(),
    hasSideData: false,
  };
  it('takes a native field from the kind list, and a new scale', () => {
    const { records } = checkReply(
      {
        records: [
          {
            key: input.key,
            verdict: 'change',
            why: 'x',
            native: [{ field: 'skillProficiencies', value: [{ perception: true }], quote: 'You gain proficiency in the Perception skill.' }],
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
  it('asks a subclass for the spells its features list, when its fields lack them', () => {
    const owned = { source: 'TestBrew', className: 'Cleric', classSource: 'PHB' };
    const table = { type: 'table', rows: [['1st', '{@spell bless}, {@spell shield}'], ['3rd', '{@spell aid}']] };
    const picked = (extra: object, rows: object = table) => {
      const b = {
        _meta: brew._meta,
        subclass: [{ name: 'Tide Domain', shortName: 'Tide', subclassFeatures: ['Domain Spells|Cleric|PHB|Tide|TestBrew|1'], ...owned, ...extra }],
        subclassFeature: [{ name: 'Domain Spells', subclassShortName: 'Tide', subclassSource: 'TestBrew', level: 1, entries: ['You always have these spells prepared.', rows], ...owned }],
      };
      const c = prepareIntake(b, { exporter, refs });
      return [...gateAll(c, { all: new Set(c.families.map((f) => f.id)) }).values()].flat().map((g) => g.record.key.prop);
    };
    expect(picked({})).toEqual(['subclass', 'subclassFeature']);
    // Its own record goes along whenever every record does.
    expect(picked({ additionalSpells: [{ prepared: { 1: ['bless'] } }] })).toEqual(['subclass', 'subclassFeature']);
    expect(picked({}, { type: 'table', rows: [['1st', 'a torch']] })).toEqual(['subclass', 'subclassFeature']);
    expect(picked({}, 'You always have {@spell shield} prepared.' as unknown as object)).toEqual(['subclass', 'subclassFeature']);
  });
  it("asks a class for what its player picks, and takes the answer's quote from a feature", () => {
    const owned = { source: 'TestBrew', className: 'Lampwright', classSource: 'TestBrew' };
    const b = {
      _meta: brew._meta,
      class: [{ name: 'Lampwright', source: 'TestBrew', hd: { number: 1, faces: 8 }, classFeatures: ['Wicks|Lampwright|TestBrew|1'], startingProficiencies: { skills: [{ choose: { from: ['arcana', 'history'], count: 2 } }] } }],
      classFeature: [{ name: 'Wicks', level: 1, entries: ['You learn two wicks of your choice, and a third at 5th level.'], ...owned }],
      optionalfeature: [{ name: 'Blue Wick', source: 'TestBrew', featureType: ['WK'], entries: ['It burns cold.'] }],
    };
    const c = prepareIntake(b, { exporter, refs });
    const gated = gateAll(c, { all: new Set(c.families.map((f) => f.id)) });
    const call = planIntake(c, emptyIntakeState(), gated).find((x) => x.records.some((r) => r.key.prop === 'class'))!;
    expect(promptForCall(c, call).text).toContain('OPTIONS TO PICK in this file, by "featureType": "WK" (1): Blue Wick');
    const value = [{ name: 'Wicks', featureType: ['WK'], progression: { 1: 2, 5: 3 } }];
    const own = call.records.find((r) => r.key.prop === 'class')!;
    const reply = { records: [{ key: own.key, verdict: 'change', why: 'x', native: [{ field: 'optionalfeatureProgression', value, quote: 'two wicks of your choice, and a third at 5th level' }] }] };
    const done = checkCall(c, call, JSON.stringify(reply));
    const r = done.records.find((x) => x.id === own.id)!;
    expect(r.errors).toEqual([]);
    expect(done.dry.get(own.id)!.after).toContain('  choice "Wicks": 2 @1, 1 @5 of 1');
  });
  it("asks about a subclass for each edition's class when a book has both", () => {
    const sub = (classSource: string, level: number) => ({ name: 'Tide Domain', shortName: 'Tide', source: 'TestBrew', className: 'Cleric', classSource, subclassFeatures: [`Undertow|Cleric|${classSource}|Tide|TestBrew|${level}`] });
    const feat = (classSource: string, level: number) => ({ name: 'Undertow', source: 'TestBrew', className: 'Cleric', classSource, subclassShortName: 'Tide', subclassSource: 'TestBrew', level, entries: ['As an action, you pull a creature 10 feet.'] });
    const c = prepareIntake({ _meta: brew._meta, subclass: [sub('PHB', 1), sub('XPHB', 3)], subclassFeature: [feat('PHB', 1), feat('XPHB', 3)] }, { exporter, refs });
    const picked = [...gateAll(c, { all: new Set(c.families.map((f) => f.id)) }).values()].flat().filter((g) => g.record.key.prop === 'subclassFeature');
    expect(picked.map((g) => g.record.key.classSource)).toEqual(['PHB', 'XPHB']);
  });
  it('tells a feature which spells its subclass already gives', () => {
    const owned = { source: 'TestBrew', className: 'Cleric', classSource: 'PHB' };
    const text = (additionalSpells?: object[]) => {
      const c = prepareIntake(
        {
          _meta: brew._meta,
          subclass: [{ name: 'Tide Domain', shortName: 'Tide', subclassFeatures: ['Domain Spells|Cleric|PHB|Tide|TestBrew|1'], ...owned, ...(additionalSpells ? { additionalSpells } : {}) }],
          subclassFeature: [{ name: 'Domain Spells', subclassShortName: 'Tide', subclassSource: 'TestBrew', level: 1, entries: ['You always have bless prepared.'], ...owned }],
        },
        { exporter, refs },
      );
      const call = planIntake(c, emptyIntakeState(), gateAll(c, { all: new Set(c.families.map((f) => f.id)) }))[0];
      return promptForCall(c, call).text;
    };
    const given = text([{ prepared: { 1: ['bless'] }, innate: { 7: { rest: { 1: ['fear'] } } } }]);
    expect(given).toContain('already puts on the sheet');
    expect(given).toMatch(/level 1: bless/);
    expect(given).toMatch(/level 7: fear, 1 free use per (?:short|long) rest/);
    expect(text()).not.toContain('already puts on the sheet');
  });
  it('says nothing of an earlier answer to an own record that is first asked in a request by itself', () => {
    const long = 'You shed a soft light that no wind puts out. '.repeat(120);
    const b = { _meta: brew._meta, race: [{ name: 'Waxborn', source: 'TestBrew', entries: [{ type: 'entries', name: 'Glow', entries: [long] }] }] };
    const c = prepareIntake(b, { exporter, refs });
    const calls = planIntake(c, emptyIntakeState(), gateAll(c, { all: new Set(c.families.map((f) => f.id)) }), callSizeOptions(1000));
    expect(calls.map((x) => x.records.map((r) => r.key.name))).toEqual([['Waxborn'], ['Glow']]);
    const { text } = promptForCall(c, calls[0], emptyIntakeState());
    expect(text).toContain('picked because: its traits are asked about');
    expect(text).not.toContain('its other parts');
  });
  it("shows a species' own record the traits it isn't asked with, when its answer is replaced", () => {
    const trait = (name: string, text: string) => ({ type: 'entries', name, entries: [text] });
    const book = (glow: string) => ({ _meta: brew._meta, race: [{ name: 'Waxborn', source: 'TestBrew', entries: [trait('Glow', glow), trait('Tongue', 'You can speak Primordial.')] }] });
    const all = (c: ReturnType<typeof prepareIntake>) => gateAll(c, { all: new Set(c.families.map((f) => f.id)) });
    const was = prepareIntake(book('You shed dim light.'), { exporter, refs });
    const [first] = planIntake(was, emptyIntakeState(), all(was));
    expect(promptForCall(was, first).text).not.toContain('its other parts');
    let state = markSent(emptyIntakeState(), { id: first.id, sentAt: 't0' }, first.records);
    state = markReplied(state, first.id, first.records.map((r) => ({ id: r.id, outcome: r.key.prop === 'race' ? 'change' : 'keep' })), 't1');
    const now = prepareIntake(book('You shed bright light.'), { exporter, refs });
    const calls = planIntake(now, state, all(now));
    expect(calls.map((c) => c.records.map((r) => r.key.name))).toEqual([['Waxborn', 'Glow']]);
    const line = promptForCall(now, calls[0], state).text.split('\n').find((l) => l.startsWith('its other parts'));
    expect(line).toContain('You can speak Primordial.');
    expect(line).not.toContain('bright light');
  });
  it('asks about a background with no feature of its own', () => {
    const b = { _meta: brew._meta, background: [{ name: 'Ferrier', source: 'TestBrew', entries: ['You shod horses.'] }] };
    const c = prepareIntake(b, { exporter, refs });
    const picked = (all: boolean) =>
      [...gateAll(c, all ? { all: new Set(c.families.map((f) => f.id)) } : {}).values()].flat().map((g) => [g.record.key.prop, ...g.reasons]);
    expect(picked(true)).toEqual([['background', 'all']]);
    expect(picked(false)).toEqual([]);
  });
  it('refuses a native field outside the list', () => {
    const { records } = checkReply(
      {
        records: [
          {
            key: input.key,
            verdict: 'change',
            why: 'x',
            native: [{ field: 'speed', value: 40, quote: 'You gain proficiency in the Perception skill.' }],
          },
        ],
      },
      [input],
      refs,
    );
    const errs = records[0].errors.join('\n');
    expect(errs).toContain('not a field this record may propose');
  });

  /** The feature with one activity, checked with the pools given. */
  const spends = (activity: object, pools = new Map([['panache', 'Panache'], ['second-wind', 'second wind']])) =>
    checkReply(
      { records: [{ key: input.key, verdict: 'change', why: 'x', activities: [{ quote: 'Your reach is 5 feet', activation: { type: 'action' }, ...activity }] }] },
      [input],
      refs,
      { pools },
    ).records[0];
  const made = (r: ReturnType<typeof spends>) => (r.side?.entry.activities as Record<string, unknown>[])[0];

  it("takes the dice of dnd5e's own classes, and what Foundry does to dice", () => {
    const c = prepareIntake({ _meta: brew._meta, feat: [{ name: 'Palm', source: 'TestBrew', entries: ['Roll your Martial Arts die three times.'] }] }, { exporter, refs });
    const own = replyInputs(c, { id: 'x', kind: 'feat', label: '', families: [], records: [{ id: [...c.record.keys()][0], hash: '', reasons: ['all'], gaps: [] }] } as never)[0].scales;
    const roll = (formula: string) =>
      checkReply(
        { records: [{ key: input.key, verdict: 'change', why: 'x', activities: [{ quote: 'Your reach is 5 feet', type: 'utility', activation: { type: 'action' }, roll: { formula } }] }] },
        [{ ...input, scales: own }],
        refs,
      ).records[0].errors.join();
    expect(roll('3@scale.monk.die.die + @prof')).toBe('');
    expect(roll('@scale.monk.die')).toBe('');
    expect(roll('@scale.monk.fists')).toContain("isn't one of the CONTEXT's or dnd5e's own scale values");
    expect(roll('2d20kh + 1d10r<3')).toBe('');
    expect(roll('2d20 keep')).toContain("isn't a number, dice or a function");
  });

  it("takes a field of the record as a native field's quote", () => {
    const spells = (quote: string) =>
      checkReply(
        { records: [{ key: { prop: 'subclass', name: 'Dreamer', source: 'TestBrew' }, verdict: 'change', why: 'x', native: [{ field: 'additionalSpells', value: [{ prepared: { 1: ['sleep|phb'] } }], quote }] }] },
        [{ ...input, id: 'subclass|dreamer|testbrew', key: { prop: 'subclass', name: 'Dreamer', source: 'TestBrew' }, sideKey: '', quoteText: { entries: [] }, raw: { name: 'Dreamer', source: 'TestBrew', subclassSpells: ['sleep', 'detect thoughts'] } }],
        refs,
      ).records[0].errors.join();
    expect(spells('"subclassSpells":["sleep","detect thoughts"]')).toBe('');
    expect(spells('"subclassSpells":["sleep","fly"]')).toContain('quote not in the record');
  });

  it("offers the traits dnd5e plays out by itself, and a d20's lowest", () => {
    const change = (key: string, mode: string, value: string) =>
      checkReply(
        { records: [{ key: input.key, verdict: 'change', why: 'x', effects: [{ quote: 'Your reach is 5 feet', foundryId: 'x', name: 'X', transfer: true, changes: [{ key, mode, value }] }] }] },
        [input],
        refs,
      ).records[0].errors.join();
    expect(change('flags.dnd5e.powerfulBuild', 'override', 'true')).toBe('');
    expect(change('flags.dnd5e.weaponCriticalThreshold', 'downgrade', '19')).toBe('');
    expect(change('system.skills.dec.roll.min', 'override', '10')).toBe('');
    expect(change('system.tools.flute.roll.min', 'override', '10')).toBe('');
    expect(change('flags.dnd5e.strongBack', 'override', 'true')).toContain("isn't one dnd5e's own content uses");
    const prompt = enumBlock(refs);
    for (const key of ['flags.dnd5e.powerfulBuild', 'flags.dnd5e.weaponCriticalThreshold', 'system.skills.<skl>.roll.min']) expect(prompt).toContain(key);
  });

  it('takes dice the text itself adds up, and no other sum', () => {
    const strike = (number: number) =>
      checkReply(
        { records: [{ key: input.key, verdict: 'change', why: 'x', activities: [{ quote: 'Deal 1d10 + 1d10 per level', type: 'damage', activation: { type: 'special' }, damage: { parts: [{ number, denomination: 10, types: ['fire'] }] } }] }] },
        [{ ...input, quoteText: { entries: ['Deal 1d10 + 1d10 per level of the slot as fire damage.'] } }],
        refs,
      ).records[0].errors.join();
    expect(strike(2)).toBe('');
    expect(strike(3)).toContain("3d10 isn't in the record's text");
  });

  it("spends a button's own uses, which dnd5e otherwise never counts", () => {
    const targets = (activity: object) => (made(spends({ type: 'utility', ...activity })).consumption as { targets?: unknown[] } | undefined)?.targets;
    const uses = { max: '2', recovery: [{ period: 'lr', type: 'recoverAll' }] };
    expect(targets({ uses })).toEqual([{ type: 'activityUses', value: '1' }]);
    expect(targets({ uses, consumption: { targets: [{ type: 'activityUses', value: '2' }] } })).toEqual([{ type: 'activityUses', value: '2' }]);
    expect(targets({})).toBeUndefined();
  });

  it("doesn't take a table in a record's text for the record's document", () => {
    const record = 'race|tinker|testbrew';
    const flagged = (name: string) => ({ name, data: { _id: name, name, flags: {} }, notes: [], record });
    const table = { key: 'table', documents: [flagged('Mishaps')] };
    expect(readExport({ packs: [table], failed: [] }).byRecord.has(record)).toBe(false);
    expect(readExport({ packs: [table, { key: 'race', documents: [flagged('Tinker')] }], failed: [] }).byRecord.get(record)?.data.name).toBe('Tinker');
  });

  it('leaves activities off a background, which has no place for them', () => {
    const bg = { ...input, id: 'background|ferrier|testbrew', key: { prop: 'background', name: 'Ferrier', source: 'TestBrew' }, sideKey: '' };
    const { records } = checkReply(
      { records: [{ key: bg.key, verdict: 'change', why: 'x', activities: [{ quote: 'Your reach is 5 feet', type: 'utility', activation: { type: 'action' } }], native: [{ field: 'weaponProficiencies', value: [{ martial: true }], quote: 'Your reach is 5 feet' }] }] },
      [bg],
      refs,
    );
    expect(records[0].errors).toHaveLength(1);
    expect(records[0].errors[0]).toContain('a background holds no activities');
  });

  it("links another feature's uses by its identifier, and refuses one that is nowhere", () => {
    const use = (target: string) => spends({ type: 'utility', consumption: { targets: [{ type: 'itemUses', target, value: '2' }] } });
    expect(use('panache').errors).toEqual([]);
    expect(made(use('panache')).consumption).toMatchObject({ targets: [{ type: 'itemUses', target: 'feat:panache', value: '2' }] });
    expect(made(use('feat:second-wind')).consumption).toMatchObject({ targets: [{ target: 'feat:second-wind' }] });
    // Its own uses need no name.
    expect(made(use('feat:keen-gears')).consumption).toMatchObject({ targets: [{ target: '' }] });
    expect(made(use('feat:second-winds')).consumption).toMatchObject({ targets: [{ target: 'feat:second-wind' }] });
    expect(use('feat:panache-points').errors.join()).toContain('no feature of this file or of dnd5e\'s own (there is feat:panache)');
  });

  it('gives a later button of a concentration spell a duration of its own, so using it does not end the spell', () => {
    const tar = (properties: string[], casting: boolean, duration?: object, own?: object) => {
      const spell: ReplyInput = {
        ...input,
        id: 'spell|tar pit|testbrew',
        key: { prop: 'spell', name: 'Tar Pit', source: 'TestBrew' },
        sideKey: 'foundrySpell',
        raw: { name: 'Tar Pit', source: 'TestBrew', entries: [] },
        doc: { pack: 'spell', data: { _id: 'x', type: 'spell', system: { identifier: 'tar-pit', properties, activation: { type: 'action' }, activities: {} } }, notes: [] },
      };
      const { records } = checkReply(
        { records: [{ key: spell.key, verdict: 'change', why: 'x', activities: [
          { quote: 'Your reach is 5 feet', type: 'utility', name: 'Later', consumption: { spellSlot: false }, ...(duration ? { duration } : {}), ...own },
          ...(casting ? [{ quote: 'Your reach is 5 feet', type: 'utility', name: 'Cast' }] : []),
        ] }] },
        [spell],
        refs,
      );
      return records[0];
    };
    const cast = (properties: string[], duration?: object) => {
      const r = tar(properties, true, duration);
      expect(r.errors).toEqual([]);
      return made(r).duration;
    };
    // Nothing left that casts it.
    expect(tar(['concentration'], false).errors.join()).toContain('no button casts the spell');
    // Uses of its own in place of a slot are a casting too.
    expect(tar(['vocal'], false, undefined, { uses: { max: '@prof', recovery: [{ period: 'lr', type: 'recoverAll' }] } }).errors).toEqual([]);
    expect(cast(['vocal', 'concentration'])).toEqual({ units: 'inst', override: true });
    expect(cast(['vocal', 'concentration'], { value: '1', units: 'round' })).toEqual({ value: '1', units: 'round', override: true });
    expect(cast(['vocal'])).toBeUndefined();
  });

  it("takes the proficiency bonus out of a feature's attack, which has it already", () => {
    const hit = (bonus: string, flat = false) => spends({ type: 'attack', attack: { ability: 'str', bonus, flat, type: { value: 'melee', classification: 'weapon' } } });
    expect(hit('@prof').errors).toEqual([]);
    expect(made(hit('@prof')).attack).toMatchObject({ bonus: '' });
    expect(hit('@prof + 1').errors.join()).toContain('counts it twice');
    expect(hit('@prof + 3', true).errors).toEqual([]);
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

describe('items', () => {
  const S = 'TestBrew';
  const items = {
    _meta: brew._meta,
    item: [
      { name: 'Twin Maul', source: S, type: 'M', rarity: 'rare', weaponCategory: 'martial', dmg1: '2d6', dmgType: 'B', entries: ['It deals an extra {@damage 1d6} fire damage.', 'Creatures must succeed on a{@dc 18} Dexterity saving throw.'] },
      { name: 'Ember Blade', source: S, type: 'M', rarity: 'rare', weaponCategory: 'martial', dmg1: '1d8', dmgType: 'S', charges: 3, entries: ['On a hit you can spend a charge to deal an extra {@damage 2d6} fire damage.', 'The hilt hides a spike that deals an extra d4 piercing damage.'] },
      { name: 'Ash Staff', source: S, type: 'SCF', scfType: 'arcane', staff: true, rarity: 'rare', wondrous: true, entries: ['This staff can be wielded as a magic quarterstaff.'] },
      { name: 'Brass Lamp', source: S, type: 'G', rarity: 'none', entries: ['Once lit, it burns for 6 hours on a flask of oil.'] },
      { name: 'Glow Stick', source: S, type: 'G', rarity: 'none', entries: ['For 1 hour, the stick sheds bright light in a 5-foot radius and dim light for an additional 5 feet.'], light: [{ bright: 5, dim: 10 }] },
      { name: 'Patched Robe', source: S, type: 'G', rarity: 'none', entries: ['A plain robe with many patches.'] },
      { name: 'Bottomless Jug', source: S, rarity: 'uncommon', wondrous: true, charges: 3, entries: ['The jug holds water. You can use an action to pour out a gallon.'] },
      { name: 'Bag of Odd Seeds', source: S, rarity: 'rare', wondrous: true, entries: ['This bag holds {@dice 1d4 + 4} seeds. You can use an action to plant a seed.'] },
      { name: 'Star Primer', source: S, type: 'G', rarity: 'none', entries: ['If you study this book for 48 hours, you can make a {@dc 15} Intelligence ({@skill Arcana}) check to learn a star\'s name.'] },
      { name: 'Tin Whistle', source: S, rarity: 'rare', wondrous: true, entries: ['When you blow the whistle, a mist fills the room for 1 hour.'] },
      { name: 'Coal Rod', source: S, rarity: 'rare', wondrous: true, charges: 4, entries: ['You can use an action to stoke the rod and cause it to regain all of its expended charges.', 'You can use a bonus action to expend 1 charge and make the rod glow.'] },
    ],
    foundryItem: [
      { name: 'Coal Rod', source: S, system: { actionType: 'util', activation: { type: 'action', cost: 1 }, chatFlavor: 'It smells of tar.' } },
      { name: 'Tin Whistle', source: S, activities: [{ name: 'Blow', type: 'utility', activation: { type: 'action' } }, { type: 'cast', activation: { type: 'action' }, spell: { uuid: '@spell[light]' } }] },
    ],
    magicvariant: [
      { name: 'Hushed Armor', type: 'GV', requires: [{ armor: true }], inherits: { namePrefix: 'Hushed ', source: S, rarity: 'rare', entries: ['As an action, you can make this armor silent for 1 hour.'] } },
      { name: 'Thorned Armor', type: 'GV', requires: [{ armor: true }], inherits: { namePrefix: 'Thorned ', source: S, rarity: 'rare', charges: 3, recharge: 'dawn', entries: ['This armor has 3 charges. You can use an action to grow thorns that deal {@damage 1d4} piercing damage. You can expend 1 charge to calm a plant.'] } },
    ],
    foundryMagicvariant: [
      { name: 'Thorned Armor', source: S, activities: [{ name: 'Grow Thorns', type: 'damage', activation: { type: 'action' }, damage: { parts: [{ number: 1, denomination: 4, types: ['piercing'] }] } }] },
    ],
  };
  const ctx = prepareIntake(items, { exporter, refs });
  const gated = gateAll(ctx, { all: new Set(ctx.families.map((f) => f.id)) });
  const call = planIntake(ctx, emptyIntakeState(), gated)[0];
  const check = (name: string, rec: Record<string, unknown>) => {
    const res = checkCall(ctx, call, `\`\`\`json\n${JSON.stringify({ records: [{ key: { prop: 'item', name, source: S }, verdict: 'change', why: 'x', ...rec }] })}\n\`\`\``);
    const r = res.records.find((x) => x.key.name === name)!;
    return { ...r, after: res.dry.get(r.id)?.after.join('\n') ?? '' };
  };
  const idOf = (name: string) => Object.keys((ctx.reading.byRecord.get(`item|${name}|testbrew`)!.data.system as { activities: object }).activities)[0];
  const pour = { quote: 'You can use an action to pour out a gallon.', type: 'utility', activation: { type: 'action' } };

  it('reads a magic variant under the source in its `inherits`, so it can be asked about', () => {
    const id = 'magicvariant|hushed armor|testbrew';
    expect(ctx.reading.byRecord.get(id)).toBeDefined();
    expect(call.records.map((r) => r.id)).toContain(id);
    expect(findRecord(items, { prop: 'magicvariant', name: 'Hushed Armor', source: S })?.name).toBe('Hushed Armor');
  });

  it('puts what a reply writes for a variant on the item it enchants, beside its own enchant activity', () => {
    const r = check('Hushed Armor', {
      key: { prop: 'magicvariant', name: 'Hushed Armor', source: S },
      activities: [{ quote: 'As an action, you can make this armor silent for 1 hour.', type: 'utility', name: 'Hush', activation: { type: 'action' }, duration: { value: '1', units: 'hour' }, effects: [{ foundryId: 'hushed' }] }],
      effects: [{ quote: 'you can make this armor silent for 1 hour', foundryId: 'hushed', name: 'Silent', duration: { value: 1, units: 'hours' } }],
    });
    expect(r.errors).toEqual([]);
    expect(r.after).toMatch(/^ {2}enchant/m);
    expect(r.after).toMatch(/^ {2}utility.*Hush/m);
    // Beside the creator's own side data, theirs stays too.
    const thorns = check('Thorned Armor', {
      key: { prop: 'magicvariant', name: 'Thorned Armor', source: S },
      system: { uses: { max: '3', recovery: [{ period: 'dawn', type: 'recoverAll' }] } },
      activities: [{ quote: 'You can expend 1 charge to calm a plant.', type: 'utility', name: 'Calm', activation: { type: 'special' }, consumption: { targets: [{ type: 'itemUses', value: '1' }] } }],
    });
    expect(thorns.errors).toEqual([]);
    expect(thorns.after).toMatch(/^ {2}enchant/m);
    expect(thorns.after).toMatch(/^ {2}damage.*Grow Thorns/m);
    expect(thorns.after).toMatch(/^ {2}utility.*Calm/m);
  });

  it("takes a change to a variant's own enchantment, which has no effect of the creator's behind it", () => {
    const own = (ctx.reading.byRecord.get('magicvariant|hushed armor|testbrew')!.data.effects as { _id: string; type: string }[]).find((e) => e.type === 'enchantment')!;
    const r = check('Hushed Armor', {
      key: { prop: 'magicvariant', name: 'Hushed Armor', source: S },
      effects: [{ quote: 'you can make this armor silent for 1 hour', foundryId: own._id, name: 'Hushed Armor', type: 'enchantment', changes: [{ key: 'name', mode: 'override', value: 'Quiet {}' }] }],
    });
    expect(r.errors).toEqual([]);
  });

  it('lights an item with the converter\'s own light effect', () => {
    const quote = 'the stick sheds bright light in a 5-foot radius';
    expect(promptForCall(ctx, call).text).toMatch(/"name":"Glow Stick: light[^}]*\}[^}]*\}\],"transfer":true,"disabled":true/);
    const glow = (ctx.reading.byRecord.get('item|glow stick|testbrew')!.data.effects as { _id: string }[])[0]._id;
    const r = check('Glow Stick', {
      type: 'equipment',
      activities: [{ quote, type: 'utility', name: 'Light', activation: { type: 'action' }, effects: [{ foundryId: glow }] }],
      effects: [{ quote, foundryId: glow, transfer: false }],
    });
    expect(r.errors).toEqual([]);
    expect(r.after).toMatch(/utility "Light" \| action \| applies Glow Stick/);
    expect(r.after.match(/token\.light\.bright/g)).toHaveLength(1);
    expect(r.after).not.toContain('(transfer)');
    expect((r.side!.entry.effects as object[])[0]).not.toHaveProperty('disabled');
  });

  it('takes a light the reply wrote under its own name for the converter\'s, but not one that has to be lit', () => {
    const changes = [{ key: 'token.light.bright', mode: 'upgrade', value: '5' }, { key: 'token.light.dim', mode: 'upgrade', value: '10' }];
    const r = check('Tin Whistle', {});
    const doc = (...effects: Record<string, unknown>[]) =>
      ({ data: { type: 'equipment', system: {}, effects: effects.map(({ changes: c, ...e }) => ({ ...e, system: { changes: c } })) } }) as unknown as Parameters<typeof lostParts>[0];
    const shines = { _id: 'a', name: 'Light', transfer: true, changes };
    const lit = { _id: 'b', name: 'Glow', transfer: false, changes };
    const lost = (x: Record<string, unknown>, ...y: Record<string, unknown>[]) => lostParts(doc(x), doc(...y), { ...r, proposed: {} });
    expect(lost(shines, lit)).toEqual(['effect "Light" is gone']);
    expect(lost({ ...shines, disabled: true }, lit)).toEqual([]);
    expect(lost({ ...shines, transfer: false }, { ...lit, changes: changes.slice(1) })).toEqual(['effect "Light" is gone']);
  });

  it('takes extra damage in the attack, and a second attack for the hits that spend a charge', () => {
    const id = idOf('ember blade');
    const r = check('Ember Blade', {
      system: { uses: { max: '3', recovery: [{ period: 'dawn', type: 'recoverAll' }] } },
      activities: [
        { quote: 'deals an extra d4 piercing damage', foundryId: id, damage: { includeBase: true, parts: [{ number: 1, denomination: 4, types: ['piercing'] }] } },
        { quote: 'you can spend a charge to deal an extra 2d6 fire damage', type: 'attack', name: 'Attack (Charge)', activation: { type: 'action' }, attack: { type: { value: 'melee', classification: 'weapon' } }, consumption: { targets: [{ type: 'itemUses', value: '1' }] }, damage: { includeBase: true, parts: [{ number: 2, denomination: 6, types: ['fire'] }] } },
      ],
    });
    expect(r.errors).toEqual([]);
    const lines = r.after.split('\n').filter((l) => l.startsWith('  attack'));
    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain('1d4 piercing +base');
    expect(lines[1]).toContain('2d6 fire +base');
  });

  it("takes a critical hit's added dice when the reply says what it adds up, and only from dice there are", () => {
    const crit = (number: number, reason: string) =>
      check('Ember Blade', {
        activities: [{ quote: 'On a hit you can spend a charge', type: 'damage', name: 'Critical', activation: { type: 'special' }, damage: { parts: [{ number, denomination: 6, types: ['fire'] }] } }],
        leftOut: [{ quote: 'On a hit you can spend a charge', reason, assumed: true }],
      });
    // 2d6 is the text's; 1d6 is nobody's.
    expect(crit(3, "a critical hit rolls the blade's 1d6 and its 2d6 once more").errors.join('\n')).toContain('name 3d6 in a leftOut');
    const maul = (number: number) =>
      check('Twin Maul', {
        activities: [{ quote: 'It deals an extra 1d6 fire damage.', type: 'damage', name: 'Critical', activation: { type: 'special' }, damage: { parts: [{ number, denomination: 6, types: ['fire'] }] } }],
        leftOut: [{ quote: 'It deals an extra 1d6 fire damage.', reason: "a critical hit rolls the maul's 2d6 and the extra 1d6 once more", assumed: true }],
      });
    expect(maul(3).errors).toEqual([]);
    expect(maul(4).errors.join('\n')).toContain("4d6 isn't in the record's text");
  });

  it('cuts an effect id that is too long, in the activity that names it too', () => {
    const r = check('Twin Maul', {
      activities: [{ quote: 'It deals an extra 1d6 fire damage.', type: 'utility', activation: { type: 'action' }, effects: [{ foundryId: 'burning-for-a-while' }] }],
      effects: [{ quote: 'It deals an extra 1d6 fire damage.', foundryId: 'burning-for-a-while', name: 'Burning' }],
    });
    expect(r.errors).toEqual([]);
    expect((r.side!.entry.effects as { foundryId: string }[]).map((e) => e.foundryId)).toEqual(['burningforawhile']);
  });

  it("finds a quote of a roll written with Foundry's own marks", () => {
    const text = loose('You regain [[/r 1d4]] hit points.');
    expect(quoteIn('You regain 1d4 hit points', text)).toBe(true);
    expect(quoteIn('You regain [[/r 1d4]] hit points', text)).toBe(true);
    expect(quoteIn('You regain 1d6 hit points', text)).toBe(false);
  });

  it("finds a DC written against the word before it, and a feature tag's name", () => {
    const dc = { quote: 'Creatures must succeed on aDC 18 Dexterity saving throw.', type: 'save', activation: { type: 'action' }, save: { ability: ['dex'], dc: { calculation: '', formula: '18' } } };
    expect(check('Twin Maul', { activities: [dc] }).errors).toEqual([]);
    expect(check('Twin Maul', { activities: [{ ...dc, quote: dc.quote.replace('aDC', 'a DC') }] }).errors).toEqual([]);
  });

  it("keeps an activity's chat line when the reply changes the rest of it", () => {
    const r = check('Coal Rod', {
      sideData: 'keep',
      activities: [{ quote: 'You can use a bonus action to expend 1 charge and make the rod glow.', foundryId: idOf('coal rod'), name: 'Glow' }],
    });
    expect(r.errors).toEqual([]);
    expect(r.side!.entry.activities).toMatchObject([{ name: 'Glow', descriptionChat: 'It smells of tar.' }]);
  });

  it('adds properties to the converter\'s, and takes a named weapon\'s dice only when the reply says it assumes them', () => {
    const staff = (reason: string) =>
      check('Ash Staff', {
        type: 'weapon',
        system: { type: { value: 'simpleM', baseItem: 'quarterstaff' }, properties: ['ver'], damage: { base: { number: 1, denomination: 6, types: ['bludgeoning'] } } },
        leftOut: [{ quote: 'This staff can be wielded as a magic quarterstaff.', reason, assumed: true }],
      });
    const good = staff("a quarterstaff's 1d6 bludgeoning, from the core rules");
    expect(good.errors).toEqual([]);
    expect(good.flags).toContain('assumed-rule');
    expect((good.side!.entry.system as { properties: string[] }).properties).toEqual(expect.arrayContaining(['mgc', 'ver']));
    expect(good.after).toMatch(/^weapon\/simpleM/);
    expect(staff('a rule of the staff').errors.join('\n')).toContain("1d6 isn't in the record's text");
  });

  it('makes a lamp equipment that spends its oil, and refuses a material it does not name', () => {
    const lamp = (target?: string) =>
      check('Brass Lamp', {
        type: 'equipment',
        activities: [{ quote: 'Once lit, it burns for 6 hours on a flask of oil.', type: 'utility', activation: { type: 'action' }, duration: { value: '6', units: 'hour' }, consumption: { targets: [{ type: 'material', value: '1', ...(target ? { target } : {}) }] } }],
      });
    expect(lamp('oil').errors).toEqual([]);
    expect(lamp('oil').after).toMatch(/^equipment[^]*spends material 1/);
    expect(lamp().errors.join('\n')).toContain('without naming it');
  });

  it('takes clothing and a studied book as equipment', () => {
    const robe = check('Patched Robe', { type: 'equipment', system: { type: { value: 'clothing' } } });
    expect(robe.errors).toEqual([]);
    expect(robe.after).toBe('equipment/clothing');
    const book = check('Star Primer', {
      type: 'equipment',
      activities: [{ quote: 'If you study this book for 48 hours, you can make a DC 15 Intelligence (Arcana) check', type: 'check', activation: { type: 'hour', value: 48 }, check: { associated: ['arc'], ability: 'int', dc: { calculation: '', formula: '15' } } }],
    });
    expect(book.errors).toEqual([]);
    expect(book.after).toContain('check | 48 hour');
  });

  it('opens a jug as a container only when the reply says what is lost', () => {
    const leftOut = [{ quote: pour.quote, reason: 'a container holds no activities' }];
    expect(check('Bottomless Jug', { type: 'container', leftOut })).toMatchObject({ errors: [], verdict: 'change', after: 'container' });
    expect(check('Bottomless Jug', { type: 'container' }).errors.join('\n')).toContain("loses the converter's uses");
    expect(check('Bottomless Jug', { type: 'container', leftOut, activities: [pour] }).errors.join('\n')).toContain('put what they would do in leftOut');
    expect(check('Bottomless Jug', { type: 'container', leftOut, system: { uses: { max: '3' } } }).errors.join('\n')).toContain('uses on a container item');
    expect(check('Star Primer', { system: { uses: { max: '3' } } }).errors.join('\n')).toContain('uses on a loot item');
  });

  it("changes an activity of the creator's side data in place, and keeps the rest as they wrote them", () => {
    const r = check('Tin Whistle', {
      sideData: 'keep',
      activities: [{ quote: 'a mist fills the room for 1 hour', foundryId: idOf('tin whistle'), duration: { value: '1', units: 'hour' } }],
    });
    expect(r.errors).toEqual([]);
    expect(r.after.match(/"Blow"/g)).toHaveLength(1);
    expect(r.after.match(/^  cast/gm)).toHaveLength(1);
    expect(r.side!.entry._merge).toBeUndefined();
    const cast = (r.side!.entry.activities as { type: string; spell?: { uuid?: string } }[]).find((a) => a.type === 'cast');
    expect(cast?.spell?.uuid).toBe('@spell[light]');
  });

  it('refuses dice in a uses maximum, and warns of uses nothing brings back', () => {
    const seeds = (max: string) =>
      check('Bag of Odd Seeds', {
        system: { uses: { max } },
        activities: [{ quote: 'You can use an action to plant a seed.', type: 'utility', activation: { type: 'action' }, consumption: { targets: [{ type: 'itemUses', value: '1' }] } }],
      });
    expect(seeds('1d4 + 4').errors.join('\n')).toContain('takes no dice');
    expect(seeds('8').errors).toEqual([]);
    expect(seeds('8').warnings.join('\n')).toContain('no recovery');
  });
});

describe('items beside side data, a world and the book\'s own rules', () => {
  const S = 'TestBrew';
  const items = {
    _meta: brew._meta,
    condition: [
      { name: 'Jolted', source: S, entries: ['A jolted creature takes {@damage 1d4} lightning damage at the start of its turn. It is {@condition numbed|TestBrew}.'] },
      { name: 'Numbed', source: S, entries: ['A numbed creature drops what it holds.'] },
      { name: 'Muddled', source: S, entries: ['Nobody names this one.'] },
      { name: 'Smoking', source: S, entries: ['Smoke pours off you.'] },
    ],
    item: [
      { name: 'Quake Maul', source: S, type: 'M', rarity: 'rare', weaponCategory: 'martial', dmg1: '2d6', dmgType: 'B', entries: ['Each creature within 10 feet must succeed on a {@dc 14} Dexterity saving throw or fall.', 'Objects take 3d8 thunder damage.', 'A curse lets the maul strike as cold.'] },
      { name: 'Swift Boots', source: S, rarity: 'rare', wondrous: true, attachedSpells: ['jump', 'longstrider'], entries: ['You can use a bonus action to double your speed until the end of your next turn.'] },
      { name: 'Tin Lantern', source: S, type: 'G', rarity: 'none', entries: ['It sheds bright light in a 20-foot radius and dim light for 20 more. It burns for 6 hours on a flask of oil.'] },
      { name: 'Spark Ring', source: S, type: 'RG', rarity: 'rare', entries: ['As an action you can lash out with a melee attack that deals 1d8 lightning damage, and the target is {@condition jolted|TestBrew}.', 'You can force a creature to make a Constitution saving throw.'] },
      { name: 'Sour Draught', source: S, type: 'P', rarity: 'common', entries: ['When you drink it, you gain a jolt of energy. An hour later you take {@damage 1d6} poison damage.'] },
      { name: 'Knotted Cord', source: S, type: 'G', rarity: 'none', entries: ['As an action you can tie a knot with a {@dc 10} Dexterity check. The cord bursts on a {@dc 20} Strength check. Smoking a pipe near it is unwise.', 'You can bind a creature. It has the Smoking condition while bound.'] },
      { name: 'Tally Blade', source: S, type: 'M', rarity: 'rare', weaponCategory: 'martial', dmg1: '1d8', dmgType: 'S', charges: 9, entries: ['The blade has 3 charges left. It deals 1d6 damage, or 1d10 with two hands. You must be attuned to it.', 'It can hold 3d4 sparks.'] },
      { name: 'Moon Foil', source: S, type: 'M', rarity: 'rare', weaponCategory: 'martial', dmg1: '1d8', dmgType: 'P', charges: 6, entries: ['You can cast {@spell light|XPHB} from the foil, to a point 120 feet away.', 'As an action, you can fling sparks at a creature within 40 feet of you. You shine until the start of your next turn.', 'Its charges are gone at dawn. While it shines you are a Fey, you fly as fast as you walk, and attacks you make with Dexterity have advantage.'] },
      { name: 'Star Stick', source: S, type: 'WD', rarity: 'rare', attachedSpells: ['moonstep'], entries: ['As a bonus action, you can use the stick to cast {@spell moonstep}.'] },
      { name: 'Hazy Phial', source: S, rarity: 'rare', wondrous: true, entries: ['A creature breathes the haze. It makes a Wisdom saving throw against the DC of whoever brewed it.'] },
      { name: 'Deep Bell', source: S, rarity: 'rare', wondrous: true, entries: ["The bell calms a storm. It can't be rung again until 7 days have passed."] },
      { name: 'Wisp Wand', source: S, type: 'WD', rarity: 'uncommon', attachedSpells: { daily: { 1: ['light'] } }, entries: ['You can cast {@spell light} at will, and {@spell daylight} once per day.'] },
    ],
    foundryItem: [
      {
        name: 'Quake Maul', source: S,
        activities: [
          { type: 'attack', activation: { type: 'action' } },
          { name: 'Quake', type: 'save', activation: { type: 'action' }, range: { value: '10', units: 'ft' }, save: { ability: ['dex'], dc: { calculation: '', formula: '14' } } },
          { name: 'Rubble', type: 'utility', activation: { type: '' } },
        ],
      },
      {
        name: 'Knotted Cord', source: S, system: { 'uses.max': '1', weight: { value: 5 } }, img: 'cord.webp',
        activities: [
          { name: 'Tie', type: 'check', activation: { type: 'action' }, check: { associated: ['slt'], dc: { formula: '10' } } },
          { name: 'Burst', type: 'check', activation: { type: 'action' }, check: { associated: ['ath'], dc: { formula: '20' } } },
        ],
      },
      {
        name: 'Moon Foil', source: S,
        activities: [{ type: 'cast', activation: { type: 'action' }, spell: { uuid: '@spell[Light|XPHB]' } }, { name: 'Call', type: 'summon', activation: { type: 'action' }, profiles: [{ uuid: '@creature[Moon Moth|TestBrew]', count: '1' }] }],
        effects: [{ foundryId: 'shine', name: 'Shine', changes: [{ key: 'system.attributes.ac.bonus', mode: 'add', value: '1' }], duration: { value: 10, units: 'minutes' } }],
      },
      { name: 'Swift Boots', source: S, activities: [{ type: 'cast', spell: { uuid: '@spell[Jump|PHB]' } }, { name: 'Dash', type: 'utility', activation: { type: 'bonus' }, effects: [{ foundryId: 'swift' }] }], effects: [{ foundryId: 'swift', name: 'Swift', description: 'Twice as fast.', transfer: true, changes: [{ key: 'system.attributes.movement.multiplier', mode: 'multiply', value: '2' }] }] },
    ],
  };
  const oil: CompendiumEntry[] = [
    { uuid: 'Compendium.dnd5e.items.Item.oil', name: 'Oil Flask', type: 'consumable', rules: '2014' },
    { uuid: 'Compendium.dnd5e.equipment24.Item.oil', name: 'Oil', type: 'consumable', rules: '2024' },
    { uuid: 'Compendium.dnd5e.spells.Item.light', name: 'Light', type: 'spell', level: 0 },
    { uuid: 'Compendium.dnd5e.spells.Item.daylight', name: 'Daylight', type: 'spell', level: 3 },
  ];
  const context = (compendium?: typeof oil) =>
    prepareIntake(items, {
      refs,
      exporter: (b) => exportForFoundry(b, { source: brewSource(b), rules: brewRules(b), packs: {}, world: { everySpell: true, ...(compendium ? { compendium } : {}) } }, { folders: false }) as unknown as ExportLike,
      ...(compendium ? { compendium } : {}),
    });
  const ctx = context(oil);
  const callOf = (c: typeof ctx) => planIntake(c, emptyIntakeState(), gateAll(c, { all: new Set(c.families.map((f) => f.id)) })).find((x) => x.kind === 'item')!;
  const check = (name: string, rec: Record<string, unknown>, c = ctx) => {
    const res = checkCall(c, callOf(c), `\`\`\`json\n${JSON.stringify({ records: [{ key: { prop: 'item', name, source: S }, verdict: 'change', why: 'x', ...rec }] })}\n\`\`\``);
    const r = res.records.find((x) => x.key.name === name)!;
    return { ...r, errs: r.errors.join('\n'), warns: r.warnings.join('\n'), after: res.dry.get(r.id)?.after.join('\n') ?? '' };
  };
  type Act = { foundryId?: string; name?: string; type: string; range?: object; activation?: object; spell?: { uuid?: string } };
  const doc = (name: string) => ctx.reading.byRecord.get(`item|${name}|testbrew`)!;
  const act = (name: string, called: string) =>
    Object.values((doc(name).data.system as { activities: Record<string, { _id: string; name?: string; type: string }> }).activities).find((a) => (a.name || a.type) === called)!._id;

  it('keeps every activity of theirs when one changes and another is added, each with its own id', () => {
    const r = check('Quake Maul', {
      sideData: 'keep',
      activities: [
        { quote: 'Each creature within 10 feet must succeed', foundryId: act('quake maul', 'Quake'), target: { affects: { type: 'creature' } } },
        { quote: 'Objects take 3d8 thunder damage.', type: 'damage', name: 'Objects', activation: { type: 'special' }, damage: { parts: [{ number: 3, denomination: 8, types: ['thunder'] }] } },
      ],
    });
    expect(r.errs).toBe('');
    const acts = r.side!.entry.activities as Act[];
    expect(new Set(acts.map((a) => a.foundryId)).size).toBe(4);
    expect(r.after.split('\n').filter((l) => /^  (attack|save|utility|damage)/.test(l))).toHaveLength(4);
    // Its feet stay feet (a range is "self" by default), and no action is added to one without.
    expect(acts.find((a) => a.name === 'Quake')?.range).toEqual({ value: '10', units: 'ft' });
    expect(acts.find((a) => a.name === 'Rubble')?.activation).toEqual({ type: '' });
  });

  it('turns an always-on effect of theirs into one an activity applies, keeping its text', () => {
    const r = check('Swift Boots', {
      sideData: 'keep',
      effects: [{ quote: 'double your speed until the end of your next turn', foundryId: 'swift', name: 'Swift', transfer: false, duration: { value: 1, expiry: 'sourceEnd' } }],
    });
    expect(r.errs).toBe('');
    expect(r.side!.entry.effects).toEqual([
      expect.objectContaining({ name: 'Swift', description: 'Twice as fast.', duration: { expiry: 'sourceEnd' } }),
    ]);
    expect((r.side!.entry.effects as object[])[0]).not.toHaveProperty('transfer');
    expect(r.after).not.toContain('(transfer)');
    expect(check('Swift Boots', { effects: [{ quote: 'double your speed', foundryId: 'swift', duration: { expiry: 'someday' } }] }).errs).toContain('expiry');
  });

  it('takes an end on a turn for a length of time, and the other way round', () => {
    const until = check('Moon Foil', { sideData: 'keep', effects: [{ quote: 'You shine until the start of your next turn.', foundryId: 'shine', duration: { expiry: 'sourceStart' } }] });
    expect(until.errs).toBe('');
    expect((until.side!.entry.effects as object[])[0]).toMatchObject({ duration: { expiry: 'sourceStart' } });
    const effect = (duration: object): RecordDoc => ({ pack: 'item', notes: [], data: { type: 'equipment', system: {}, effects: [{ _id: 'e'.repeat(16), name: 'Shine', duration }] } });
    const lost = (before: object, after: object, asked: object) =>
      lostParts(effect(before), effect(after), { ...until, proposed: { effects: [{ foundryId: 'e'.repeat(16), duration: asked }] } });
    const [turn, minutes] = [{ expiry: 'sourceStart' }, { value: 10, units: 'minutes' }];
    expect(lost(minutes, turn, turn)).toEqual([]);
    expect(lost(turn, minutes, minutes)).toEqual([]);
    // A length without its unit is still a loss.
    expect(lost(minutes, { value: 5 }, { value: 5 })).toEqual(['effect "Shine" lost its duration.units']);
  });

  it("writes a changed cast or summon back with the creator's own names, not the world's links", () => {
    const quote = 'You can cast light from the foil, to a point 120 feet away.';
    const r = check('Moon Foil', {
      sideData: 'keep',
      activities: [
        { quote, foundryId: act('moon foil', 'cast'), range: { value: '120', units: 'ft' } },
        { quote, foundryId: act('moon foil', 'Call'), activation: { type: 'bonus' } },
      ],
    });
    expect(r.errs).toBe('');
    const [cast, call] = r.side!.entry.activities as (Act & { profiles?: { uuid?: string }[] })[];
    expect(cast.spell?.uuid).toBe('@spell[Light|XPHB]');
    // A cast takes the spell's range unless it says it has its own.
    expect(cast.range).toMatchObject({ value: '120', units: 'ft', override: true });
    expect(call.profiles?.[0].uuid).toBe('@creature[Moon Moth|TestBrew]');
    // Another spell the reply names is the reply's.
    const other = check('Moon Foil', { sideData: 'keep', activities: [{ quote, foundryId: act('moon foil', 'cast'), spell: { uuid: '@spell[Daylight|XPHB]' } }] });
    expect((other.side!.entry.activities as Act[])[0].spell?.uuid).toBe('@spell[Daylight|XPHB]');
  });

  it('puts an override inside the fields it is for, and gives a weapon activity its own range', () => {
    const quote = 'you can fling sparks at a creature within 40 feet of you';
    const range = { value: '40', units: 'ft' };
    const fling = (name: string, extra: object, said = quote) =>
      (check(name, { sideData: 'keep', activities: [{ quote: said, type: 'utility', name: 'Fling', activation: { type: 'action' }, ...extra }] }).side!.entry.activities as Act[]).find((a) => a.name === 'Fling')!;
    expect(fling('Moon Foil', { range }).range).toEqual({ ...range, override: true });
    expect(fling('Moon Foil', { range: { ...range, override: false } }).range).toEqual({ ...range, override: false });
    const whole = fling('Moon Foil', { range, override: true });
    expect(whole).not.toHaveProperty('override');
    expect(whole).toMatchObject({ activation: { override: true }, range: { override: true } });
    // An item with no range of its own has nothing to stand in for it.
    expect(fling('Spark Ring', { range }, 'you can lash out with a melee attack').range).toEqual(range);
  });

  it('takes uses that are lost at a time, and warns of a negative recovery', () => {
    const fade = (recovery: object) => check('Moon Foil', { sideData: 'keep', system: { uses: { max: '6', recovery: [recovery] } } });
    expect(fade({ period: 'dawn', type: 'loseAll' })).toMatchObject({ errs: '', warns: '' });
    expect(fade({ period: 'dawn', type: 'formula', formula: '-6' }).warns).toContain('loseAll');
    expect(fade({ period: 'lr', type: 'formula', formula: '-1' }).warns).toBe('');
    expect(fade({ period: 'dawn', type: 'loseSome' }).errs).toContain('loseSome');
  });

  it("takes a creature type, an ability's attacks and the walking speed", () => {
    const shine = (type: string) =>
      check('Moon Foil', {
        sideData: 'keep',
        activities: [{ quote: 'you fly as fast as you walk', type: 'utility', name: 'Glide', activation: { type: 'special' }, roll: { formula: 'floor(@attributes.movement.speed / 5)' } }],
        effects: [{
          quote: 'While it shines you are a Fey, you fly as fast as you walk, and attacks you make with Dexterity have advantage.', foundryId: 'fey', name: 'Moonlit', transfer: true,
          changes: [{ key: 'system.details.type.value', mode: 'override', value: type }, { key: 'system.attributes.movement.speeds.fly', mode: 'upgrade', value: '@attributes.movement.speed' }, { key: 'system.abilities.dex.attack.roll.mode', mode: 'add', value: '1' }],
        }],
      }).errs;
    expect(shine('fey')).toBe('');
    expect(shine('moonfolk')).toContain('"moonfolk"');
    const text = promptForCall(ctx, callOf(ctx)).text;
    for (const said of ['"loseAll"', '@attributes.movement.speed', 'system.details.type.value', 'system.abilities.<abl>.attack.roll.mode']) expect(text).toContain(said);
  });

  it("asks whose numbers an effect's value takes, and refuses the item's in one that is always on", () => {
    const lend = (value: string, over: object = {}, replacement?: string) =>
      check('Moon Foil', {
        sideData: 'keep',
        activities: [{ quote: 'you fly as fast as you walk', type: 'utility', name: 'Glide', activation: { type: 'special' }, ...('transfer' in over ? {} : { effects: [{ foundryId: 'glide' }] }) }],
        effects: [{ quote: 'you fly as fast as you walk', foundryId: 'glide', name: 'Glide', changes: [{ key: 'system.attributes.ac.bonus', mode: 'add', value, ...(replacement ? { replacement } : {}) }], ...over }],
      });
    expect(lend('@prof').errs).toContain('say whose @prof it is');
    expect(lend('2').errs).toBe('');
    const theirs = lend('@prof', {}, 'origin');
    expect(theirs.errs).toBe('');
    expect(theirs.after).toContain("@prof (the origin's)");
    expect(lend('@prof', {}, 'user').errs).toContain('"user"');
    expect(lend('@item.uses.max').errs).toContain('add "replacement": "origin"');
    expect(lend('@item.uses.max', {}, 'origin').errs).toBe('');
    // Worn: the wearer's numbers, and none of the item's.
    expect(lend('@prof', { transfer: true }).errs).toBe('');
    expect(lend('@item.uses.max', { transfer: true }).errs).toContain("doesn't know its item");
  });

  it('casts a spell the world may lack, and refuses a plain button beside the cast', () => {
    const [cast] = Object.values((doc('star stick').data.system as { activities: Record<string, { _id: string; type: string; spell: object }> }).activities);
    expect(cast).toMatchObject({ type: 'cast', spell: { uuid: '@spell[moonstep]' } });
    const quote = 'As a bonus action, you can use the stick to cast moonstep.';
    const plain = check('Star Stick', { activities: [{ quote, type: 'utility', name: 'Moonstep (no charges)', activation: { type: 'bonus' } }] });
    expect(plain.errs).toContain(`cast ${cast._id} is already the button for moonstep`);
    const timed = check('Star Stick', { activities: [{ quote, foundryId: cast._id, activation: { type: 'bonus' } }] });
    expect(timed.errs).toBe('');
    // Kept by its tag, so the send finds it in the world the book goes to.
    expect(timed.side!.entry.activities).toMatchObject([{ type: 'cast', activation: { type: 'bonus', override: true }, spell: { uuid: '@spell[moonstep]' } }]);
  });

  it('says what a merge would lose, unless the reply changes it', () => {
    const d = (activities: Record<string, object>, effects: object[] = []): RecordDoc => ({ pack: 'item', notes: [], data: { type: 'equipment', system: { activities, uses: { max: '3' }, properties: ['mgc'] }, effects } });
    const quake = { _id: 'a'.repeat(16), type: 'save', name: 'Quake', range: { value: '10', units: 'ft' } };
    const before = d({ a: quake }, [{ _id: 'e'.repeat(16), name: 'Aglow', system: { changes: [] } }]);
    const r = { ...check('Tin Lantern', {}), proposed: {} };
    expect(lostParts(before, before, r)).toEqual([]);
    expect(lostParts(before, d({ a: { ...quake, range: { units: 'self' } } }), r)).toEqual(['activity "Quake" lost its range.value', 'activity "Quake" lost its range.units', 'effect "Aglow" is gone']);
    const asked = { ...r, proposed: { activities: [{ foundryId: quake._id, range: { value: '', units: 'self' } }], effects: [{ foundryId: 'e'.repeat(16), drop: true }] } };
    expect(lostParts(before, d({ a: { ...quake, range: { units: 'self' } } }), asked)).toEqual([]);
    expect(lostParts(before, d({}), r)[0]).toBe('activity "Quake" is gone');
    // Advancements come from the record's fields: a corrected field changes them (a free casting taken back).
    const grants = (spell: object): RecordDoc => ({ pack: 'feat', notes: [], data: { type: 'feat', system: { advancement: { g: { type: 'ItemGrant', configuration: { spell } } } }, effects: [] } });
    const [free, plain] = [grants({ uses: { max: '1', per: 'lr' } }), grants({ uses: { max: '', per: '' } })];
    expect(lostParts(free, plain, r)).toHaveLength(2);
    const native = [{ field: 'additionalSpells', value: [{ prepared: { _: ['moonstep'] } }], quote: 'x' }];
    expect(lostParts(free, plain, { ...r, native })).toEqual([]);
    // So do a species' senses (one that counts only at times is taken off the sheet).
    const species = (blindsight?: number): RecordDoc => ({ pack: 'race', notes: [], data: { type: 'race', system: { senses: { ranges: { darkvision: 60, ...(blindsight && { blindsight }) } } }, effects: [] } });
    expect(lostParts(species(10), species(), r)).toEqual(['it lost its senses.ranges.blindsight']);
    expect(lostParts(species(10), species(), { ...r, native: [{ field: 'blindsight', value: [], quote: 'x' }] })).toEqual([]);
  });

  it("keeps a potion's own Use when a reply adds what comes later", () => {
    const r = check('Sour Draught', {
      system: { uses: { autoDestroy: false } },
      activities: [{ quote: 'An hour later you take 1d6 poison damage.', type: 'damage', name: 'Aftertaste', activation: { type: 'special' }, damage: { parts: [{ number: 1, denomination: 6, types: ['poison'] }] } }],
    });
    expect(r.errs).toBe('');
    expect(r.after).toContain('utility "Use"');
    expect(r.after).toContain('damage "Aftertaste"');
  });

  it('takes light, skill, tool and attack advantage keys', () => {
    const changes = [['token.light.bright', '20'], ['token.light.dim', '40'], ['system.skills.prf.value', '1'], ['system.tools.flute.value', '1'], ['system.rolls.attack.mode', '1'], ['system.rolls.attack.mwak.mode', '1']];
    const r = check('Tin Lantern', {
      effects: [{ quote: 'It sheds bright light in a 20-foot radius', foundryId: 'lit', name: 'Lit', transfer: true, changes: changes.map(([key, value]) => ({ key, mode: 'upgrade', value })) }],
    });
    expect(r.errs).toBe('');
  });

  it("checks a material against the book's and the world's items, and shows the ones a text could spend", () => {
    const lamp = (target: string) => ({ type: 'equipment', activities: [{ quote: 'It burns for 6 hours on a flask of oil.', type: 'utility', activation: { type: 'action' }, consumption: { targets: [{ type: 'material', value: '1', target }] } }] });
    expect(check('Tin Lantern', lamp('oil-flask')).errs).toBe('');
    expect(check('Tin Lantern', lamp('oil')).errs).toContain('there is oil-flask');
    // Without the world's list it can only warn.
    const alone = check('Tin Lantern', lamp('oil'), context());
    expect(alone.errs).toBe('');
    expect(alone.warns).toContain('no item of the book');
    // dnd5e's own supplies are known either way.
    const app = context();
    expect(check('Tin Lantern', lamp('oil-flask'), app).warns).not.toContain('no item of');
    expect(promptForCall(app, callOf(app)).text).toContain('items its text could spend (a "material" target): oil-flask (Oil Flask)\n');
    expect(promptForCall(ctx, callOf(ctx)).text).toContain('items its text could spend (a "material" target): oil-flask (Oil Flask)\n');
  });

  it("leaves what a world lacks out of the converter's notes", () => {
    const [call, record] = [callOf(ctx), 'item|star stick|testbrew'];
    const doc = ctx.reading.byRecord.get(record)!;
    const reading = { ...ctx.reading, byRecord: new Map(ctx.reading.byRecord).set(record, { ...doc, notes: ["common clothes isn't in the world's compendia", '"odd bag" isn\'t an item'] }) };
    const text = promptForCall({ ...ctx, reading }, call).text;
    expect(text).toContain('odd bag');
    expect(text).not.toContain('common clothes');
  });

  it("gives the definitions of the book's conditions the records name, which a reply may quote", () => {
    const text = promptForCall(ctx, callOf(ctx)).text;
    expect(text).toContain('Jolted: A jolted creature takes 1d4 lightning damage at the start of its turn. It is numbed.');
    // The one its definition names too.
    expect(text).toContain('Numbed: A numbed creature drops what it holds.');
    expect(text).not.toContain('Nobody names this one');
    const r = check('Spark Ring', { effects: [{ quote: 'A jolted creature takes 1d4 lightning damage', foundryId: 'jolted', name: 'Jolted' }] });
    expect(r.errs).toBe('');
  });

  it("gives the text of the book's rewards the records name, with when it belongs on the record", () => {
    const egg = { name: 'Gilt Egg', source: 'TestBrew', rarity: 'rare', wondrous: true, entries: ['Whoever sells it suffers the {@reward Gilt Curse|TestBrew}.'] };
    const reward = [
      { name: 'Gilt Curse', source: 'TestBrew', type: 'Curse', entries: ['A cursed creature has disadvantage on Stealth checks.'] },
      { name: 'Unnamed Boon', source: 'TestBrew', type: 'Boon', entries: ['No record names this one.'] },
    ];
    const own = prepareIntake({ ...items, item: [egg], reward }, { exporter, refs });
    const text = promptForCall(own, callOf(own)).text;
    expect(text).toContain('Gilt Curse (Curse): A cursed creature has disadvantage on Stealth checks.');
    expect(text).toContain('as a cursed item its curse');
    expect(text).not.toContain('No record names this one');
  });

  it("knows the book's conditions by their bare name, not the word in another sense", () => {
    const names = (text: string) => namedConditions({ entries: [text] }, items).map((c) => c.name);
    expect(names('It has the Smoking condition while bound.')).toEqual(['Smoking']);
    expect(names('On a hit the target is smoking until its next turn.')).toEqual(['Smoking']);
    expect(names('Each ally gains Jolted.')).toEqual(['Jolted', 'Numbed']);
    expect(names('Smoking a pipe near it is unwise.')).toEqual([]);
  });

  it('keeps what a reply does not drop when their side data is removed, with the rest of what they set', () => {
    const bind = { quote: 'You can bind a creature.', type: 'utility', name: 'Bind', activation: { type: 'action' } };
    const r = check('Knotted Cord', { sideData: 'remove', activities: [{ quote: 'you can tie a knot', foundryId: act('knotted cord', 'Tie'), range: { units: 'touch' } }, bind] });
    expect(r.errs).toBe('');
    expect((r.side!.entry.activities as Act[]).map((a) => a.name)).toEqual(['Tie', 'Burst', 'Bind']);
    expect(r.side!.entry).toMatchObject({ img: 'cord.webp', system: { uses: { max: '1' }, weight: { value: 5 } } });
    // Dropped ones go; and with nothing else said, theirs goes whole.
    const dropped = check('Knotted Cord', { sideData: 'remove', activities: [{ foundryId: act('knotted cord', 'Burst'), drop: true }, bind] });
    expect(dropped.errs).toBe('');
    expect((dropped.side!.entry.activities as Act[]).map((a) => a.name)).toEqual(['Tie', 'Bind']);
    expect(check('Knotted Cord', { sideData: 'remove' })).toMatchObject({ verdict: 'change', errs: '' });
  });

  it('adds to their activities without moving the ids of theirs, and keeps their system fields', () => {
    const ids = [act('knotted cord', 'Tie'), act('knotted cord', 'Burst')];
    const add = (name: string) => ({ quote: 'You can bind a creature.', type: 'check', name, activation: { type: 'action' }, check: { associated: ['ath'], dc: { formula: '20' } } });
    const r = check('Knotted Cord', { sideData: 'keep', system: { uses: { max: '2' } }, activities: [add('Bind'), add('Hold')] });
    expect(r.errs).toBe('');
    expect((r.side!.entry.activities as Act[]).map((a) => a.foundryId).slice(0, 2)).toEqual(ids);
    expect(r.side!.entry.system).toEqual({ uses: { max: '2' }, weight: { value: 5 } });
  });

  it('starts an item with charges gone, fills it with a roll, and writes a two-handed die and attunement', () => {
    const r = check('Tally Blade', {
      system: { uses: { max: '9', spent: 6 }, damage: { base: { number: 1, denomination: 6, types: ['slashing'] }, versatile: { number: 1, denomination: 10, types: ['slashing'] } }, attunement: 'required' },
      activities: [{ quote: 'It can hold 3d4 sparks.', type: 'utility', name: 'Count', activation: { type: 'special' }, consumption: { targets: [{ type: 'itemUses', value: '-3d4' }] } }],
    });
    expect(r.errs).toBe('');
    expect(check('Tally Blade', { system: { uses: { max: '9', spent: 12 } } }).errs).toContain('12 spent of 9');
    expect(check('Tally Blade', { system: { uses: { spent: '3d4' } } }).errs).toContain("isn't a whole number");
    expect(check('Tally Blade', { system: { attunement: 'yes' } }).errs).toContain('attunement');
  });

  it('takes a kit by its key for a check, and no other word', () => {
    const roll = (tool: string) => check('Spark Ring', { activities: [{ quote: 'you can lash out with a melee attack', type: 'check', activation: { type: 'action' }, check: { associated: [tool], ability: 'cha' } }] }).errs;
    expect(roll('disg')).toBe('');
    expect(roll('disguise')).toContain('"disguise"');
  });

  it("names the attached spells the creator's side data doesn't cast", () => {
    expect(promptForCall(ctx, callOf(ctx)).text).toContain("attached spells the creator's side data doesn't cast: longstrider");
  });

  it("reads the casts the world's spells allow, corrects one by its id, and adds another beside it", () => {
    const quote = 'You can cast light at will, and daylight once per day.';
    const light = act('wisp wand', 'cast');
    const r = check('Wisp Wand', {
      activities: [
        { quote, foundryId: light, uses: { max: '', recovery: [] }, consumption: { targets: [] } },
        { quote, type: 'cast', activation: { type: 'action' }, spell: { uuid: '@spell[Daylight|PHB]' }, uses: { max: '1', recovery: [{ period: 'day', type: 'recoverAll' }] } },
      ],
    });
    expect(r.errs).toBe('');
    expect(r.after.match(/^  cast .*casts light\b/gm)).toHaveLength(1);
    expect(r.after.match(/^  cast .*casts daylight.*uses 1/gm)).toHaveLength(1);
    expect(r.after).not.toMatch(/casts light.*uses 1/);
  });

  it("shows a weapon's damage, and takes its dice as another type", () => {
    expect(readingOf(doc('quake maul'), new Map()).damage).toEqual({ base: { number: 2, denomination: 6, types: ['bludgeoning'] } });
    const r = check('Quake Maul', {
      sideData: 'keep',
      activities: [{ quote: 'A curse lets the maul strike as cold.', type: 'attack', name: 'Cold Strike', activation: { type: 'action' }, attack: { type: { value: 'melee', classification: 'weapon' } }, damage: { includeBase: false, critical: { bonus: '6' }, parts: [{ number: 2, denomination: 6, types: ['cold'] }] } }],
    });
    expect(r.errs).toBe('');
  });

  it("wants the user's own DC, marked assumed, for a save the text gives none", () => {
    const quote = 'You can force a creature to make a Constitution saving throw.';
    const save = (dc?: object, assumed = false) =>
      check('Spark Ring', {
        activities: [{ quote, type: 'save', activation: { type: 'action' }, save: { ability: ['con'], ...(dc ? { dc } : {}) } }],
        leftOut: [{ quote, reason: 'the text gives no DC', ...(assumed ? { assumed } : {}) }],
      });
    expect(save().errs).toContain("write the user's own");
    expect(save({ calculation: '', formula: '15' }).errs).toContain('the text gives no DC 15');
    const own = save({ calculation: 'spellcasting' }, true);
    expect(own).toMatchObject({ errs: '', warns: '' });
    expect(own.flags).toEqual(['assumed-rule']);
    expect(save({ calculation: 'spellcasting' }).warns).toContain('"assumed": true');
  });

  it("refuses a blank DC where the text only names one, and takes the user's own, marked assumed", () => {
    const quote = 'It makes a Wisdom saving throw against the DC of whoever brewed it.';
    const save = (dc: object, assumed: boolean) =>
      check('Hazy Phial', {
        activities: [{ quote, type: 'save', activation: { type: 'special' }, save: { ability: ['wis'], dc } }],
        leftOut: [{ quote, reason: "the brewer's DC; this is the user's own", ...(assumed ? { assumed } : {}) }],
      });
    const blank = save({}, false).errs;
    expect(blank).toContain("the user's own");
    expect(blank).toContain('which DC the text meant');
    expect(save({ calculation: 'spellcasting' }, true)).toMatchObject({ errs: '', flags: ['assumed-rule'] });
  });

  it('warns of uses nothing brings back, unless the wait is one dnd5e has no recovery for', () => {
    const uses = { system: { uses: { max: '1' } } };
    expect(check('Spark Ring', uses).warns).toContain('no recovery');
    expect(check('Deep Bell', uses).warns).not.toContain('no recovery');
  });

  it("warns that an item that isn't a weapon adds no proficiency bonus", () => {
    const attack = (bonus: string) =>
      check('Spark Ring', { activities: [{ quote: 'you can lash out with a melee attack', type: 'attack', activation: { type: 'action' }, attack: { bonus, type: { value: 'melee', classification: 'weapon' } }, damage: { parts: [{ number: 1, denomination: 8, types: ['lightning'] }] } }] });
    expect(attack('').warns).toContain('adds no proficiency bonus');
    expect(attack('@prof').warns).not.toContain('adds no proficiency bonus');
  });
});

describe("an item's text, which no code reads", () => {
  const S = 'TestBrew';
  const items = {
    _meta: brew._meta,
    item: [
      { name: 'Ash Horn', source: S, rarity: 'rare', wondrous: true, light: [{ bright: 10, dim: 20 }], entries: ['The horn always sheds bright light in a 10-foot radius. As an action, you can blow it to deal {@damage 3d6} fire damage to a creature.'] },
      { name: 'Ember Tonic', source: S, rarity: 'common', type: 'P', entries: ['When you drink this tonic, you regain {@dice 2d4 + 2} hit points.'] },
      { name: 'Plain Cup', source: S, rarity: 'none', type: 'G' },
    ],
  };
  const ctx = prepareIntake(items, { exporter, refs });
  const gated = [...gateAll(ctx).values()].flat();
  const call = planIntake(ctx, emptyIntakeState(), gateAll(ctx, { all: new Set(ctx.families.map((f) => f.id)) }))[0];
  const data = (name: string) => ctx.reading.byRecord.get(`item|${name}|testbrew`)!.data;
  const check = (name: string, rec: Record<string, unknown>) => {
    const res = checkCall(ctx, call, `\`\`\`json\n${JSON.stringify({ records: [{ key: { prop: 'item', name, source: S }, verdict: 'change', why: 'x', ...rec }] })}\n\`\`\``);
    const r = res.records.find((x) => x.key.name === name)!;
    return { ...r, after: res.dry.get(r.id)?.after.join('\n') ?? '' };
  };

  it('is a gap of its own, which the prompt says once and lists nowhere', () => {
    expect(gated.map((g) => g.record.key.name)).toEqual(['Ash Horn', 'Ember Tonic']);
    expect(gated.every((g) => g.reasons.includes('gap') && g.gaps.length === 1)).toBe(true);
    const text = promptForCall(ctx, call).text;
    expect(text).toContain('picked because: nobody has read its text yet');
    expect(text).not.toContain("converter's gaps:");
    expect(text).toContain('It read nothing in the text');
  });

  it("turns on the light the converter left off, by its id", () => {
    const [light] = data('ash horn').effects as { _id: string; disabled: boolean }[];
    expect(light.disabled).toBe(true);
    const r = check('Ash Horn', { effects: [{ quote: 'The horn always sheds bright light in a 10-foot radius.', foundryId: light._id, disabled: false }] });
    expect(r.errors).toEqual([]);
    expect(r.side!.entry.effects).toMatchObject([{ foundryId: light._id, transfer: true }]);
    expect((r.side!.entry.effects as object[])[0]).not.toHaveProperty('disabled');
  });

  it('puts the right activity in place of the plain "Use"', () => {
    const [use] = Object.keys((data('ember tonic').system as { activities: object }).activities);
    const r = check('Ember Tonic', {
      activities: [
        { foundryId: use, drop: true },
        { quote: 'When you drink this tonic, you regain 2d4 + 2 hit points.', type: 'heal', activation: { type: 'bonus' }, consumption: { targets: [{ type: 'itemUses', value: '1' }] }, healing: { number: 2, denomination: 4, bonus: '2', types: ['healing'] } },
      ],
    });
    expect(r.errors).toEqual([]);
    expect(r.after).toMatch(/^ {2}heal/m);
    expect(r.after).not.toMatch(/^ {2}utility/m);
  });
});

describe('items: bundles, sizes and tags the creator worded', () => {
  const items = {
    _meta: brew._meta,
    item: [
      {
        name: 'Tar Flask', source: 'TestBrew', wondrous: true, rarity: 'common',
        entries: ['Each creature within 5 feet makes a {@dc 13} Dexterity save, taking {@dice 3d6} fire damage. On a successful save the damage is halved.', 'There is a {@chance 10|10 percent} chance that {@creature ember imp|TestBrew|a small imp} appears.', 'The flask deals {@damage 1d10} cold damage, or {@damage 3d10} cold damage to a giant.'],
      },
      { name: 'Barbed Arrows (20)', source: 'TestBrew', type: 'A', rarity: 'none', weight: 1, value: 100, packContents: [{ item: 'barbed arrow|TestBrew', quantity: 20 }], entries: ['Ammunition for a bow.'] },
      { name: 'Giant Belt', source: 'TestBrew', wondrous: true, rarity: 'rare', entries: ['While you wear this belt, you are one size larger.'] },
    ],
  };
  const c = prepareIntake(items, { exporter, refs });
  const call = planIntake(c, emptyIntakeState(), gateAll(c, { all: new Set(c.families.map((f) => f.id)) }))[0];
  const check = (name: string, rec: Record<string, unknown>) =>
    checkCall(c, call, `\`\`\`json\n${JSON.stringify({
      records: items.item.map((i) => ({
        key: { prop: 'item', name: i.name, source: i.source },
        ...(i.name === name ? { verdict: 'change', why: 'x', ...rec } : { verdict: 'keep' }),
      })),
    })}\n\`\`\``).records.find((r) => r.key.name === name)!;
  const save = (over: Record<string, unknown> = {}) => ({
    quote: 'Each creature within 5 feet makes a DC 13 Dexterity save', type: 'save', activation: { type: 'action' },
    save: { ability: ['dex'], dc: { calculation: '', formula: '13' } },
    damage: { onSave: 'half', parts: [{ number: 3, denomination: 6, types: ['fire'] }] }, ...over,
  });

  it('takes "halved" as half', () => {
    expect(check('Tar Flask', { activities: [save()] }).errors).toEqual([]);
  });
  it('takes a tag quoted as it reads, or by the name it links to', () => {
    for (const quote of ['There is a 10 percent chance that a small imp appears', 'chance that ember imp appears'])
      expect(check('Tar Flask', { activities: [save()], leftOut: [{ quote, reason: 'The GM rolls it.' }] }).errors).toEqual([]);
    const wrong = { quote: 'There is a 20 percent chance that a small imp appears', reason: 'x' };
    expect(check('Tar Flask', { activities: [save(wrong)] }).errors.join()).toContain('20 percent');
    // In a note about what was left out it changes nothing.
    expect(check('Tar Flask', { activities: [save()], leftOut: [wrong] })).toMatchObject({ errors: [], warnings: [expect.stringContaining('20 percent')] });
  });
  it('takes the difference between two amounts of the text, with a warning, and no other dice', () => {
    const extra = (number: number) => check('Tar Flask', { activities: [{ quote: 'or 3d10 cold damage to a giant', type: 'damage', activation: { type: 'special' }, damage: { parts: [{ number, denomination: 10, types: ['cold'] }] } }] });
    expect(extra(2).errors).toEqual([]);
    expect(extra(2).warnings.join()).toContain('difference between two amounts');
    expect(extra(4).errors.join()).toContain("4d10 isn't in the record's text");
  });
  it("tells the model how many a bundle holds, and takes only dnd5e's kinds of ammunition", () => {
    const prompt = promptForCall(c, call).text;
    expect(prompt).toContain('"quantity":20');
    expect(prompt).toContain('ammo arrow crossbowBolt');
    expect(check('Barbed Arrows (20)', { system: { type: { value: 'ammo', subtype: 'arrow' } } }).errors).toEqual([]);
    expect(check('Barbed Arrows (20)', { system: { type: { value: 'ammo', subtype: 'arrows' } } }).errors.join()).toContain('ammunition subtype');
  });
  it('takes a size as steps to add or a size to set, not one as the other', () => {
    const size = (mode: string, value: string) =>
      check('Giant Belt', { effects: [{ quote: 'you are one size larger', foundryId: 'big', name: 'Larger', transfer: true, changes: [{ key: 'system.traits.size', mode, value }] }] }).errors.join();
    expect(size('add', '1')).toBe('');
    expect(size('override', 'lg')).toBe('');
    expect(size('add', 'lg')).toContain('how many sizes larger');
    expect(size('override', '1')).toContain('isn\'t one of dnd5e');
  });
});

describe('items: dice in words, levels, and whose Foundry data wins', () => {
  const spellId = 'Compendium.dnd5e.spells24.Item.abcdefghijklmnop';
  const items = {
    _meta: brew._meta,
    spell: brew.spell,
    item: [
      { name: 'Storm Cloak', source: 'TestBrew', wondrous: true, rarity: 'rare', entries: ['A creature that touches you takes {@damage 2d8} lightning damage, or double that if it is wet.'] },
      { name: 'Chain of Friends', source: 'TestBrew', wondrous: true, rarity: 'rare', entries: ['You deal an extra {@dice 1d4} cold damage, a {@dice d6} with two friends, a {@dice d8} with three, and so on, to a maximum of {@dice d12}.'] },
      { name: 'Hide Mantle', source: 'TestBrew', wondrous: true, rarity: 'rare', entries: ['Your AC equals 14 + your Dexterity modifier.', 'When you take it off, you gain 1 level of {@condition exhaustion}.'] },
      {
        name: 'Bargain Coin', source: 'TestBrew', wondrous: true, rarity: 'rare', entries: ['Each creature within 10 feet makes a {@dc 14} Charisma save or is {@condition charmed}.'],
        foundryActivities: [{ foundryId: 'bargainsavexxxxx', name: 'Bargain', type: 'save', save: { ability: ['cha'], dc: { calculation: '', formula: '' } } }, { foundryId: 'bargaintalkxxxxx', name: 'Talk', type: 'utility' }],
      },
      { name: 'Lash Wand', source: 'TestBrew', type: 'WD', rarity: 'rare', charges: 3, attachedSpells: { charges: { 1: ['ember lash|TestBrew'], 2: ['mage armor'] } }, entries: ['You can cast ember lash or mage armor from it.'] },
    ],
  };
  const compendium = [{ uuid: spellId, name: 'Mage Armor', type: 'spell', level: 1, packageType: 'system' }] as CompendiumEntry[];
  const withWorld = (b: Record<string, unknown>) => exportForFoundry(b, { source: brewSource(b), rules: brewRules(b), packs: {}, world: { everySpell: true, compendium } }, { folders: false }) as unknown as ExportLike;
  const c = prepareIntake(items, { exporter: withWorld, refs, compendium });
  const calls = planIntake(c, emptyIntakeState(), gateAll(c, { all: new Set(c.families.filter((f) => f.kind === 'item').map((f) => f.id)) }));
  const call = calls.find((x) => x.records.length === items.item.length)!;
  const check = (name: string, rec: Record<string, unknown>) =>
    checkCall(c, call, `\`\`\`json\n${JSON.stringify({
      records: items.item.map((i) => ({
        key: { prop: 'item', name: i.name, source: i.source },
        ...(i.name === name ? { verdict: 'change', why: 'x', ...rec } : { verdict: 'keep', ...('foundryActivities' in i ? { sideData: 'keep' } : {}) }),
      })),
    })}\n\`\`\``).records.find((r) => r.key.name === name)!;
  const hit = (quote: string, number: number, denomination: number, type: string) => ({ quote, name: `${number}d${denomination}`, type: 'damage', activation: { type: 'special' }, damage: { parts: [{ number, denomination, types: [type] }] } });

  it('takes a doubled amount beside the amount itself, and not alone', () => {
    const cold = (n: number) => hit('takes 2d8 lightning damage, or double that if it is wet', n, 8, 'lightning');
    expect(check('Storm Cloak', { activities: [cold(2), cold(4)] }).errors).toEqual([]);
    expect(check('Storm Cloak', { activities: [cold(4)] }).errors.join()).toContain("4d8 isn't in the record's text");
    expect(check('Storm Cloak', { activities: [cold(2), cold(3)] }).errors.join()).toContain("3d8 isn't in the record's text");
  });
  it('takes a die the text steps over ("and so on"), and none past its ends', () => {
    const step = (d: number) => check('Chain of Friends', { activities: [hit('and so on, to a maximum of d12', 1, d, 'cold')] }).errors.join();
    expect(step(10)).toBe('');
    expect(step(20)).toContain("1d20 isn't in the record's text");
  });
  it('reads an Armor Class formula written as a string of JSON', () => {
    const r = check('Hide Mantle', { effects: [{ quote: 'Your AC equals 14 + your Dexterity modifier', foundryId: 'mantle', name: 'Mantle', transfer: true, changes: [{ key: 'system.attributes.ac.formulas', mode: 'add', value: '{"formula": "14 + @abilities.dex.mod"}' }] }] });
    expect(r.errors).toEqual([]);
    expect(JSON.stringify(r.side)).toContain('"value":{"formula":"14 + @abilities.dex.mod"}');
  });
  it('refuses exhaustion as a status, which gives no level, and does not offer it', () => {
    const r = check('Hide Mantle', { effects: [{ quote: 'you gain 1 level of exhaustion', foundryId: 'tired', name: 'Tired', statuses: ['exhaustion'] }], activities: [{ quote: 'When you take it off', type: 'utility', activation: { type: 'special' }, effects: [{ foundryId: 'tired' }] }] });
    expect(r.errors.join()).toContain('gives no level');
    expect(/status: ([^.]*)\./.exec(promptForCall(c, call).text)![1]).not.toContain('exhaustion');
  });
  it('refuses a DC or a distance the text does not have, and takes one in words or worked out from another', () => {
    const save = (formula: string, size = '10') => ({ quote: 'Each creature within 10 feet makes a DC 14 Charisma save', name: `DC ${formula}`, type: 'save', activation: { type: 'action' }, save: { ability: ['cha'], dc: { calculation: '', formula } }, target: { template: { type: 'radius', size } } });
    const errs = (...activities: object[]) => check('Bargain Coin', { sideData: 'keep', activities }).errors.join();
    expect(errs(save('14'))).toBe('');
    expect(errs(save('16'))).toContain("DC 16 isn't in the record's text");
    expect(errs(save('14', '20'))).toContain("area: 20 isn't in the record's text");
    // "10 feet" as a diameter, and a second DC beside the text's own.
    expect(errs(save('14', '5'))).toBe('');
    expect(errs(save('14'), save('19'))).toBe('');
  });
  it("lands a change to the creator's own button, whose fields are on the record itself", () => {
    const r = check('Bargain Coin', { sideData: 'keep', activities: [{ quote: 'makes a DC 14 Charisma save', foundryId: 'bargainsavexxxxx', save: { dc: { calculation: '', formula: '14' } } }] });
    expect(r.errors).toEqual([]);
    const before = structuredClone(items);
    const { brew: out } = applyIntakeOverlay(items, withAccepted(emptyOverlay(), [overlayRecord(r, { hash: '', call: '', dnd5e: refs.dnd5e, at: '' })]));
    expect(items).toEqual(before);
    const acts = Object.values(readExport(withWorld(out)).byRecord.size ? (withWorld(out).packs.flatMap((p) => p.documents).find((d) => d.name === 'Bargain Coin')!.data.system as { activities: Record<string, { name: string; save?: { dc: { formula: string } } }> }).activities : {});
    expect(acts.map((a) => a.name)).toEqual(['Bargain', 'Talk']);
    expect(acts[0].save!.dc.formula).toBe('14');
    // What the creator changes there afterwards is theirs to keep.
    const edited = structuredClone(items) as { item: { name: string; foundryActivities?: { save?: { dc: { formula: string } } }[] }[] };
    edited.item.find((i) => i.name === 'Bargain Coin')!.foundryActivities![0].save!.dc.formula = '17';
    const kept = withWorld(applyIntakeOverlay(edited, withAccepted(emptyOverlay(), [overlayRecord(r, { hash: '', call: '', dnd5e: refs.dnd5e, at: '' })])).brew);
    expect(JSON.stringify(kept.packs.flatMap((p) => p.documents).find((d) => d.name === 'Bargain Coin'))).toContain('"formula":"17"');
  });
  it('names the spells an item casts, for the model and for the second read', () => {
    const text = promptForCall(c, call).text;
    expect(text).toContain(`{"name":"Mage Armor","uuid":"${spellId}"`);
    expect(text).toContain(`{"name":"Ember Lash","uuid":"this book's own spell, linked when it is sent"`);
    const files = { state: emptyIntakeState(), calls: [], results: {}, replied: [], overlay: emptyOverlay() };
    const wand = JSON.stringify(finishedDocuments(c, files as unknown as Parameters<typeof finishedDocuments>[1]).get('item|lash wand|testbrew'));
    expect(wand).toContain('"name":"Mage Armor"');
    expect(wand).toContain('"name":"Ember Lash"');
    expect(wand).not.toContain('unlinked');
  });
});

describe('text helpers', () => {
  it('shows tags as the site does', () => {
    expect(untag('{@dc 15} and {@damage 2d6} and {@creature hound|TestBrew|hounds}')).toBe('DC 15 and 2d6 and hounds');
    expect(untag('a {@adventure level of strain|TestBrew|12}')).toBe('a level of strain');
    expect(untag('{@subclassFeature Deep Strike|Fighter|PHB|Miner|TestBrew|3}s and {@classFeature Second Wind|Fighter|PHB|1|PHB|a breather}')).toBe('Deep Strikes and a breather');
    expect(untag('on a{@dc 18} save')).toBe('on a DC 18 save');
    expect(untag('{@hit +9} to hit, {@h 60} damage')).toBe('+9 to hit, Hit: 60 damage');
    expect(untag('{@quickref Cover||3||total cover}')).toBe('total cover');
    // A roll's third part is its name in the chat, not what the page shows.
    expect(untag('takes {@damage 4d4||Bursting Rocket} thunder damage')).toBe('takes 4d4 thunder damage');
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
  it('takes a quote that differs by a word of the same meaning, never by one that changes the rule', () => {
    const text = loose("On a success, you can't use this property again until you finish a {@variantrule Short Rest|XPHB|Short} or {@variantrule Long Rest|XPHB}. Each creature within 10 feet takes {@damage 2d6} fire damage and falls.");
    const near = (q: string) => quoteNear(q, text);
    expect(near("On a success, you can't use this property again until you finish a Short Rest or Long Rest.")).toBe(true);
    expect(near('Each creature within 10 feet takes the 2d6 fire damage and falls.')).toBe(true);
    expect(quoteNear('the damage of your Unarmed Strike is {@damage 1d8} slashing', loose('the damage of your Unarmed Strikes is 1d8 slashing'))).toBe(true);
    for (const q of [
      'On a success, you can use this property again until you finish a Short or Long Rest.',
      "On a success, you can't use this property again unless you finish a Short or Long Rest.",
      "On a success, you can't use this property again until you finish a Short and Long Rest.",
      'Each creature within 20 feet takes 2d6 fire damage and falls.',
      'Each creature within 10 feet takes 3d6 fire damage and falls.',
      'Each creature within 10 feet takes 2d6 cold damage and falls.',
      'Each creature of your choice within 10 feet takes 2d6 fire damage and falls.',
      'takes the fire damage',
    ])
      expect([q, near(q)]).toEqual([q, false]);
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
    for (const f of ['activit', 'effect', '"system"', '"type"', '"native"', '"scales"', '"sideData"'])
      expect(rule2).toContain(f);
    expect(rule2).toMatch(/note[^.]*answer "keep"/);
  });

});

void readExport;

describe('changing another item, and Armor Class', () => {
  const S = 'TestBrew';
  const items = {
    _meta: { sources: [{ json: S, abbreviation: 'TB', full: 'Test Brew' }] },
    item: [
      { name: 'Oil of the Bright Edge', source: S, type: 'P', rarity: 'rare', entries: ['You can spend 1 minute coating one weapon with this oil. For 1 hour, the weapon is magical and has a +2 bonus to attack and damage rolls. A drop of it draws a streak of light 30 feet long.'] },
      { name: 'Frost Whetstone', source: S, type: 'G', rarity: 'uncommon', entries: ['Spend 10 minutes honing a melee weapon with this stone. For 8 hours, it deals an extra {@damage 1d4} cold damage, and its wielder has resistance to cold damage. The stone works once per day.'] },
      { name: 'Turtle Charm', source: S, rarity: 'rare', wondrous: true, entries: ['While you wear this charm, your Armor Class equals 18.'] },
    ],
  };
  const ctx = prepareIntake(items, { refs, exporter });
  const call = planIntake(ctx, emptyIntakeState(), gateAll(ctx, { all: new Set(ctx.families.map((f) => f.id)) }))[0];
  const check = (name: string, rec: Record<string, unknown>) => {
    const res = checkCall(ctx, call, `\`\`\`json\n${JSON.stringify({ records: [{ key: { prop: 'item', name, source: S }, verdict: 'change', why: 'x', ...rec }] })}\n\`\`\``);
    const r = res.records.find((x) => x.key.name === name)!;
    const exported = exporter(applyIntakeOverlay(items, withAccepted(emptyOverlay(), [overlayRecord(r, { hash: '', call: '', dnd5e: refs.dnd5e, at: '' })])).brew);
    const data = exported.packs.flatMap((p) => p.documents).find((d) => d.name === name)!.data as unknown as {
      system: { activities: Record<string, Record<string, unknown>>; uses: object };
      effects: { _id: string; type: string; transfer: boolean; duration?: object; system: { changes: { key: string; type: string; value: unknown }[] } }[];
      flags: { dnd5e?: { riders?: object } };
    };
    return { ...r, errs: r.errors.join('\n'), after: res.dry.get(r.id)?.after.join('\n') ?? '', data };
  };
  const mgc = { key: 'system.properties', mode: 'add', value: 'mgc' };
  const plus2 = { key: 'system.magicalBonus', mode: 'upgrade', value: '2' };
  const oil = (changes: object[], over: object = {}, act: object = {}) => {
    const quote = 'You can spend 1 minute coating one weapon with this oil.';
    const use = Object.values((ctx.reading.byRecord.get('item|oil of the bright edge|testbrew')!.data.system as { activities: Record<string, { _id: string }> }).activities)[0]._id;
    return check('Oil of the Bright Edge', {
      system: { uses: { max: '1', autoDestroy: true } },
      activities: [
        { foundryId: use, drop: true },
        { quote, type: 'enchant', activation: { type: 'minute', value: 1 }, consumption: { targets: [{ type: 'itemUses', value: '1' }] }, effects: [{ foundryId: 'bright' }], restrictions: { type: 'weapon', allowMagical: true }, ...act },
      ],
      effects: [{ quote: 'the weapon is magical and has a +2 bonus', foundryId: 'bright', name: 'Bright Edge', type: 'enchantment', changes, duration: { value: 1, units: 'hours' }, ...over }],
    });
  };

  it('puts an oil on a weapon: an enchant activity with an enchantment that works', () => {
    const r = oil([{ key: 'name', mode: 'override', value: 'Bright {}' }, mgc, plus2], { transfer: true });
    expect(r.errs).toBe('');
    expect(r.after).toMatch(/^ {2}enchant \| minute \| enchants weapon \| spends itemUses 1 \| applies Bright Edge$/m);
    expect(r.after).toContain('enchantment "Bright Edge" name override Bright {}; system.properties add mgc; system.magicalBonus upgrade 2 for 1 hours');
    const acts = Object.values(r.data.system.activities);
    expect(acts).toHaveLength(1);
    expect(r.data.effects).toHaveLength(1);
    const [bright] = r.data.effects;
    expect(acts[0]).toMatchObject({ type: 'enchant', effects: [{ _id: bright._id }], restrictions: { type: 'weapon', allowMagical: true } });
    // Not on whoever carries the jar.
    expect(bright).toMatchObject({ type: 'enchantment', transfer: false, duration: { value: 1, units: 'hours' } });
  });

  it("keeps a cast's own time and length, and asks for a line's width", () => {
    const quote = 'You can spend 1 minute coating one weapon with this oil.';
    const act = (a: object) => check('Oil of the Bright Edge', { activities: [{ quote, ...a }] });
    const cast = act({ type: 'cast', name: 'Glow', activation: { type: 'minute', value: 1 }, duration: { value: '1', units: 'hour' }, spell: { uuid: '@spell[Light|PHB]', properties: ['vocal', 'somatic', 'material', 'concentration'] } });
    expect(cast.errs).toBe('');
    const made = Object.values(cast.data.system.activities as Record<string, { type: string }>).find((a) => a.type === 'cast');
    expect(made).toMatchObject({ activation: { type: 'minute', override: true }, duration: { units: 'hour', override: true }, spell: { properties: ['vocal', 'somatic', 'material', 'concentration'] } });
    // One effect per level holds the whole bonus, so only one of them may apply at a level.
    const rings = (first: object | undefined, second = '2') => check('Oil of the Bright Edge', {
      activities: [{ quote, type: 'utility', name: 'Ring', activation: { type: 'action' }, effects: [{ foundryId: 'one', ...(first && { level: first }) }, { foundryId: 'two', level: { min: 2 } }] }],
      effects: [['one', '1'], ['two', second]].map(([foundryId, value]) => ({ quote, foundryId, name: foundryId, transfer: false, changes: [{ key: 'system.attributes.ac.bonus', mode: 'add', value }] })),
    }).errs;
    expect(rings(undefined)).toContain('"one" and "two" both apply at level 2');
    expect(rings({ min: 1, max: 1 })).toBe('');
    // The same step again at each level adds up on purpose.
    expect(rings(undefined, '1')).toBe('');
    const column = (type: string, height?: string) => act({ type: 'utility', name: 'Streak', activation: { type: 'action' }, target: { template: { type, size: '30', ...(height != null && { height }) } } }).errs;
    expect(column('cylinder')).toContain('a cylinder needs its "height"');
    expect(column('wall')).toContain('a wall needs its "height"');
    expect(column('cylinder', '30')).toBe('');
    // The text may give none.
    expect(column('cylinder', '')).toBe('');
    expect(column('sphere')).toBe('');
    const line = (width?: string) => act({ type: 'utility', name: 'Streak', activation: { type: 'action' }, target: { template: { type: 'line', size: '30', ...(width && { width }) } } }).errs;
    expect(line()).toContain('a line needs its "width"');
    expect(line('10')).toBe('');
  });

  it('puts a whetstone on a blade: extra damage, and what its wielder has meanwhile as a rider', () => {
    const quote = 'Spend 10 minutes honing a melee weapon with this stone.';
    const honed = { quote: 'it deals an extra 1d4 cold damage', foundryId: 'honed', name: 'Frost-Honed', type: 'enchantment', duration: { value: 8, units: 'hours' } };
    const reply = (value: unknown) => ({
      type: 'equipment',
      system: { type: { value: 'wondrous' }, uses: { max: '1', recovery: [{ period: 'day', type: 'recoverAll' }] } },
      activities: [
        { quote, type: 'enchant', activation: { type: 'minute', value: 10 }, consumption: { targets: [{ type: 'itemUses', value: '1' }] }, effects: [{ foundryId: 'honed', riders: { effect: [{ foundryId: 'warded-against-cold' }] } }], restrictions: { type: 'weapon', categories: ['simpleM', 'martialM'], allowMagical: true } },
      ],
      effects: [
        { ...honed, changes: [{ key: 'system.damage.parts', mode: 'add', value }] },
        { quote: 'its wielder has resistance to cold damage', foundryId: 'warded-against-cold', name: 'Frost Ward', changes: [{ key: 'system.traits.dr.value', mode: 'add', value: 'cold' }] },
      ],
    });
    // (An id over 16 letters is cut where a rider names it too.)
    const r = check('Frost Whetstone', reply({ number: 1, denomination: 4, types: ['cold'] }));
    expect(r.errs).toBe('');
    expect(r.after).toContain('enchants weapon (simpleM/martialM)');
    expect(r.after).toContain('system.damage.parts add {"number":1,"denomination":4,"types":["cold"]}');
    const [act] = Object.values(r.data.system.activities);
    const [stone, ward] = r.data.effects;
    expect(act.effects).toEqual([{ _id: stone._id, riders: { effect: [ward._id] } }]);
    expect(stone.system.changes[0].value).toEqual({ number: 1, denomination: 4, types: ['cold'] });
    // Always on for the blade's bearer, and hidden on the stone.
    expect(ward).toMatchObject({ type: 'base', transfer: true });
    expect(r.data.flags.dnd5e?.riders).toEqual({ effect: [ward._id] });
    expect(check('Frost Whetstone', reply({ number: 2, denomination: 8, types: ['cold'] })).errs).toContain("2d8 isn't in the record's text");
    expect(check('Frost Whetstone', reply('1d4')).errs).toContain('is a DAMAGE');
  });

  it('refuses an enchantment that would do nothing, and says what to write', () => {
    expect(oil([]).errs).toContain('leaves the item as it was');
    expect(oil([mgc, plus2], {}, { effects: [] }).errs).toContain('it applies no enchantment');
    expect(oil([plus2]).errs).toContain('only on a magic item');
    expect(oil([mgc, { key: 'system.attributes.ac.bonus', mode: 'add', value: '1' }]).errs).toContain('named in the activity\'s "riders"');
    expect(oil([mgc, { ...mgc, value: 'shiny' }]).errs).toContain('"shiny"');
    // An effect on the user in place of one on the weapon.
    const onUser = oil([plus2], { type: undefined }).errs;
    expect(onUser).toContain('"type": "enchantment"');
    expect(onUser).toContain("is an item's");
    expect(oil([mgc, plus2], {}, { type: 'utility' }).errs).toContain('only an activity of type "enchant" applies');
    expect(oil([mgc, plus2], {}, { restrictions: { type: 'sword' } }).errs).toContain('"sword"');
    // On the item itself, which is magical: dnd5e refuses that unless it's allowed.
    const self = oil([mgc, plus2], {}, { restrictions: { type: 'consumable' }, enchant: { self: true } });
    expect(self.errs).toBe('');
    expect(Object.values(self.data.system.activities)[0]).toMatchObject({ enchant: { self: true }, restrictions: { type: 'consumable', allowMagical: true } });
    // It is magic already, so its bonus needs no tag of its own.
    expect(oil([plus2], {}, { restrictions: { type: 'consumable' }, enchant: { self: true } }).errs).toBe('');
  });

  it('takes a resistance away: "add" with a minus, or "subtract"', () => {
    const effect = (mode: string, value: string, key = 'dr') =>
      check('Turtle Charm', { effects: [{ quote: 'While you wear this charm, your Armor Class equals 18.', foundryId: 'bare', name: 'Bare', transfer: true, changes: [{ key: `system.traits.${key}.value`, mode, value }] }] });
    for (const r of [effect('add', '-fire'), effect('subtract', 'fire')]) {
      expect(r.errs).toBe('');
      expect(r.data.effects[0].system.changes[0]).toMatchObject({ key: 'system.traits.dr.value', type: 'add', value: '-fire', priority: 60 });
    }
    expect(effect('add', '-charmed', 'ci').errs).toBe('');
    expect(effect('add', '-flame').errs).toContain('"flame"');
    expect(effect('override', '-fire').errs).toContain('"-fire"');
  });

  const armor = (...changes: object[]) =>
    check('Turtle Charm', { effects: [{ quote: 'While you wear this charm, your Armor Class equals 18.', foundryId: 'shell', name: 'Shell', transfer: true, changes }] });
  const ac = (key: string, mode: string, value: unknown) => ({ key: `system.attributes.ac.${key}`, mode, value });

  it('writes an Armor Class as a base a shield adds to, a bonus, a floor or a fixed number', () => {
    const base = armor(ac('formulas', 'add', { formula: '18' }));
    expect(base.errs).toBe('');
    expect(base.data.effects[0].system.changes[0]).toMatchObject({ key: 'system.attributes.ac.formulas', type: 'add', value: { formula: '18' } });
    for (const c of [ac('formulas', 'add', { formula: '13 + @abilities.dex.mod', armored: false }), ac('bonus', 'add', '1'), ac('min', 'upgrade', '16'), ac('override', 'override', '20')]) expect(armor(c).errs).toBe('');
    // The old way, which dnd5e still reads when it is whole.
    expect(armor(ac('calc', 'override', 'custom'), ac('formula', 'override', '18')).errs).toBe('');
    expect(armor(ac('calc', 'override', 'flat'), ac('flat', 'override', '18')).errs).toBe('');
  });

  it('refuses an Armor Class change dnd5e ignores', () => {
    expect(armor(ac('flat', 'override', '18')).errs).toContain('flat alone does nothing');
    expect(armor(ac('formula', 'override', '18')).errs).toContain('system.attributes.ac.formulas');
    expect(armor(ac('calc', 'override', 'custom')).errs).toContain('no formula');
    expect(armor(ac('calc', 'override', 'flat')).errs).toContain('makes it 0');
    expect(armor(ac('formulas', 'override', { formula: '18' })).errs).toContain('takes mode "add"');
    expect(armor(ac('formulas', 'add', { formula: '13 + @dex' })).errs).toContain('@dex');
  });

  it('gives the shapes and keys for both in the prompt, each only while dnd5e has the key', () => {
    const prompt = promptForCall(ctx, call).text;
    expect(prompt).toContain('type: "enchantment"');
    expect(prompt).toContain('ITEM KEYS');
    expect(prompt).toMatch(/"your AC equals 18".*system\.attributes\.ac\.formulas/);
    for (const key of prompt.match(/\b(?:system\.(?:damage|armor|properties|magicalBonus)|activities\[)[\w.[\]]*[\w\]]/g)!.filter((k) => !/^system\.(damage|armor)$/.test(k)))
      expect(refs.itemKeys).toContain(key);
    expect(fixedParts('creature', refs)).not.toHaveProperty('enchant');
    expect(fixedParts('creature', refs).shapes).not.toContain('enchant');
  });
});

describe('a feature printed inside another', () => {
  const S = 'MadeUp';
  const cls = { className: 'Tinker', classSource: S, source: S, level: 2 };
  const brew = {
    _meta: { sources: [{ json: S, abbreviation: 'MU', full: 'Made Up' }] },
    class: [{ name: 'Tinker', source: S, hd: { number: 1, faces: 8 }, proficiency: ['int', 'con'], classFeatures: [`Gambits|Tinker|${S}|2`, `Quick Hands|Tinker|${S}|2`] }],
    classFeature: [
      { ...cls, name: 'Gambits', entries: ['You learn tricks.', { type: 'refClassFeature', classFeature: `Gambit Dice|Tinker|${S}|2` }] },
      { ...cls, name: 'Gambit Dice', entries: ['You have four Gambit Dice, which are d6s. You regain them when you finish a long rest.'] },
      { ...cls, name: 'Quick Hands', entries: ['As a bonus action, you can expend one of your Gambit Dice to gain 5 temporary hit points.'] },
    ],
  };
  const setUp = (b: Record<string, unknown> = brew) => {
    const ctx = prepareIntake(b, { exporter, refs });
    const call = planIntake(ctx, emptyIntakeState(), gateAll(ctx, { all: new Set(ctx.families.map((f) => f.id)) })).find((c) => c.kind === 'feature')!;
    const rec = (name: string) => [...ctx.record.values()].find((r) => r.key.name === name)!;
    return { ctx, call, rec };
  };

  it('is asked about with the one that holds it', () => {
    const { ctx, call, rec } = setUp();
    expect(JSON.stringify(rec('Gambits').text)).toContain('four Gambit Dice');
    expect(promptForCall(ctx, call).text).toContain('Gambit Dice (level 2, part of Gambits, feat:gambits)');
    const pool = { key: rec('Gambits').key, verdict: 'change', why: 'x', system: { uses: { max: '4', recovery: [{ period: 'lr', type: 'recoverAll' }] } }, activities: [{ quote: 'You have four Gambit Dice', type: 'utility', activation: { type: 'special' }, roll: { formula: '1d6' }, consumption: { targets: [{ type: 'itemUses', value: '1' }] } }] };
    const res = checkCall(ctx, call, `\`\`\`json\n${JSON.stringify({ records: [pool] })}\n\`\`\``);
    expect(res.records.find((r) => r.id === rec('Gambits').id)!.errors).toEqual([]);
  });

  it("shows a die of the class's table without a number", () => {
    const table = [{ colLabels: ['Level', 'Gambit Die'], rows: Array.from({ length: 20 }, (_, i) => [`${i + 1}`, i < 10 ? '{@dice d6}' : '{@dice d8}']) }];
    const { ctx, call } = setUp({ ...brew, class: [{ ...brew.class[0], classTableGroups: table }] });
    expect(promptForCall(ctx, call).text).toMatch(/@scale\.tinker\.gambit-die \(dice; 1:d6 11:d8\)/);
  });

  it("lends its name to the holder's uses", () => {
    const { ctx, call, rec } = setUp();
    const reply = { key: rec('Quick Hands').key, verdict: 'change', why: 'x', activities: [{ quote: 'you can expend one of your Gambit Dice to gain 5 temporary hit points', type: 'heal', activation: { type: 'bonus' }, healing: { bonus: '5', types: ['temphp'] }, consumption: { targets: [{ type: 'itemUses', target: 'feat:gambit-dice', value: '1' }] } }] };
    const r = checkCall(ctx, call, `\`\`\`json\n${JSON.stringify({ records: [reply] })}\n\`\`\``).records.find((x) => x.id === rec('Quick Hands').id)!;
    expect(r.errors).toEqual([]);
    expect(JSON.stringify(r)).toContain('"target":"feat:gambits"');
  });

  it('refuses to spend uses the record does not have, and says who has them', () => {
    const oath = { className: 'Paladin', classSource: 'PHB', subclassShortName: 'Valor', subclassSource: S, source: S, level: 3 };
    const { ctx, call, rec } = setUp({
      _meta: brew._meta,
      subclass: [{ name: 'Oath of Valor', shortName: 'Valor', source: S, className: 'Paladin', classSource: 'PHB', subclassFeatures: [`Oath of Valor|Paladin|PHB|Valor|${S}|3`] }],
      subclassFeature: [
        { ...oath, name: 'Oath of Valor', entries: ['An oath.', { type: 'refSubclassFeature', subclassFeature: `Channel Divinity|Paladin|PHB|Valor|${S}|3` }] },
        { ...oath, name: 'Channel Divinity', entries: ['As an action, you can use your Channel Divinity to let an ally regain 5 hit points.'] },
      ],
    });
    const spend = (target?: string) =>
      checkCall(ctx, call, `\`\`\`json\n${JSON.stringify({ records: [{ key: rec('Channel Divinity').key, verdict: 'change', why: 'x', activities: [{ quote: 'let an ally regain 5 hit points', type: 'heal', activation: { type: 'action' }, healing: { bonus: '5', types: ['healing'] }, consumption: { targets: [{ type: 'itemUses', value: '1', ...(target ? { target } : {}) }] } }] }] })}\n\`\`\``).records.find((r) => r.id === rec('Channel Divinity').id)!;
    expect(spend().errors.join()).toContain('it has none');
    expect(spend().errors.join()).toContain('feat:channel-divinity');
    const right = spend('feat:channel-divinity');
    expect(right.errors).toEqual([]);
    expect(JSON.stringify(right)).toContain('"target":"feat:channel-divinity"');
  });

  it('has the holder asked again when only the part changed', () => {
    const edited = structuredClone(brew);
    edited.classFeature[1].entries = ['You have five Gambit Dice.'];
    expect(setUp(edited).rec('Gambits').hash).not.toBe(setUp().rec('Gambits').hash);
    expect(setUp(edited).rec('Quick Hands').hash).toBe(setUp().rec('Quick Hands').hash);
  });
});

describe('tables a text shows by name', () => {
  const S = 'TestBrew';
  const quirks = (what: string) => ({ name: 'Quirks', source: S, colLabels: ['d2', 'Quirk'], rows: [['1', what], ['2', 'Humming']] });
  const show = { type: 'statblock', tag: 'table', name: 'Quirks', source: S };
  const file = (what = 'Sparks') => ({
    _meta: brew._meta,
    table: [quirks(what)],
    class: brew.class,
    classFeature: [{ ...brew.classFeature[0], entries: ['Roll on the table.', show] }, ...brew.classFeature.slice(1)],
    subclass: [{ name: 'Coil', shortName: 'Coil', source: S, className: 'Tinker', classSource: S, subclassFeatures: ['Hum|Tinker|TestBrew|Coil|TestBrew|1'] }],
    subclassFeature: [{ name: 'Hum', source: S, className: 'Tinker', classSource: S, subclassShortName: 'Coil', subclassSource: S, level: 1, entries: ['Roll.', show] }],
    race: [{ name: 'Gearling', source: S, entries: [{ type: 'entries', name: 'Odd', entries: ['Roll.', show] }, show] }],
    background: [{ name: 'Fixer', source: S, entries: [{ type: 'entries', name: 'Feature: Odd Jobs', entries: ['Roll.', show] }] }],
  });
  const read = (b: Record<string, unknown>) => prepareIntake(b, { shown: showTables(b), exporter: (x) => exportForFoundry(x, { source: brewSource(x), rules: brewRules(x), packs: {} }, { folders: false }) as unknown as ExportLike, refs });

  it('are in the text of features, species traits and backgrounds', () => {
    const records = [...read(file()).record.values()];
    for (const prop of ['classFeature', 'subclassFeature', 'race', 'raceFeature', 'background', 'backgroundFeature'])
      expect(JSON.stringify(records.find((r) => r.key.prop === prop)!.text)).toContain('Sparks');
    // The table itself is no trait.
    expect(records.filter((r) => r.key.prop === 'raceFeature').map((r) => r.key.name)).toEqual(['Odd']);
  });

  it('count as part of the text: other rows, another answer', () => {
    const [a, b] = [read(file()), read(file('Smoke'))];
    const changed = [...a.record.values()].filter((r) => b.record.get(r.id)!.hash !== r.hash).map((r) => r.key.prop);
    expect(changed.sort()).toEqual(['backgroundFeature', 'classFeature', 'raceFeature', 'subclassFeature']);
  });
});

describe('a feature its class lists again at a later level', () => {
  const S = 'TestBrew';
  const quote = 'You can use this once, and twice from 5th level on.';
  const at = (level: number, text: string) => ({ name: 'Spark Jolt', source: S, className: 'Tinker', classSource: S, level, entries: [text] });
  const file = {
    _meta: brew._meta,
    class: [{ ...brew.class[0], classFeatures: ['Spark Jolt|Tinker|TestBrew|1', 'Spark Jolt|Tinker|TestBrew|5'] }],
    classFeature: [at(1, quote), at(5, 'At 5th level, you can use this twice.')],
  };

  it("passes: the later listing, without a document, isn't its fault", () => {
    const ctx = prepareIntake(file, { exporter, refs });
    const [first, later] = [...ctx.record.values()].filter((r) => r.key.prop === 'classFeature');
    expect(ctx.reading.byRecord.get(later.id)).toBe(undefined);
    const call = planIntake(ctx, emptyIntakeState(), gateAll(ctx, { all: new Set(ctx.families.map((f) => f.id)) })).find((c) => c.kind === 'feature')!;
    const res = checkCall(ctx, call, JSON.stringify({
      records: [{ key: first.key, verdict: 'change', why: 'A button.', activities: [{ quote, type: 'utility', name: 'Jolt', activation: { type: 'action' } }] }],
    }));
    const r = res.records.find((x) => x.id === first.id)!;
    expect(r.errors).toEqual([]);
    expect(r.verdict).toBe('change');
  });
});

describe("a species' languages, and its traits that only say what its fields hold", () => {
  const S = 'TestBrew';
  const file = {
    _meta: brew._meta,
    race: [
      {
        name: 'Gearling',
        source: S,
        size: ['M'],
        speed: 30,
        languageProficiencies: [{ common: true, other: true }],
        entries: [
          { type: 'entries', name: 'Languages', entries: ['You can speak, read, and write Common and Clank.'] },
          { type: 'entries', name: 'Far Sight', entries: ['As an action, you see a place within 1 mile of you.'] },
        ],
      },
    ],
  };
  const ctx = prepareIntake(file, { exporter: (x) => exportForFoundry(x, { source: brewSource(x), rules: brewRules(x), packs: {} }, { folders: false }) as unknown as ExportLike, refs });
  const record = (prop: string, name: string) => [...ctx.record.values()].find((r) => r.key.prop === prop && r.key.name === name)!;
  const check = (r: ReturnType<typeof record>, reply: Record<string, unknown>) =>
    checkReply(
      { records: [{ key: r.key, parts: [], verdict: 'change', why: 'x', ...reply }] },
      [{ id: r.id, key: r.key, sideKey: r.sideKey, quoteText: r.text, doc: ctx.reading.byRecord.get(r.id), raw: file.race[0], scales: new Set(), hasSideData: false } as ReplyInput],
      refs,
    ).records[0];
  const languages = (value: unknown) => ({ native: [{ field: 'languageProficiencies', value, quote: 'Common and Clank' }] });

  it('shows the text of a trait without an item of its own in the species', () => {
    const text = JSON.stringify(record('race', 'Gearling').text);
    expect(ctx.reading.byRecord.get(record('raceFeature', 'Languages').id)).toBeUndefined();
    expect(text).toContain('Common and Clank');
    expect(text).toContain('(trait: Far Sight, below)');
  });

  it('puts the source on a language the book made up, and refuses "other"', () => {
    const right = check(record('race', 'Gearling'), languages([{ common: true, clank: true }]));
    expect(right.errors).toEqual([]);
    expect(right.native).toMatchObject([{ value: [{ common: true, 'clank|TestBrew': true }] }]);
    expect(check(record('race', 'Gearling'), languages([{ common: true, other: true }])).errors.join()).toContain('puts no language on the sheet');
  });

  it('takes a field away with an empty list', () => {
    const gone = check(record('race', 'Gearling'), languages([]));
    expect(gone.errors).toEqual([]);
    const at: Record<string, unknown> = { languageProficiencies: [{ common: true }], speed: 30 };
    setPath(at, 'languageProficiencies', gone.native![0].value);
    expect(at).toEqual({ speed: 30 });
  });

  it("takes a trait's numbers from the rest of the species' text", () => {
    const breath = (die: number, besideText?: unknown) => {
      const r = record('raceFeature', 'Far Sight');
      return checkReply(
        { records: [{ key: r.key, parts: [], verdict: 'change', why: 'x', activities: [{ name: 'Breath', type: 'damage', quote: 'As an action', activation: { type: 'action' }, damage: { parts: [{ number: 2, denomination: die, types: ['fire'] }] } }] }] },
        [{ id: r.id, key: r.key, sideKey: r.sideKey, quoteText: r.text, besideText, doc: ctx.reading.byRecord.get(r.id), raw: file.race[0], scales: new Set(), hasSideData: false } as ReplyInput],
        refs,
      ).records[0].errors.join();
    };
    const ancestry = { entries: ['Your breath deals {@damage 2d6} fire damage.'] };
    expect(breath(6)).toContain("2d6 isn't in the record's text");
    expect(breath(6, ancestry)).toBe('');
    expect(breath(8, ancestry)).toContain("2d8 isn't in the record's text");
  });

  it('takes a distance given in miles', () => {
    const see = (value: string) =>
      check(record('raceFeature', 'Far Sight'), {
        activities: [{ name: 'See', type: 'utility', quote: 'you see a place within 1 mile of you', activation: { type: 'action' }, range: { value, units: 'ft' } }],
      }).errors.join();
    expect(see('5280')).not.toContain('5280');
    expect(see('10560')).toContain("10560 isn't in the record's text");
  });
});
