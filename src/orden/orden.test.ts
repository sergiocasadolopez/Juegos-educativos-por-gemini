import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_ORDEN_PACKS, getDefaultPackById } from './defaultPacks';
import {
  aggregateRoundOverlay,
  buildTimelineTicks,
  computeFeedbackLine,
  defaultToleranceForPeriod,
  formatClockOrden,
  formatYearEs,
  generateOrdenCsv,
  generateOrdenReport,
  getEffectiveTimelineTolerance,
  isYearOnExactTick,
  roundTypeLabel,
  roundTypeShortLabel,
  scoreClassifyRound,
  scoreConnectRound,
  scoreOrderRound,
  scoreRoundSubmission,
  scoreTimelineRound,
  validateSubmission,
} from './ordenLogic';
import {
  deterministicShuffle,
  exportPackToCsv,
  importPackFromCsv,
  parsePackJson,
  serializePackJson,
  shuffleAvoidingOriginalOrder,
  slugifyFilename,
  toPublicRound,
  validateAndNormalizePack,
} from './packFormat';
import type {
  OrdenClassifyRound,
  OrdenConnectRound,
  OrdenOrderRound,
  OrdenTeamPublicDTO,
  OrdenTimelineRound,
} from './protocol';

test('default packs are all valid and cover order, classify, and connect mechanics', () => {
  assert.ok(DEFAULT_ORDEN_PACKS.length >= 4);
  for (const pack of DEFAULT_ORDEN_PACKS) {
    const res = validateAndNormalizePack(pack);
    assert.equal(res.valid, true, `Pack ${pack.id} errors: ${res.errors.join(', ')}`);
    assert.ok(res.pack);
    const types = new Set(pack.rounds.map((r) => r.type));
    assert.ok(types.has('order'));
    assert.ok(types.has('classify'));
    assert.ok(types.has('connect'));
  }
  const demo = getDefaultPackById('demo-multiasignatura');
  assert.equal(demo.id, 'demo-multiasignatura');
  const fallback = getDefaultPackById('inexistente');
  assert.equal(fallback.id, DEFAULT_ORDEN_PACKS[0].id);
});

test('packFormat JSON and CSV round-trips work and catch malformed inputs', () => {
  const demo = getDefaultPackById('demo-multiasignatura');
  const json = serializePackJson(demo);
  const parsed = parsePackJson(json);
  assert.equal(parsed.valid, true);
  assert.equal(parsed.pack?.rounds.length, demo.rounds.length);

  const badJson = parsePackJson('{broken');
  assert.equal(badJson.valid, false);

  const csv = exportPackToCsv(demo);
  const fromCsv = importPackFromCsv(csv, {
    title: 'Demo CSV',
    subject: 'Multiasignatura',
  });
  assert.equal(fromCsv.valid, true, fromCsv.errors.join(', '));
  assert.equal(fromCsv.pack?.rounds.length, demo.rounds.length);

  const badCsv = importPackFromCsv('col1;col2\na;b');
  assert.equal(badCsv.valid, false);

  const emptyCsv = importPackFromCsv('solo_cabecera');
  assert.equal(emptyCsv.valid, false);

  const unknownTypeCsv = importPackFromCsv(
    'tipo;reto;consigna;asignatura;elemento;categoria_o_pareja\nquiz;R1;P;M;A;B',
  );
  assert.equal(unknownTypeCsv.valid, false);

  assert.equal(slugifyFilename('¡Física & Química: 4.º ESO!'), 'fisica_quimica_4_eso');
  assert.equal(slugifyFilename('***'), 'paquete_orden');
});

