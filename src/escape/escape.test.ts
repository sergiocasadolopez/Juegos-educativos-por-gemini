import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_ESCAPE_PACKS, getDefaultEscapePackById } from './defaultPacks.ts';
import {
  checkLockAttempt,
  computeLockSummaries,
  computeDisplayedTeamRemainingSec,
  computeTeamEffectiveTimeSec,
  computeTeamRemainingSec,
  computeTeamScore,
  formatClockEscape,
  formatDurationLabel,
  formatPenaltyLabel,
  generateEscapeCsv,
  generateEscapeReport,
  lockTypeLabel,
  normalizeCodeAnswer,
  normalizeTextAnswer,
  parseDecimalNumber,
  pluralizeEs,
  safeImageUrl,
  sortEscapeRanking,
  splitFillTemplate,
} from './escapeLogic.ts';
import {
  parseEscapePackJson,
  seededShuffle,
  serializeEscapePackJson,
  slugifyEscapeFilename,
  toPublicEscapeLock,
  validateAndNormalizeEscapePack,
} from './packFormat.ts';
import { ESCAPE_MAX_LOCKS, type EscapeTeamPublicDTO } from './protocol.ts';

test('default escape packs are valid and cover all 8 lock mechanics', () => {
  assert.ok(DEFAULT_ESCAPE_PACKS.length >= 3);
  const seenTypes = new Set<string>();
  for (const pack of DEFAULT_ESCAPE_PACKS) {
    const res = validateAndNormalizeEscapePack(pack);
    assert.equal(res.valid, true, `Pack ${pack.id} failed validation: ${res.errors.join(', ')}`);
    assert.ok(pack.locks.length >= 4 && pack.locks.length <= ESCAPE_MAX_LOCKS);
    for (const lock of pack.locks) {
      seenTypes.add(lock.type);
    }
  }
  assert.deepEqual(
    [...seenTypes].sort(),
    ['choice', 'code', 'fill', 'match', 'multiselect', 'number', 'order', 'word'],
  );
  assert.equal(getDefaultEscapePackById('historia-geo').id, 'historia-geo');
  assert.equal(getDefaultEscapePackById('inexistente').id, DEFAULT_ESCAPE_PACKS[0].id);
});

test('formatting and normalization helpers work consistently', () => {
  assert.equal(formatClockEscape(0), '00:00');
  assert.equal(formatClockEscape(125), '02:05');
  assert.equal(formatDurationLabel(45), '45s');
  assert.equal(formatDurationLabel(120), '2 min');
  assert.equal(formatDurationLabel(95), '1 min 35s');
  assert.equal(pluralizeEs(1, 'pista', 'pistas'), '1 pista');
  assert.equal(pluralizeEs(3, 'pista', 'pistas'), '3 pistas');
  assert.equal(lockTypeLabel('code'), 'Código');
  assert.equal(lockTypeLabel('word'), 'Palabra clave');
  assert.equal(lockTypeLabel('number'), 'Cálculo numérico');
  assert.equal(lockTypeLabel('choice'), 'Opción múltiple');
  assert.equal(lockTypeLabel('multiselect'), 'Selección múltiple');
  assert.equal(lockTypeLabel('fill'), 'Completar huecos');
  assert.equal(lockTypeLabel('order'), 'Secuencia');
  assert.equal(lockTypeLabel('match'), 'Conexiones');

  assert.equal(parseDecimalNumber(' 2,5 '), 2.5);
  assert.equal(parseDecimalNumber('-3.75'), -3.75);
  assert.equal(parseDecimalNumber('abc'), null);
  assert.deepEqual(splitFillTemplate('A {{x}} B {{y}} C'), {
    segments: ['A ', ' B ', ' C'],
    blankCount: 2,
  });

  assert.equal(normalizeTextAnswer('  ¡La Fotosíntesis!  '), 'la fotosintesis');
  assert.equal(normalizeCodeAnswer(' 6-8 1 '), '681');
  assert.equal(safeImageUrl('https://example.com/map.png'), 'https://example.com/map.png');
  assert.equal(safeImageUrl('javascript:alert(1)'), null);
  assert.equal(safeImageUrl('data:image/png;base64,AAAA'), 'data:image/png;base64,AAAA');
});

