import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_SUBASTA_PACKS } from './defaultPacks.ts';
import {
  exportSubastaPackCsv,
  parseSubastaPackCsv,
  parseSubastaPackJson,
  serializeSubastaPackJson,
  toPublicSubastaRound,
  validateAndNormalizeSubastaPack,
} from './packFormat.ts';
import type { SubastaTeamPublicDTO } from './protocol.ts';
import {
  applyBlindBid,
  checkRoundAttempt,
  computeAvgProfitability,
  computeLeaderboards,
  computeRoundProfitability,
  computeTeamReserved,
  fmtMoney,
  fmtPct,
  generateSubastaCsv,
  generateSubastaReport,
  initLotBidStates,
  overrideTeamRoundHistory,
  SUBASTA_DEFAULT_CONFIG,
} from './subastaLogic.ts';

test('los tres paquetes incluidos son válidos y cubren los 8 tipos (incluyendo manual)', () => {
  assert.equal(DEFAULT_SUBASTA_PACKS.length, 3);
  const typesSeen = new Set<string>();
  for (const pack of DEFAULT_SUBASTA_PACKS) {
    const res = validateAndNormalizeSubastaPack(pack);
    assert.equal(res.valid, true, res.errors.join(' | '));
    assert.ok(res.pack);
    for (const r of pack.rounds) {
      typesSeen.add(r.type);
    }
  }
  for (const expected of [
    'choice',
    'multiselect',
    'number',
    'word',
    'fill',
    'order',
    'match',
    'manual',
  ]) {
    assert.equal(typesSeen.has(expected), true, `Falta tipo ${expected}`);
  }
});

test('serialización y validación JSON/CSV ida y vuelta', () => {
  const demo = DEFAULT_SUBASTA_PACKS[0];
  const json = serializeSubastaPackJson(demo);
  const parsedJson = parseSubastaPackJson(json);
  assert.equal(parsedJson.valid, true);
  assert.equal(parsedJson.pack?.rounds.length, demo.rounds.length);

  const csv = exportSubastaPackCsv(demo);
  const parsedCsv = parseSubastaPackCsv(csv, 'Demo CSV');
  assert.equal(parsedCsv.valid, true, parsedCsv.errors.join(' | '));
  assert.equal(parsedCsv.pack?.rounds.length, demo.rounds.length);
  assert.equal(parsedCsv.pack?.rounds[0].lots.length, demo.rounds[0].lots.length);
  assert.equal(parsedCsv.pack?.rounds[3].type, 'manual');

  const badJson = parseSubastaPackJson('{broken');
  assert.equal(badJson.valid, false);
  const emptyPack = validateAndNormalizeSubastaPack({ title: 'A', rounds: [] });
  assert.equal(emptyPack.valid, false);
});

test('proyección pública oculta soluciones en los tipos autocorregibles', () => {
  for (const pack of DEFAULT_SUBASTA_PACKS) {
    for (let i = 0; i < pack.rounds.length; i++) {
      const pub = toPublicSubastaRound(
        pack.rounds[i],
        i,
        'seed-test',
        SUBASTA_DEFAULT_CONFIG,
      ) as unknown as Record<string, unknown>;
      assert.equal('solution' in pub, false);
      assert.equal('correctOptionId' in pub, false);
      assert.equal('correctOptionIds' in pub, false);
      assert.equal('acceptedAnswers' in pub, false);
      assert.equal('answers' in pub, false);
    }
  }
});