test('validateAndNormalizePack rejects invalid packs, duplicate targets, and missing categories', () => {
  assert.equal(validateAndNormalizePack(null).valid, false);
  assert.equal(validateAndNormalizePack({ title: 'A', rounds: [] }).valid, false);

  const dupConnect = validateAndNormalizePack({
    title: 'Test dup',
    subject: 'Física',
    rounds: [
      {
        id: 'c1',
        type: 'connect',
        title: 'Unidades',
        prompt: 'Empareja cada magnitud.',
        pairs: [
          { left: 'A', right: 'Igual' },
          { left: 'B', right: 'igual' },
          { left: 'C', right: 'Otra' },
        ],
      },
    ],
  });
  assert.equal(dupConnect.valid, false);

  const missingCat = validateAndNormalizePack({
    title: 'Test cat',
    subject: 'Lengua',
    rounds: [
      {
        id: 'cl1',
        type: 'classify',
        title: 'Clases',
        prompt: 'Clasifica estas palabras.',
        categories: [
          { id: 'c1', label: 'A' },
          { id: 'c2', label: 'B' },
        ],
        items: [
          { label: 'Uno', categoryId: 'c1' },
          { label: 'Dos', categoryId: 'nope' },
          { label: 'Tres', categoryId: 'c2' },
        ],
      },
    ],
  });
  assert.equal(missingCat.valid, false);
});

test('deterministic shuffling and toPublicRound strip answers and avoid solved order', () => {
  const demo = getDefaultPackById('demo-multiasignatura');
  const orderRound = demo.rounds.find((r) => r.type === 'order') as OrdenOrderRound;
  const classifyRound = demo.rounds.find((r) => r.type === 'classify') as OrdenClassifyRound;
  const connectRound = demo.rounds.find((r) => r.type === 'connect') as OrdenConnectRound;
  const timelineRound = demo.rounds.find((r) => r.type === 'timeline') as OrdenTimelineRound;

  const s1 = deterministicShuffle(orderRound.items, 'seed-a');
  const s2 = deterministicShuffle(orderRound.items, 'seed-a');
  assert.deepEqual(s1, s2);

  const avoided = shuffleAvoidingOriginalOrder(orderRound.items, 'seed-check');
  assert.equal(avoided.length, orderRound.items.length);
  const exactSame = avoided.every((item, i) => item.id === orderRound.items[i].id);
  assert.equal(exactSame, false);

  const pubOrder = toPublicRound(orderRound, 'room-1');
  assert.equal(pubOrder.type, 'order');

  const pubClassify = toPublicRound(classifyRound, 'room-1');
  assert.equal(pubClassify.type, 'classify');
  assert.equal('categoryId' in pubClassify.items[0], false);

  const pubConnect = toPublicRound(connectRound, 'room-1');
  assert.equal(pubConnect.type, 'connect');
  assert.equal(pubConnect.leftItems.length, pubConnect.rightItems.length);

  const pubTimeline = toPublicRound(timelineRound, 'room-1');
  assert.equal(pubTimeline.type, 'timeline');
  assert.equal('year' in pubTimeline.items[0], false);
  assert.equal(pubTimeline.stepYears, 50);
  assert.deepEqual(pubTimeline.ticks, [1750, 1800, 1850, 1900, 1950]);
  assert.equal(pubTimeline.showDates, true);

  const pubTimelineHidden = toPublicRound(timelineRound, 'room-1', false);
  assert.equal(pubTimelineHidden.type, 'timeline');
  assert.equal(pubTimelineHidden.showDates, false);
});

test('formatters and labels return clear Spanish text', () => {
  assert.equal(formatClockOrden(125), '2:05');
  assert.equal(formatClockOrden(-5), '0:00');
  assert.equal(roundTypeLabel('order'), 'Ordenar secuencia');
  assert.equal(roundTypeLabel('classify'), 'Clasificar en categorías');
  assert.equal(roundTypeLabel('connect'), 'Conectar pares');
  assert.equal(roundTypeLabel('timeline'), 'Línea temporal real');
  assert.equal(roundTypeShortLabel('order'), 'Orden');
  assert.equal(roundTypeShortLabel('classify'), 'Clasificar');
  assert.equal(roundTypeShortLabel('connect'), 'Conectar');
  assert.equal(roundTypeShortLabel('timeline'), 'Línea temporal');
  assert.equal(formatYearEs(1900), '1900');
  assert.equal(formatYearEs(0), '0');
  assert.equal(formatYearEs(-44), '44 a. C.');
});