test('checkLockAttempt validates all 8 lock mechanics including number, choice, multiselect, and fill', () => {
  const lab = DEFAULT_ESCAPE_PACKS[0];
  const codeLock = lab.locks.find((l) => l.type === 'code')!;
  const wordLock = lab.locks.find((l) => l.type === 'word')!;
  const numberLock = lab.locks.find((l) => l.type === 'number')!;
  const choiceLock = lab.locks.find((l) => l.type === 'choice')!;
  const multiLock = lab.locks.find((l) => l.type === 'multiselect')!;
  const fillLock = lab.locks.find((l) => l.type === 'fill')!;
  const orderLock = lab.locks.find((l) => l.type === 'order')!;
  const matchLock = lab.locks.find((l) => l.type === 'match')!;

  assert.equal(checkLockAttempt(codeLock, { type: 'code', value: '681' }).ok, true);
  assert.equal(checkLockAttempt(codeLock, { type: 'code', value: '6-8-1' }).ok, true);
  assert.equal(checkLockAttempt(codeLock, { type: 'code', value: '999' }).ok, false);
  assert.equal(checkLockAttempt(codeLock, { type: 'code', value: '  ' }).ok, false);

  assert.equal(checkLockAttempt(wordLock, { type: 'word', value: 'Fotosíntesis' }).ok, true);
  assert.equal(checkLockAttempt(wordLock, { type: 'word', value: 'la fotosintesis' }).ok, true);
  assert.equal(checkLockAttempt(wordLock, { type: 'word', value: 'respiración' }).ok, false);

  // Number (comma/dot decimals + tolerance)
  assert.equal(checkLockAttempt(numberLock, { type: 'number', value: '2,5' }).ok, true);
  assert.equal(checkLockAttempt(numberLock, { type: 'number', value: '2.54' }).ok, true);
  assert.equal(checkLockAttempt(numberLock, { type: 'number', value: '2.9' }).ok, false);
  assert.equal(checkLockAttempt(numberLock, { type: 'number', value: 'dos' }).ok, false);

  // Choice
  assert.equal(checkLockAttempt(choiceLock, { type: 'choice', optionId: 'op-sub' }).ok, true);
  assert.equal(checkLockAttempt(choiceLock, { type: 'choice', optionId: 'op-fus' }).ok, false);
  assert.equal(checkLockAttempt(choiceLock, { type: 'choice', optionId: '' }).ok, false);

  // Multi-select
  assert.equal(
    checkLockAttempt(multiLock, { type: 'multiselect', optionIds: ['gn-he', 'gn-ne', 'gn-ar'] }).ok,
    true,
  );
  const partialMulti = checkLockAttempt(multiLock, {
    type: 'multiselect',
    optionIds: ['gn-he', 'gn-ne'],
  });
  assert.equal(partialMulti.ok, false);
  assert.equal(partialMulti.matchedCount, 2);
  assert.equal(
    checkLockAttempt(multiLock, {
      type: 'multiselect',
      optionIds: ['gn-he', 'gn-ne', 'gn-ar', 'gn-o'],
    }).ok,
    false,
  );

  // Fill-in-the-blanks
  assert.equal(
    checkLockAttempt(fillLock, { type: 'fill', values: ['Newton', 'fuerza', 'MASA'] }).ok,
    true,
  );
  const partialFill = checkLockAttempt(fillLock, {
    type: 'fill',
    values: ['Newton', 'energía', 'masa'],
  });
  assert.equal(partialFill.ok, false);
  assert.equal(partialFill.matchedCount, 2);
  assert.equal(
    checkLockAttempt(fillLock, { type: 'fill', values: ['Newton', ''] }).ok,
    false,
  );

  // Order
  assert.equal(
    checkLockAttempt(orderLock, { type: 'order', orderedIds: ['obs', 'hip', 'exp', 'ana'] }).ok,
    true,
  );
  const partialOrder = checkLockAttempt(orderLock, {
    type: 'order',
    orderedIds: ['obs', 'exp', 'hip', 'ana'],
  });
  assert.equal(partialOrder.ok, false);
  assert.equal(partialOrder.matchedCount, 2);
  assert.equal(
    checkLockAttempt(orderLock, { type: 'order', orderedIds: ['obs', 'obs', 'exp', 'ana'] }).ok,
    false,
  );

  // Match
  assert.equal(
    checkLockAttempt(matchLock, {
      type: 'match',
      links: { 'p-f': 'p-f', 'p-e': 'p-e', 'p-p': 'p-p', 'p-pr': 'p-pr' },
    }).ok,
    true,
  );
  const partialMatch = checkLockAttempt(matchLock, {
    type: 'match',
    links: { 'p-f': 'p-f', 'p-e': 'p-p', 'p-p': 'p-e', 'p-pr': 'p-pr' },
  });
  assert.equal(partialMatch.ok, false);
  assert.equal(partialMatch.matchedCount, 2);
  assert.equal(
    checkLockAttempt(matchLock, { type: 'match', links: { 'p-f': 'p-f' } }).ok,
    false,
  );
  assert.equal(
    checkLockAttempt(codeLock, { type: 'word', value: '681' }).ok,
    false,
  );
});