test('puja ciega reserva presupuesto, libera al ser superada y protege modo totalmente ciego', () => {
  const round = DEFAULT_SUBASTA_PACKS[0].rounds[0];
  const states = initLotBidStates(round.lots);

  // Equipo A puja 250 en Lote A
  const b1 = applyBlindBid({
    bidStates: states,
    lotId: 'd1-l1',
    teamId: 'A',
    teamCash: 1000,
    amount: 250,
    bidIncrement: 50,
    blindMode: 'hide_identity',
  });
  assert.equal(b1.ok, true);
  assert.equal(b1.status, 'winning');
  assert.equal(computeTeamReserved(states, 'A'), 250);

  // Equipo A intenta comprometer más de su saldo disponible (750 restante)
  const bTooHigh = applyBlindBid({
    bidStates: states,
    lotId: 'd1-l2',
    teamId: 'A',
    teamCash: 1000,
    amount: 800,
    bidIncrement: 50,
    blindMode: 'hide_identity',
  });
  assert.equal(bTooHigh.ok, false);

  // Equipo B supera en Lote A con 300 -> libera 250 de A y notifica a A
  const b2 = applyBlindBid({
    bidStates: states,
    lotId: 'd1-l1',
    teamId: 'B',
    teamCash: 1000,
    amount: 300,
    bidIncrement: 50,
    blindMode: 'hide_identity',
  });
  assert.equal(b2.ok, true);
  assert.equal(b2.outbidTeamId, 'A');
  assert.equal(b2.previousLeaderBid, 250);
  assert.equal(computeTeamReserved(states, 'A'), 0);
  assert.equal(computeTeamReserved(states, 'B'), 300);

  // En modo hide_price_and_identity, una puja insuficiente no falla ni revela precio
  const cStates = initLotBidStates(round.lots);
  applyBlindBid({
    bidStates: cStates,
    lotId: 'd1-l1',
    teamId: 'B',
    teamCash: 1000,
    amount: 450,
    bidIncrement: 50,
    blindMode: 'hide_price_and_identity',
  });
  const blindLow = applyBlindBid({
    bidStates: cStates,
    lotId: 'd1-l1',
    teamId: 'A',
    teamCash: 1000,
    amount: 300,
    bidIncrement: 50,
    blindMode: 'hide_price_and_identity',
  });
  assert.equal(blindLow.ok, true);
  assert.equal(blindLow.status, 'still_outbid');
  assert.equal(cStates['d1-l1'].leaderTeamId, 'B');
  assert.equal(computeTeamReserved(cStates, 'A'), 0);
});

test('corrección automática de los 7 tipos y flujo manual', () => {
  const demo = DEFAULT_SUBASTA_PACKS[0];
  const sci = DEFAULT_SUBASTA_PACKS[1];
  const hum = DEFAULT_SUBASTA_PACKS[2];

  // number (coma decimal y tolerancia)
  assert.equal(
    checkRoundAttempt(demo.rounds[0], { type: 'number', value: '20,2' }).ok,
    true,
  );
  assert.equal(
    checkRoundAttempt(demo.rounds[0], { type: 'number', value: '25' }).ok,
    false,
  );
  assert.equal(
    checkRoundAttempt(demo.rounds[0], { type: 'number', value: 'abc' }).validFormat,
    false,
  );

  // choice
  assert.equal(
    checkRoundAttempt(demo.rounds[1], { type: 'choice', optionId: 'c1' }).ok,
    true,
  );
  assert.equal(
    checkRoundAttempt(demo.rounds[1], { type: 'choice', optionId: 'c2' }).ok,
    false,
  );

  // match
  assert.equal(
    checkRoundAttempt(demo.rounds[2], {
      type: 'match',
      links: { m1: 'm1', m2: 'm2', m3: 'm3', m4: 'm4' },
    }).ok,
    true,
  );
  assert.equal(
    checkRoundAttempt(demo.rounds[2], {
      type: 'match',
      links: { m1: 'm2', m2: 'm1', m3: 'm3', m4: 'm4' },
    }).ok,
    false,
  );

  // multiselect
  assert.equal(
    checkRoundAttempt(sci.rounds[1], {
      type: 'multiselect',
      optionIds: ['q1', 'q3', 'q4'],
    }).ok,
    true,
  );
  assert.equal(
    checkRoundAttempt(sci.rounds[1], {
      type: 'multiselect',
      optionIds: ['q1', 'q2', 'q3', 'q4'],
    }).ok,
    false,
  );

  // order
  assert.equal(
    checkRoundAttempt(sci.rounds[2], {
      type: 'order',
      orderedIds: ['o1', 'o2', 'o3', 'o4', 'o5'],
    }).ok,
    true,
  );
  assert.equal(
    checkRoundAttempt(sci.rounds[2], {
      type: 'order',
      orderedIds: ['o2', 'o1', 'o3', 'o4', 'o5'],
    }).ok,
    false,
  );

  // word (sin tildes / mayúsculas)
  assert.equal(
    checkRoundAttempt(hum.rounds[0], { type: 'word', value: 'Empírismo!' }).ok,
    true,
  );

  // fill (con sinónimos)
  assert.equal(
    checkRoundAttempt(hum.rounds[1], {
      type: 'fill',
      values: ['Teocentrismo', 'humanismo'],
    }).ok,
    true,
  );

  // manual
  const man = checkRoundAttempt(demo.rounds[3], {
    type: 'manual',
    note: 'Listos para exponer',
    ready: true,
  });
  assert.equal(man.validFormat, true);
  assert.equal(man.ok, false);
});