test('scoring and validation cover order, classify, and connect rounds accurately', () => {
  const demo = getDefaultPackById('demo-multiasignatura');
  const orderRound = demo.rounds.find((r) => r.type === 'order') as OrdenOrderRound;
  const classifyRound = demo.rounds.find((r) => r.type === 'classify') as OrdenClassifyRound;
  const connectRound = demo.rounds.find((r) => r.type === 'connect') as OrdenConnectRound;

  const exactOrder = orderRound.items.map((i) => i.id);
  assert.equal(validateSubmission(orderRound, { type: 'order', orderedIds: exactOrder }).valid, true);
  assert.equal(validateSubmission(orderRound, { type: 'order', orderedIds: [exactOrder[0], exactOrder[0]] }).valid, false);
  assert.equal(validateSubmission(orderRound, { type: 'classify', assignments: {} }).valid, false);
  assert.equal(scoreOrderRound(orderRound, exactOrder).score, 100);

  const reversedOrder = [...exactOrder].reverse();
  const revScore = scoreOrderRound(orderRound, reversedOrder);
  assert.ok(revScore.score < 30);

  const swapTwo = [...exactOrder];
  [swapTwo[0], swapTwo[1]] = [swapTwo[1], swapTwo[0]];
  const partialOrder = scoreOrderRound(orderRound, swapTwo);
  assert.ok(partialOrder.score > 60 && partialOrder.score < 100);
  assert.equal(partialOrder.exactMatches, exactOrder.length - 2);

  // Classify
  const perfectClassify: Record<string, string> = {};
  for (const item of classifyRound.items) perfectClassify[item.id] = item.categoryId;
  assert.equal(validateSubmission(classifyRound, { type: 'classify', assignments: perfectClassify }).valid, true);
  assert.equal(validateSubmission(classifyRound, { type: 'classify', assignments: { l1: 'metafora' } }).valid, false);
  assert.equal(scoreClassifyRound(classifyRound, perfectClassify).score, 100);

  // Connect
  const perfectConnect: Record<string, string> = {};
  for (const p of connectRound.pairs) perfectConnect[p.id] = p.id;
  assert.equal(validateSubmission(connectRound, { type: 'connect', links: perfectConnect }).valid, true);
  assert.equal(validateSubmission(connectRound, { type: 'connect', links: { f1: 'bad' } }).valid, false);
  assert.equal(scoreConnectRound(connectRound, perfectConnect).score, 100);

  // Null / mismatch submission
  assert.equal(scoreRoundSubmission(orderRound, null).score, 0);
  assert.equal(scoreRoundSubmission(connectRound, { type: 'order', orderedIds: [] }).score, 0);

  assert.match(computeFeedbackLine(100, 'order', true), /exacta/i);
  assert.match(computeFeedbackLine(80, 'classify', true), /clasificado/i);
  assert.match(computeFeedbackLine(50, 'connect', true), /parcial/i);
  assert.match(computeFeedbackLine(10, 'order', true), /exigente/i);
  assert.match(computeFeedbackLine(0, 'order', false), /No enviaste/i);
});