test('toPublicEscapeLock strips solutions and unrevealed hints across all 8 types', () => {
  const lab = DEFAULT_ESCAPE_PACKS[0];
  const pubCode = toPublicEscapeLock(lab.locks[0], 'seed-abc', ['h-lab-1-a'], 15);
  assert.equal('solution' in pubCode, false);
  assert.equal(pubCode.hints[0].revealed, true);
  assert.ok(pubCode.hints[0].text && pubCode.hints[0].text.length > 0);
  assert.equal(pubCode.hints[1].revealed, false);
  assert.equal(pubCode.hints[1].text, null);

  const pubWord = toPublicEscapeLock(lab.locks[1], 'seed-abc', [], 15);
  assert.equal('acceptedAnswers' in pubWord, false);

  const numLock = lab.locks.find((l) => l.type === 'number')!;
  const pubNum = toPublicEscapeLock(numLock, 'seed-abc', [], 15);
  assert.equal('solution' in pubNum, false);
  assert.equal('tolerance' in pubNum, false);
  assert.equal(pubNum.type === 'number' ? pubNum.unit : '', 'g/cm³');

  const choiceLock = lab.locks.find((l) => l.type === 'choice')!;
  const pubChoice = toPublicEscapeLock(choiceLock, 'seed-abc', [], 15);
  assert.equal('correctOptionId' in pubChoice, false);

  const multiLock = lab.locks.find((l) => l.type === 'multiselect')!;
  const pubMulti = toPublicEscapeLock(multiLock, 'seed-abc', [], 15);
  assert.equal('correctOptionIds' in pubMulti, false);
  assert.equal(pubMulti.type === 'multiselect' ? pubMulti.expectedCountHint : 0, 3);

  const fillLock = lab.locks.find((l) => l.type === 'fill')!;
  const pubFill = toPublicEscapeLock(fillLock, 'seed-abc', [], 15);
  assert.equal('answers' in pubFill, false);
  assert.equal(pubFill.type === 'fill' ? pubFill.blankCount : 0, 3);

  const orderLock = lab.locks.find((l) => l.type === 'order')!;
  const pubOrder = toPublicEscapeLock(orderLock, 'seed-abc', [], 15);
  assert.equal(pubOrder.type, 'order');
  if (orderLock.type === 'order' && pubOrder.type === 'order') {
    const orig = orderLock.items.map((x) => x.id).join(',');
    const shuf = pubOrder.items.map((x) => x.id).join(',');
    assert.notEqual(shuf, orig);
  }

  const arr = ['a', 'b', 'c', 'd'];
  assert.deepEqual(seededShuffle(arr, 'same-seed'), seededShuffle(arr, 'same-seed'));
});