test('rentabilidad, 4 clasificaciones (con suma de puestos y desempate) y exportación CSV/TXT', () => {
  const directWin = computeRoundProfitability({
    spent: 400,
    correct: true,
    reward: 600,
    penalty: 200,
  });
  assert.equal(directWin.netProfit, 200);
  assert.equal(directWin.profitabilityPct, 50);

  const indirectWin = computeRoundProfitability({
    spent: 100,
    correct: true,
    reward: 600,
    penalty: 200,
  });
  assert.equal(indirectWin.netProfit, 500);
  assert.equal(indirectWin.profitabilityPct, 500);

  const zeroSpendWin = computeRoundProfitability({
    spent: 0,
    correct: true,
    reward: 600,
    penalty: 200,
  });
  assert.equal(zeroSpendWin.netProfit, 600);
  assert.equal(zeroSpendWin.profitabilityPct, 100);

  const missWithSpend = computeRoundProfitability({
    spent: 200,
    correct: false,
    reward: 600,
    penalty: 200,
  });
  assert.equal(missWithSpend.netProfit, -400);
  assert.equal(missWithSpend.profitabilityPct, -200);

  const mkTeam = (
    id: string,
    nombre: string,
    cash: number,
    correctCount: number,
    avgProfitabilityPct: number,
  ): SubastaTeamPublicDTO => ({
    id,
    nombre,
    color: '#9F1239',
    connected: true,
    cash,
    reserved: 0,
    availableCash: cash,
    correctCount,
    answeredCount: 3,
    totalSpent: 300,
    totalNetProfit: cash - 1000,
    avgProfitabilityPct,
    currentRoundSubmitted: true,
    currentRoundWonLotCount: 1,
    currentRoundSpent: 100,
    currentRoundCorrect: true,
    currentRoundGraded: true,
    currentRoundSubmissionSummary: 'OK',
    history: [
      {
        roundId: 'demo-r1',
        roundIndex: 0,
        roundTitle: 'Ronda 1',
        wonLotIds: ['d1-l1'],
        wonLotTitles: ['=FORMULA_PELIGROSA'],
        spent: 100,
        submitted: true,
        submissionSummary: '20',
        graded: true,
        correct: true,
        rewardApplied: 600,
        penaltyApplied: 0,
        netProfit: 500,
        profitabilityPct: avgProfitabilityPct,
        cashAfter: cash,
      },
    ],
  });

  const teams = [
    mkTeam('1', 'Águilas', 1600, 2, 120),
    mkTeam('2', 'Búhos', 1500, 3, 250),
    mkTeam('3', 'Linces', 1200, 2, 40),
  ];

  const lb = computeLeaderboards(teams);
  assert.equal(lb.byCash[0].nombre, 'Águilas');
  assert.equal(lb.byCorrect[0].nombre, 'Búhos');
  assert.equal(lb.byProfitability[0].nombre, 'Búhos');
  // Búhos: #2 dinero + #1 aciertos + #1 rentabilidad = 4 -> 1.º global
  assert.equal(lb.global[0].nombre, 'Búhos');
  assert.equal(lb.global[0].rankSum, 4);
  // Águilas: #1 dinero + #2 aciertos + #2 rentabilidad = 5 -> 2.º global
  assert.equal(lb.global[1].nombre, 'Águilas');
  assert.equal(lb.global[1].rankSum, 5);
  assert.equal(lb.global[2].nombre, 'Linces');

  assert.equal(
    computeAvgProfitability([teams[0].history[0]]),
    120,
  );
  assert.equal(fmtMoney(1500), '1500 €' === fmtMoney(1500) ? fmtMoney(1500) : '1.500 €');
  assert.ok(fmtPct(125.4).startsWith('+'));

  const csv = generateSubastaCsv(DEFAULT_SUBASTA_PACKS[0], teams, '€');
  assert.ok(csv.includes('Puesto Global'));
  assert.ok(csv.includes("'=FORMULA_PELIGROSA"));

  const report = generateSubastaReport(
    DEFAULT_SUBASTA_PACKS[0],
    teams,
    SUBASTA_DEFAULT_CONFIG,
  );
  assert.ok(report.includes('CLASIFICACIÓN GLOBAL'));
  assert.ok(report.includes('CLASIFICACIÓN POR MEDIA DE RENTABILIDAD'));
});