test('aggregateRoundOverlay detects common misconceptions and exports CSV and TXT', () => {
  const demo = getDefaultPackById('demo-multiasignatura');
  const orderRound = demo.rounds.find((r) => r.type === 'order') as OrdenOrderRound;
  const classifyRound = demo.rounds.find((r) => r.type === 'classify') as OrdenClassifyRound;
  const connectRound = demo.rounds.find((r) => r.type === 'connect') as OrdenConnectRound;

  const exactOrder = orderRound.items.map((i) => i.id);
  const swapped = [...exactOrder];
  [swapped[1], swapped[2]] = [swapped[2], swapped[1]];

  const orderOverlay = aggregateRoundOverlay(orderRound, [
    { submission: { type: 'order', orderedIds: exactOrder }, score: 100 },
    { submission: { type: 'order', orderedIds: swapped }, score: 70 },
  ]);
  assert.equal(orderOverlay.type, 'order');
  assert.equal(orderOverlay.totalResponses, 2);
  assert.equal(orderOverlay.avgScore, 85);
  assert.ok(orderOverlay.topMisconception);

  const classifyOverlay = aggregateRoundOverlay(classifyRound, [
    {
      submission: {
        type: 'classify',
        assignments: {
          l1: 'hiperbole',
          l2: 'hiperbole',
          l3: 'epiteto',
          l4: 'metafora',
          l5: 'hiperbole',
          l6: 'epiteto',
        },
      },
      score: 83,
    },
  ]);
  assert.equal(classifyOverlay.type, 'classify');
  assert.ok(classifyOverlay.topMisconception?.includes('Hipérbole'));

  const connectOverlay = aggregateRoundOverlay(connectRound, [
    {
      submission: {
        type: 'connect',
        links: { f1: 'f2', f2: 'f1', f3: 'f3', f4: 'f4', f5: 'f5' },
      },
      score: 60,
    },
  ]);
  assert.equal(connectOverlay.type, 'connect');
  assert.ok(connectOverlay.topMisconception?.includes('Julio (J)'));

  const teams: OrdenTeamPublicDTO[] = [
    {
      id: 't1',
      nombre: 'Alfa',
      color: '#4F46E5',
      connected: true,
      submitted: false,
      totalScore: 183,
      avgScore: 92,
      roundsSubmitted: 2,
      perfectRounds: 1,
      lastResult: null,
      history: [],
    },
  ];
  const history = [
    {
      roundIdx: 0,
      roundId: orderRound.id,
      title: orderRound.title,
      type: orderRound.type,
      subject: orderRound.subject,
      prompt: orderRound.prompt,
      explanation: orderRound.explanation ?? '',
      overlay: orderOverlay,
      teamResults: [
        {
          teamId: 't1',
          nombre: 'Alfa',
          color: '#4F46E5',
          submitted: true,
          score: 100,
          exactMatches: 5,
          totalItems: 5,
        },
      ],
    },
  ];

  const csv = generateOrdenCsv(demo, teams, history);
  assert.ok(csv.startsWith('\uFEFF'));
  assert.ok(csv.includes('Alfa'));
  assert.ok(csv.includes(orderRound.title));

  const report = generateOrdenReport(demo, teams, history);
  assert.ok(report.includes('LÍNEA DE ORDEN Y CONEXIONES'));
  assert.ok(report.includes('1. Alfa'));
  assert.ok(report.includes(orderRound.explanation ?? ''));
});

test('buildTimelineTicks always produces equal divisions with stepYears <= 50', () => {
  for (const [start, end] of [
    [1980, 2000],
    [1900, 1950],
    [1900, 2000],
    [1780, 1940],
    [1750, 1950],
    [-500, 500],
  ]) {
    const { ticks, stepYears, segments } = buildTimelineTicks(start, end);
    assert.equal(ticks[0], start);
    assert.equal(ticks[ticks.length - 1], end);
    assert.equal(ticks.length, segments + 1);
    assert.ok(stepYears <= 50 + 1e-9, `stepYears ${stepYears} > 50 for ${start}..${end}`);
    for (let i = 1; i < ticks.length; i++) {
      assert.ok(Math.abs(ticks[i] - ticks[i - 1] - stepYears) < 1e-6);
    }
  }
  const ex160 = buildTimelineTicks(1780, 1940);
  assert.equal(ex160.segments, 4);
  assert.equal(ex160.stepYears, 40);
  assert.deepEqual(ex160.ticks, [1780, 1820, 1860, 1900, 1940]);
  assert.ok(defaultToleranceForPeriod(1780, 1940) >= 2);
});