test('pack validation rejects malformed packs and round-trips valid JSON', () => {
  const bad = validateAndNormalizeEscapePack({
    title: 'A',
    locks: [],
  });
  assert.equal(bad.valid, false);
  assert.ok(bad.errors.length >= 2);

  const badUrl = validateAndNormalizeEscapePack({
    title: 'Prueba URL',
    locks: [
      {
        type: 'code',
        title: 'Uno',
        prompt: 'Introduce clave',
        solution: '12',
        clueImageUrl: 'javascript:evil()',
      },
      {
        type: 'word',
        title: 'Dos',
        prompt: 'Escribe respuesta',
        acceptedAnswers: ['ok'],
      },
    ],
  });
  assert.equal(badUrl.valid, false);

  const original = DEFAULT_ESCAPE_PACKS[1];
  const json = serializeEscapePackJson(original);
  const parsed = parseEscapePackJson(json);
  assert.equal(parsed.valid, true);
  assert.equal(parsed.pack?.title, original.title);
  assert.equal(parsed.pack?.locks.length, original.locks.length);

  assert.equal(parseEscapePackJson('{invalido').valid, false);
  assert.equal(slugifyEscapeFilename('Cámara de Lengua & Filosofía!'), 'camara-de-lengua-filosofia');

  // Accepts 20 locks and rejects 21 locks
  const twentyLocks = Array.from({ length: ESCAPE_MAX_LOCKS }, (_, i) => ({
    id: `l-${i + 1}`,
    type: 'number',
    title: `Reto ${i + 1}`,
    subject: 'Mates',
    prompt: `¿Cuánto es ${i + 1} × 2?`,
    solution: (i + 1) * 2,
    tolerance: 0,
  }));
  const valid20 = validateAndNormalizeEscapePack({
    title: 'Maratón de 20 candados',
    locks: twentyLocks,
  });
  assert.equal(valid20.valid, true);
  assert.equal(valid20.pack?.locks.length, 20);

  const invalid21 = validateAndNormalizeEscapePack({
    title: 'Demasiados candados',
    locks: [
      ...twentyLocks,
      {
        id: 'l-21',
        type: 'code',
        title: 'Extra',
        prompt: 'Extra',
        solution: '1',
      },
    ],
  });
  assert.equal(invalid21.valid, false);

  // Round-trip 8-lock pack with synonyms in fill
  const fillPack = DEFAULT_ESCAPE_PACKS[1];
  const parsedFill = parseEscapePackJson(serializeEscapePackJson(fillPack));
  assert.equal(parsedFill.valid, true);
  const fillLock = parsedFill.pack?.locks.find((l) => l.type === 'fill');
  assert.ok(fillLock && fillLock.type === 'fill');
  assert.equal(checkLockAttempt(fillLock, { type: 'fill', values: ['colon', '1492'] }).ok, true);
  assert.equal(checkLockAttempt(fillLock, { type: 'fill', values: ['Colón', '1492'] }).ok, true);
});