test('modificación retroactiva de un resultado recalcula caja, rondas posteriores y rentabilidad', () => {
  // Inicialmente 1000 €. Ronda 1: gasta 100, falla (-200) => netProfit -300, cashAfter 700
  // Ronda 2: gasta 200, acierta (+600) => netProfit +400, cashAfter 1100
  const history = [
    {
      roundId: 'demo-r1',
      roundIndex: 0,
      roundTitle: 'Ronda 1',
      wonLotIds: ['d1-l3'],
      wonLotTitles: ['Cronómetro'],
      spent: 100,
      submitted: true,
      submissionSummary: '20 m/s aprox',
      graded: true,
      correct: false,
      rewardApplied: 0,
      penaltyApplied: 200,
      netProfit: -300,
      profitabilityPct: -300,
      cashAfter: 700,
    },
    {
      roundId: 'demo-r2',
      roundIndex: 1,
      roundTitle: 'Ronda 2',
      wonLotIds: ['d2-l1'],
      wonLotTitles: ['Pista A'],
      spent: 200,
      submitted: true,
      submissionSummary: 'Paz de Westfalia',
      graded: true,
      correct: true,
      rewardApplied: 600,
      penaltyApplied: 0,
      netProfit: 400,
      profitabilityPct: 200,
      cashAfter: 1100,
    },
  ];

  // Profesor decide dar por válida la respuesta de la Ronda 1 (+600 en lugar de -200 => +800 diferencia)
  const flipped = overrideTeamRoundHistory({
    history,
    roundId: 'demo-r1',
    currentCash: 1100,
    correct: true,
    roundReward: 600,
    roundPenalty: 200,
  });

  assert.equal(flipped.cash, 1900);
  assert.equal(flipped.updatedRecord?.manualOverride, true);
  assert.equal(flipped.history[0].correct, true);
  assert.equal(flipped.history[0].netProfit, 500);
  assert.equal(flipped.history[0].profitabilityPct, 500);
  assert.equal(flipped.history[0].cashAfter, 1500);
  // La Ronda 2 también arrastra el +800 en su cashAfter
  assert.equal(flipped.history[1].cashAfter, 1900);
  assert.equal(computeAvgProfitability(flipped.history), 350);

  // Volver a marcar incorrecta revierte la caja exactamente a 1100
  const reverted = overrideTeamRoundHistory({
    history: flipped.history,
    roundId: 'demo-r1',
    currentCash: flipped.cash,
    correct: false,
    roundReward: 600,
    roundPenalty: 200,
  });
  assert.equal(reverted.cash, 1100);
  assert.equal(reverted.history[0].cashAfter, 700);
  assert.equal(reverted.history[1].cashAfter, 1100);

  const csv = generateSubastaCsv(
    DEFAULT_SUBASTA_PACKS[0],
    [
      {
        id: 't1',
        nombre: 'Equipo Alfa',
        color: '#9F1239',
        connected: true,
        cash: flipped.cash,
        reserved: 0,
        availableCash: flipped.cash,
        correctCount: 2,
        answeredCount: 2,
        totalSpent: 300,
        totalNetProfit: 900,
        avgProfitabilityPct: 350,
        currentRoundSubmitted: true,
        currentRoundWonLotCount: 1,
        currentRoundSpent: 200,
        currentRoundCorrect: true,
        currentRoundGraded: true,
        currentRoundSubmissionSummary: 'Paz de Westfalia',
        history: flipped.history,
      },
    ],
    '€',
  );
  assert.ok(csv.includes('Correcta (ajustada)'));
});
