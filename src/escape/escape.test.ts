import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_ESCAPE_PACKS, getDefaultEscapePackById } from './defaultPacks.ts';
import {
  checkLockAttempt,
  computeLockSummaries,
  computeTeamEffectiveTimeSec,
  computeTeamScore,
  formatClockEscape,
  formatDurationLabel,
  generateEscapeCsv,
  generateEscapeReport,
  lockTypeLabel,
  normalizeCodeAnswer,
  normalizeTextAnswer,
  pluralizeEs,
  safeImageUrl,
  sortEscapeRanking,
} from './escapeLogic.ts';
import {
  parseEscapePackJson,
  seededShuffle,
  serializeEscapePackJson,
  slugifyEscapeFilename,
  toPublicEscapeLock,
  validateAndNormalizeEscapePack,
} from './packFormat.ts';
import type { EscapeTeamPublicDTO } from './protocol.ts';

test('default escape packs are valid and cover all lock mechanics', () => {
  assert.ok(DEFAULT_ESCAPE_PACKS.length >= 3);
  const seenTypes = new Set<string>();
  for (const pack of DEFAULT_ESCAPE_PACKS) {
    const res = validateAndNormalizeEscapePack(pack);
    assert.equal(res.valid, true, `Pack ${pack.id} failed validation: ${res.errors.join(', ')}`);
    assert.ok(pack.locks.length >= 4 && pack.locks.length <= 6);
    for (const lock of pack.locks) {
      seenTypes.add(lock.type);
    }
  }
  assert.deepEqual(
    [...seenTypes].sort(),
    ['code', 'match', 'order', 'word'],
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
  assert.equal(lockTypeLabel('order'), 'Secuencia');
  assert.equal(lockTypeLabel('match'), 'Conexiones');

  assert.equal(normalizeTextAnswer('  ¡La Fotosíntesis!  '), 'la fotosintesis');
  assert.equal(normalizeCodeAnswer(' 6-8 1 '), '681');
  assert.equal(safeImageUrl('https://example.com/map.png'), 'https://example.com/map.png');
  assert.equal(safeImageUrl('javascript:alert(1)'), null);
  assert.equal(safeImageUrl('data:image/png;base64,AAAA'), 'data:image/png;base64,AAAA');
});

test('checkLockAttempt validates code, word, order, and match locks', () => {
  const lab = DEFAULT_ESCAPE_PACKS[0];
  const [codeLock, wordLock, orderLock, matchLock] = lab.locks;

  assert.equal(checkLockAttempt(codeLock, { type: 'code', value: '681' }).ok, true);
  assert.equal(checkLockAttempt(codeLock, { type: 'code', value: '6-8-1' }).ok, true);
  assert.equal(checkLockAttempt(codeLock, { type: 'code', value: '999' }).ok, false);
  assert.equal(checkLockAttempt(codeLock, { type: 'code', value: '  ' }).ok, false);

  assert.equal(checkLockAttempt(wordLock, { type: 'word', value: 'Fotosíntesis' }).ok, true);
  assert.equal(checkLockAttempt(wordLock, { type: 'word', value: 'la fotosintesis' }).ok, true);
  assert.equal(checkLockAttempt(wordLock, { type: 'word', value: 'respiración' }).ok, false);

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

test('toPublicEscapeLock strips solutions and unrevealed hints and shuffles deterministically', () => {
  const lab = DEFAULT_ESCAPE_PACKS[0];
  const pubCode = toPublicEscapeLock(lab.locks[0], 'seed-abc', ['h-lab-1-a'], 15);
  assert.equal('solution' in pubCode, false);
  assert.equal(pubCode.hints[0].revealed, true);
  assert.ok(pubCode.hints[0].text && pubCode.hints[0].text.length > 0);
  assert.equal(pubCode.hints[1].revealed, false);
  assert.equal(pubCode.hints[1].text, null);

  const pubWord = toPublicEscapeLock(lab.locks[1], 'seed-abc', [], 15);
  assert.equal('acceptedAnswers' in pubWord, false);

  const orderLock = lab.locks[2];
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
});

test('scoring, ranking, lock summaries, CSV and TXT report work cleanly', () => {
  assert.equal(computeTeamEffectiveTimeSec(300, 45), 345);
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
  const teams: EscapeTeamPublicDTO[] = [
    {
      id: 't2',
      nombre: '=Equipo Beta',
      color: '#0284C7',
      connected: true,
      currentLockIdx: 2,
      solvedCount: 2,
      totalLocks: 5,
      failedAttempts: 3,
      hintsUsed: 1,
      totalPenaltySec: 90,
      escaped: false,
      escapedElapsedSec: null,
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
      currentLockIdx: 5,
      solvedCount: 5,
      totalLocks: 5,
      failedAttempts: 0,
      hintsUsed: 0,
      totalPenaltySec: 0,
      escaped: true,
      escapedElapsedSec: 400,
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
  assert.equal(summaries.length, 5);
  assert.equal(summaries[0].solvedBy, 2);
  assert.equal(summaries[4].solvedBy, 1);

  const csv = generateEscapeCsv(pack, teams);
  assert.ok(csv.includes('Equipo Alfa'));
  assert.ok(csv.includes("'=Equipo Beta"));

  const report = generateEscapeReport(pack, teams, 600);
  assert.ok(report.includes('INFORME DE SALA DE ESCAPE'));
  assert.ok(report.includes('Equipo Alfa'));
  assert.ok(report.includes('CLAVES Y EXPLICACIONES'));
});