test('scoring, ranking, lock summaries, CSV and TXT report work cleanly', () => {
  assert.equal(computeTeamEffectiveTimeSec(300, 45), 345);
  assert.equal(computeTeamRemainingSec(1500, 60), 1440);
  assert.equal(computeTeamRemainingSec(30, 60), 0);
  assert.equal(formatPenaltyLabel(0), '0s');
  assert.equal(formatPenaltyLabel(15), '-15s');
  assert.equal(
    computeDisplayedTeamRemainingSec(
      { escaped: false, remainingSec: 900, totalPenaltySec: 75 },
      900,
    ),
    825,
  );
  assert.equal(
    computeDisplayedTeamRemainingSec(
      { escaped: true, remainingSec: 1100, totalPenaltySec: 45 },
      900,
    ),
    1100,
  );
  const highScore = computeTeamScore({
    solvedCount: 5,
    totalLocks: 5,
    escaped: true,
    effectiveTimeSec: 300,
    durationSec: 1200,
    failedAttempts: 0,
    hintsUsed: 0,
  });
  const lowScore = computeTeamScore({
    solvedCount: 2,
    totalLocks: 5,
    escaped: false,
    effectiveTimeSec: 1200,
    durationSec: 1200,
    failedAttempts: 5,
    hintsUsed: 2,
  });
  assert.ok(highScore > lowScore);
  assert.ok(highScore <= 1000 && lowScore >= 0);

  const pack = DEFAULT_ESCAPE_PACKS[0];
  const totalLocks = pack.locks.length;
  const teams: EscapeTeamPublicDTO[] = [
    {
      id: 't2',
      nombre: '=Equipo Beta',
      color: '#0284C7',
      connected: true,
      currentLockIdx: 2,
      solvedCount: 2,
      totalLocks,
      failedAttempts: 3,
      hintsUsed: 1,
      totalPenaltySec: 90,
      escaped: false,
      timedOut: false,
      escapedElapsedSec: null,
      escapedRemainingSec: null,
      remainingSec: 810,
      effectiveTimeSec: 690,
      score: 210,
      lockStates: pack.locks.map((l, idx) => ({
        lockId: l.id,
        solved: idx < 2,
        attempts: idx < 2 ? 2 : idx === 2 ? 1 : 0,
        wrongAttempts: idx === 0 ? 1 : idx === 1 ? 1 : idx === 2 ? 1 : 0,
        hintsUsed: idx === 1 ? 1 : 0,
        revealedHintIds: idx === 1 ? [l.hints[0].id] : [],
        penaltySec: idx === 1 ? 60 : 15,
        solvedAtElapsedSec: idx < 2 ? (idx + 1) * 120 : null,
        lastFeedback: null,
      })),
    },
    {
      id: 't1',
      nombre: 'Equipo Alfa',
      color: '#0D9488',
      connected: true,
      currentLockIdx: totalLocks,
      solvedCount: totalLocks,
      totalLocks,
      failedAttempts: 0,
      hintsUsed: 0,
      totalPenaltySec: 0,
      escaped: true,
      timedOut: false,
      escapedElapsedSec: 400,
      escapedRemainingSec: 1100,
      remainingSec: 1100,
      effectiveTimeSec: 400,
      score: 960,
      lockStates: pack.locks.map((l, idx) => ({
        lockId: l.id,
        solved: true,
        attempts: 1,
        wrongAttempts: 0,
        hintsUsed: 0,
        revealedHintIds: [],
        penaltySec: 0,
        solvedAtElapsedSec: (idx + 1) * 80,
        lastFeedback: null,
      })),
    },
  ];

  const ranked = sortEscapeRanking(teams);
  assert.equal(ranked[0].id, 't1');

  const summaries = computeLockSummaries(pack.locks, ranked);
  assert.equal(summaries.length, totalLocks);
  assert.equal(summaries[0].solvedBy, 2);
  assert.equal(summaries[totalLocks - 1].solvedBy, 1);

  const csv = generateEscapeCsv(pack, teams);
  assert.ok(csv.includes('Equipo Alfa'));
  assert.ok(csv.includes("'=Equipo Beta"));
  assert.ok(csv.includes('Tiempo restante'));

  const report = generateEscapeReport(pack, teams, 600);
  assert.ok(report.includes('INFORME DE SALA DE ESCAPE'));
  assert.ok(report.includes('Equipo Alfa'));
  assert.ok(report.includes('penalización -90s'));
  assert.ok(report.includes('Restante: 13:30'));
  assert.ok(report.includes('CLAVES Y EXPLICACIONES'));
});