test('timeline exact-tick rule, continuous scoring, validation, overlay, and CSV retrocompatibility', () => {
  const demo = getDefaultPackById('demo-multiasignatura');
  const tl = demo.rounds.find((r) => r.type === 'timeline') as OrdenTimelineRound;
  assert.ok(tl);
  const { ticks } = buildTimelineTicks(tl.startYear, tl.endYear);
  assert.equal(isYearOnExactTick(1900, ticks), true);
  assert.equal(isYearOnExactTick(1929, ticks), false);

  // Visible exact tick -> effective tolerance 0
  const exactVisible = getEffectiveTimelineTolerance(tl, 1900, ticks, true);
  assert.equal(exactVisible.onExactTick, true);
  assert.equal(exactVisible.effectiveTolerance, 0);

  // Hidden dates -> even exact tick uses normal tolerance
  const exactHidden = getEffectiveTimelineTolerance(tl, 1900, ticks, false);
  assert.equal(exactHidden.onExactTick, false);
  assert.equal(exactHidden.effectiveTolerance, tl.toleranceYears);

  // Validation rejects out-of-range, missing, and NaN
  const perfect: Record<string, number> = {
    tl1: 1789,
    tl2: 1815,
    tl3: 1871,
    tl4: 1900,
    tl5: 1929,
  };
  assert.equal(validateSubmission(tl, { type: 'timeline', placements: perfect }).valid, true);
  assert.equal(validateSubmission(tl, { type: 'timeline', placements: { ...perfect, tl1: 1700 } }).valid, false);
  assert.equal(validateSubmission(tl, { type: 'timeline', placements: { tl1: 1789 } }).valid, false);
  assert.equal(validateSubmission(tl, { type: 'timeline', placements: { ...perfect, tl1: Number.NaN } }).valid, false);

  assert.equal(scoreTimelineRound(tl, perfect, true).score, 100);

  // Planck (1900) placed at 1902 when dates visible -> NOT within margin (strict 0)
  const offPlanck = scoreTimelineRound(tl, { ...perfect, tl4: 1902 }, true);
  assert.equal(offPlanck.perItem.tl4.onExactTick, true);
  assert.equal(offPlanck.perItem.tl4.withinMargin, false);
  assert.ok(offPlanck.perItem.tl4.score < 100 && offPlanck.perItem.tl4.score > 90);

  // Same 1902 when dates hidden -> within ±8 margin (100)
  const offPlanckHidden = scoreTimelineRound(tl, { ...perfect, tl4: 1902 }, false);
  assert.equal(offPlanckHidden.perItem.tl4.withinMargin, true);
  assert.equal(offPlanckHidden.perItem.tl4.score, 100);

  // Non-tick event (1789) placed at 1795 (within ±8) -> 100
  const withinMargin = scoreTimelineRound(tl, { ...perfect, tl1: 1795 }, true);
  assert.equal(withinMargin.perItem.tl1.withinMargin, true);
  assert.equal(withinMargin.perItem.tl1.score, 100);

  // Large error drops continuously
  const farOff = scoreTimelineRound(tl, { ...perfect, tl1: 1890 }, true);
  assert.ok(farOff.perItem.tl1.score < 25);

  // Overlay detects mean error & misconception
  const overlay = aggregateRoundOverlay(tl, [
    { submission: { type: 'timeline', placements: { ...perfect, tl5: 1949 } }, score: 90 },
    { submission: { type: 'timeline', placements: { ...perfect, tl5: 1939 } }, score: 96 },
  ]);
  assert.equal(overlay.type, 'timeline');
  const crackRow = overlay.rows.find((r) => r.itemId === 'tl5');
  assert.equal(crackRow?.avgSubmittedYear, 1944);
  assert.equal(crackRow?.avgSignedError, 15);
  assert.ok(overlay.topMisconception?.includes('Crack de 1929'));

  // Retrocompatible 8-column CSV without timeline columns still imports order/classify/connect
  const legacyCsv = [
    'tipo;reto;consigna;asignatura;elemento;categoria_o_pareja;pista;explicacion',
    'order;Pasos;Ordena;Física;Paso 1;;;',
    'order;Pasos;Ordena;Física;Paso 2;;;',
    'order;Pasos;Ordena;Física;Paso 3;;;',
  ].join('\n');
  const legacyRes = importPackFromCsv(legacyCsv, { title: 'Legacy' });
  assert.equal(legacyRes.valid, true);
  assert.equal(legacyRes.pack?.rounds[0].type, 'order');

  assert.match(computeFeedbackLine(100, 'timeline', true), /fecha|margen/i);
  assert.match(computeFeedbackLine(80, 'timeline', true), /cronológica/i);
});
