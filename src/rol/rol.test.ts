import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  analyzeStoryGraph,
  computeGridLayout,
  createEmptyStory,
  getAdjacentRooms,
  inferEndingType,
  parseStoryFile,
  serializeStoryFile,
  stripChallengeAnswer,
  validateStory,
} from './storyFormat';
import { CHALLENGE_TEMPLATES, instantiateChallengeTemplate } from './challengeTemplates';
import { getPublicClassCatalog, isValidPreferenceOrder } from './classes';
import { DEMO_TEST_STORY } from './demoTestStory';
import { buildTeams, type LobbyStudentInput } from './teamBuilder';
import {
  activateTeamPower,
  advanceTeamByChoice,
  castChallengeVote,
  castTeamVote,
  createTeamGameState,
  getTeamMovementOptions,
  resolveTeamChallenge,
} from './gameEngine';
import { buildScoresCsv, computeStudentScores } from './scoring';
import {
  appendTeamChatMessage,
  applySilencePenaltyOutcome,
  createSilencePenalty,
  MAX_CHAT_LENGTH,
  MAX_CHAT_MESSAGES,
  sanitizeChatText,
  SILENCE_GAMES,
  SILENCE_HP_PENALTY,
  type TeamChatMessage,
} from './silenceGames';
import { getAllSoundIds, getSoundRecipe, playRpgSound } from './soundEngine';
import {
  buildEditorDraftSnapshot,
  buildStudentFogMap,
  computeRemainingSeconds,
  formatTimerLabel,
  parseEditorDraftSnapshot,
} from './sessionExtras';

function makeSeededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

test('public class catalog strictly hides the rogue role', () => {
  const catalog = getPublicClassCatalog();
  assert.equal(catalog.length, 3);
  const ids = catalog.map((c) => c.id);
  assert.deepEqual(ids, ['caballero', 'mago', 'sanador']);
  assert.equal(
    catalog.some((c) => c.name.toLowerCase().includes('pícaro') || c.id === ('picaro' as string)),
    false,
  );
  assert.equal(isValidPreferenceOrder(['mago', 'caballero', 'sanador']), true);
  assert.equal(isValidPreferenceOrder(['mago', 'mago', 'sanador']), false);
  assert.equal(isValidPreferenceOrder(['picaro', 'mago', 'sanador']), false);
});

test('buildTeams creates balanced trios with no rogues when N % 3 === 0', () => {
  const students: LobbyStudentInput[] = [
    { id: '1', name: 'Ana', preferences: ['caballero', 'mago', 'sanador'] },
    { id: '2', name: 'Beto', preferences: ['mago', 'caballero', 'sanador'] },
    { id: '3', name: 'Clara', preferences: ['sanador', 'mago', 'caballero'] },
    { id: '4', name: 'Dani', preferences: ['caballero', 'sanador', 'mago'] },
    { id: '5', name: 'Elena', preferences: ['mago', 'sanador', 'caballero'] },
    { id: '6', name: 'Fede', preferences: ['sanador', 'caballero', 'mago'] },
  ];
  const res = buildTeams(students, makeSeededRng(42));
  assert.equal(res.baseTeamCount, 2);
  assert.equal(res.rogueCount, 0);
  assert.equal(res.firstChoiceMatches, 6);
  for (const t of res.teams) {
    assert.equal(t.members.length, 3);
    const roles = t.members.map((m) => m.roleClass).sort();
    assert.deepEqual(roles, ['caballero', 'mago', 'sanador']);
  }
});

test('buildTeams assigns leftover students to random teams as hidden picaros', () => {
  const students: LobbyStudentInput[] = Array.from({ length: 8 }, (_, i) => ({
    id: `s${i + 1}`,
    name: `Alumno ${i + 1}`,
    preferences: ['caballero', 'mago', 'sanador'],
  }));
  const res = buildTeams(students, makeSeededRng(123));
  assert.equal(res.baseTeamCount, 2);
  assert.equal(res.rogueCount, 2);
  const allMembers = res.teams.flatMap((t) => t.members);
  assert.equal(allMembers.length, 8);
  const rogues = allMembers.filter((m) => m.roleClass === 'picaro');
  assert.equal(rogues.length, 2);
  assert.ok(rogues.every((r) => r.isHiddenRole && r.preferenceRank === null));
  for (const t of res.teams) {
    assert.equal(t.members.length, 4);
    assert.equal(t.members.filter((m) => m.roleClass === 'caballero').length, 1);
    assert.equal(t.members.filter((m) => m.roleClass === 'mago').length, 1);
    assert.equal(t.members.filter((m) => m.roleClass === 'sanador').length, 1);
    assert.equal(t.members.filter((m) => m.roleClass === 'picaro').length, 1);
  }
});

test('storyFormat parses real attached Ignis adventure JSON and detects traps/loops', () => {
  const raw = fs.readFileSync(
    'public/assets/aistudio/El_Despertar_de_Ignis_La_Cripta_del_Sol_Rojo_785fc5c8.json',
    'utf8',
  );
  const parsed = parseStoryFile(raw);
  assert.equal(parsed.format, 'adventure-builder-story');
  assert.equal(parsed.story.title, 'El Despertar de Ignis: La Cripta del Sol Rojo');
  assert.equal(parsed.story.pages.length, 27);

  const graph = analyzeStoryGraph(parsed.story);
  assert.equal(graph.endingPageIds.length, 3);
  assert.ok(graph.backEdges.length > 0, 'Should detect labyrinth loop back-edges');
  assert.ok(graph.trapPageIds.size > 0, 'Should detect trap rooms');

  const issues = validateStory(parsed.story);
  assert.equal(
    issues.filter((i) => i.severity === 'error').length,
    0,
    'Reference story should have zero structural errors',
  );
});

test('serializeStoryFile round-trips cleanly', () => {
  const story = createEmptyStory('Mi Prueba', 'Profe');
  story.pages.push({
    id: 'end1',
    title: 'Fin',
    text: 'Victoria final.',
    isEnding: true,
    choices: [],
    position: { x: 400, y: 200 },
  });
  story.pages[0].choices.push({
    id: 'c1',
    text: 'Ir al final',
    leadsTo: 'end1',
  });
  const json = serializeStoryFile(story);
  const reparsed = parseStoryFile(json);
  assert.equal(reparsed.story.pages.length, 2);
  assert.equal(reparsed.story.pages[0].choices[0].leadsTo, 'end1');
});

test('gameEngine executes class powers, traps, shield blocking, healing, and rogue tools', () => {
  const story = createEmptyStory('Cripta Test', 'Test');
  story.pages = [
    {
      id: 'start',
      title: 'Inicio',
      text: 'Dos puertas.',
      isEnding: false,
      choices: [
        { id: 'c_ok', text: 'Segura', leadsTo: 'win' },
        { id: 'c_bad', text: 'Trampa', leadsTo: 'trap' },
      ],
    },
    {
      id: 'trap',
      title: 'Foso',
      text: 'Se activa una trampa de dardos.',
      isEnding: false,
      choices: [{ id: 'c_back', text: 'Volver', leadsTo: 'start' }],
    },
    {
      id: 'win',
      title: 'Victoria',
      text: 'Reclamáis el tesoro.',
      isEnding: true,
      choices: [],
    },
  ];
  story.firstPageId = 'start';

  const graph = analyzeStoryGraph(story);
  const built = buildTeams(
    [
      { id: 'k', name: 'Cab', preferences: ['caballero', 'mago', 'sanador'] },
      { id: 'm', name: 'Mag', preferences: ['mago', 'caballero', 'sanador'] },
      { id: 'h', name: 'San', preferences: ['sanador', 'mago', 'caballero'] },
      { id: 'r', name: 'Pic', preferences: ['caballero', 'mago', 'sanador'] },
    ],
    makeSeededRng(7),
  );
  const teamBuilt = built.teams[0];
  const state = createTeamGameState(teamBuilt, story, 1000);
  const knight = teamBuilt.members.find((m) => m.roleClass === 'caballero')!;
  const mage = teamBuilt.members.find((m) => m.roleClass === 'mago')!;
  const healer = teamBuilt.members.find((m) => m.roleClass === 'sanador')!;
  const rogue = teamBuilt.members.find((m) => m.roleClass === 'picaro')!;

  assert.equal(state.maxHp, 105); // 100 + 15 knight - 10 mage

  // Mage scans room
  const scanRes = activateTeamPower(state, graph, mage.id, 'vision_runica', 1100);
  assert.equal(scanRes.ok, true);
  assert.ok((state.hintsByPage['start'] ?? []).length === 1);

  // Knight raises shield and enters trap -> damage blocked
  const shieldRes = activateTeamPower(state, graph, knight.id, 'escudo', 1200);
  assert.equal(shieldRes.ok, true);
  const trapRes = advanceTeamByChoice(state, story, graph, 'c_bad', 1300);
  assert.equal(trapRes.ok, true);
  assert.equal(trapRes.shieldBlocked, true);
  assert.equal(state.hp, 105);

  // Rogue steps back from trap using Sombra Sigilosa
  const backRes = activateTeamPower(state, graph, rogue.id, 'sombra_sigilosa', 1400);
  assert.equal(backRes.ok, true);
  assert.equal(state.currentPageId, 'start');

  // Take trap without shield to lose HP (-15), then healer heals (capped at maxHp = +15)
  advanceTeamByChoice(state, story, graph, 'c_bad', 1500);
  assert.equal(state.hp, state.maxHp - 15);
  // Step back and hit trap a second time so deficit is 30 HP
  advanceTeamByChoice(state, story, graph, 'c_back', 1520);
  advanceTeamByChoice(state, story, graph, 'c_bad', 1540);
  assert.equal(state.hp, state.maxHp - 30);
  const beforeHeal = state.hp;
  const healRes = activateTeamPower(state, graph, healer.id, 'plegaria', 1600);
  assert.equal(healRes.ok, true);
  assert.equal(state.hp - beforeHeal, 20); // reduced by rogue distrust (20 instead of 25)

  // Return to start and use Ganzúa to eliminate trap choice
  advanceTeamByChoice(state, story, graph, 'c_back', 1700);
  const lockpickRes = activateTeamPower(state, graph, rogue.id, 'ganzua', 1800);
  assert.equal(lockpickRes.ok, true);
  assert.deepEqual(state.eliminatedChoicesByPage['start'], ['c_bad']);

  // Voting majority resolves immediately when 3 of 4 vote for c_ok
  const activeIds = teamBuilt.members.map((m) => m.id);
  const v1 = castTeamVote(state, knight.id, 'c_ok', activeIds, 'majority', ['c_ok', 'c_bad']);
  assert.equal(v1.resolvedChoiceId, null);
  castTeamVote(state, mage.id, 'c_ok', activeIds, 'majority', ['c_ok', 'c_bad']);
  const v3 = castTeamVote(state, healer.id, 'c_ok', activeIds, 'majority', ['c_ok', 'c_bad']);
  assert.equal(v3.resolvedChoiceId, 'c_ok');

  const winRes = advanceTeamByChoice(state, story, graph, 'c_ok', 1900);
  assert.equal(winRes.reachedEnding, true);
  assert.equal(state.status, 'ended');
});

test('DEMO_TEST_STORY is a valid 4x3 grid with aptitude challenges, good/bad endings, and 0 PV defeat', () => {
  const issues = validateStory(DEMO_TEST_STORY);
  assert.equal(
    issues.filter((i) => i.severity === 'error').length,
    0,
    'Demo test story must have zero structural errors',
  );
  const grid = computeGridLayout(DEMO_TEST_STORY);
  assert.equal(grid.hasExplicitGrid, true);
  assert.equal(grid.cols, 4);
  assert.equal(grid.rows, 3);

  const endings = DEMO_TEST_STORY.pages.filter((p) => p.isEnding);
  assert.equal(endings.filter((e) => inferEndingType(e) === 'good').length, 2);
  assert.equal(endings.filter((e) => inferEndingType(e) === 'bad').length, 2);

  // Verify orthogonal adjacency from A1 (only Este=A2 and Sur=B1)
  const startNeighbors = getAdjacentRooms(DEMO_TEST_STORY, 'p_a1', grid);
  assert.deepEqual(
    startNeighbors.map((n) => n.direction).sort(),
    ['Este', 'Sur'],
  );

  const graph = analyzeStoryGraph(DEMO_TEST_STORY);
  const built = buildTeams(
    [
      { id: 'a1', name: 'Ana', preferences: ['caballero', 'mago', 'sanador'] },
      { id: 'a2', name: 'Beto', preferences: ['mago', 'caballero', 'sanador'] },
      { id: 'a3', name: 'Clara', preferences: ['sanador', 'mago', 'caballero'] },
      { id: 'b1', name: 'Dani', preferences: ['caballero', 'mago', 'sanador'] },
      { id: 'b2', name: 'Elena', preferences: ['mago', 'caballero', 'sanador'] },
      { id: 'b3', name: 'Fede', preferences: ['sanador', 'mago', 'caballero'] },
    ],
    makeSeededRng(11),
  );
  const goodTeam = createTeamGameState(built.teams[0], DEMO_TEST_STORY, 1000);
  const deadTeam = createTeamGameState(built.teams[1], DEMO_TEST_STORY, 1000);

  // Team 1 moves East A1 -> A2 (triggers Math challenge), uses Visión Rúnica, answers correctly, reaches A4 (good ending)
  const startOpts = getTeamMovementOptions(goodTeam, DEMO_TEST_STORY, graph, grid);
  assert.equal(startOpts.length, 2);
  const eastMove = advanceTeamByChoice(goodTeam, DEMO_TEST_STORY, graph, 'grid_p_a2', 1100, grid);
  assert.equal(eastMove.triggeredChallenge, true);
  assert.equal(goodTeam.activeChallengePageId, 'p_a2');

  // Cannot leave while aptitude challenge is unresolved
  const blocked = advanceTeamByChoice(goodTeam, DEMO_TEST_STORY, graph, 'grid_p_a3', 1120, grid);
  assert.equal(blocked.ok, false);

  // Student DTO strips correctOptionIndex
  const strippedChallenge = stripChallengeAnswer(graph.pageMap.get('p_a2')!.challenge);
  assert.equal('correctOptionIndex' in (strippedChallenge as Record<string, unknown>), false);

  // Mage reveals clue for the challenge
  const mage1 = goodTeam.members.find((m) => m.roleClass === 'mago')!;
  const clueRes = activateTeamPower(goodTeam, graph, mage1.id, 'vision_runica', 1150);
  assert.equal(clueRes.ok, true);

  // Vote & answer Math challenge correctly (index 1: x = 7)
  castChallengeVote(goodTeam, mage1.id, 1, goodTeam.members.map((m) => m.id), 'majority', 4);
  const passRes = resolveTeamChallenge(goodTeam, DEMO_TEST_STORY, graph, 1, 1200);
  assert.equal(passRes.passed, true);
  assert.equal(goodTeam.challengesPassed, 1);

  // Move A2 -> A3 -> A4 (good ending)
  advanceTeamByChoice(goodTeam, DEMO_TEST_STORY, graph, 'grid_p_a3', 1250, grid);
  const endRes = advanceTeamByChoice(goodTeam, DEMO_TEST_STORY, graph, 'grid_p_a4', 1300, grid);
  assert.equal(endRes.reachedEnding, true);
  assert.equal(inferEndingType(graph.pageMap.get(goodTeam.currentPageId)), 'good');

  // Team 2 goes A1 -> B1 -> C1 (Logic challenge -60 PV), fails it -> B2/C2 lethal!
  advanceTeamByChoice(deadTeam, DEMO_TEST_STORY, graph, 'grid_p_b1', 1100, grid);
  advanceTeamByChoice(deadTeam, DEMO_TEST_STORY, graph, 'grid_p_c1', 1200, grid);
  const fail1 = resolveTeamChallenge(deadTeam, DEMO_TEST_STORY, graph, 0, 1250);
  assert.equal(fail1.passed, false);
  assert.equal(deadTeam.hp, deadTeam.maxHp - 60);

  // Move East C1 -> C2 (Lengua challenge -55 PV), fail it -> 0 PV defeat!
  advanceTeamByChoice(deadTeam, DEMO_TEST_STORY, graph, 'grid_p_c2', 1300, grid);
  const fail2 = resolveTeamChallenge(deadTeam, DEMO_TEST_STORY, graph, 0, 1350);
  assert.equal(fail2.defeated, true);
  assert.equal(deadTeam.status, 'defeated');
  assert.equal(deadTeam.hp, 0);

  // Score calculation & CSV export
  const scores = computeStudentScores([goodTeam, deadTeam], DEMO_TEST_STORY);
  assert.equal(scores.length, 6);
  const goodMageScore = scores.find((s) => s.studentId === mage1.id)!;
  const deadScore = scores.find((s) => s.teamId === deadTeam.id)!;
  assert.ok(goodMageScore.score > deadScore.score);

  const csv = buildScoresCsv({
    sessionId: 'S1',
    playedAt: '2026-12-23T12:00:00.000Z',
    roomCode: 'TEST',
    storyTitle: DEMO_TEST_STORY.title,
    storyAuthor: DEMO_TEST_STORY.author,
    teamCount: 2,
    studentCount: 6,
    students: scores,
  });
  assert.ok(csv.startsWith('\uFEFFFecha;Sala;Historia;Alumno;'));
});

test('CHALLENGE_TEMPLATES instantiate valid aptitude challenges across subjects', () => {
  assert.ok(CHALLENGE_TEMPLATES.length >= 6);
  for (const tpl of CHALLENGE_TEMPLATES) {
    const inst = instantiateChallengeTemplate(tpl, `test_${tpl.templateId}`);
    assert.ok(inst.question.length > 10);
    assert.ok(inst.options.length >= 2);
    assert.ok(inst.correctOptionIndex >= 0 && inst.correctOptionIndex < inst.options.length);
    assert.ok(inst.failureHpDelta < 0);
  }
});

test('SILENCE_GAMES create fast non-subject penalties and enforce HP outcome correctly', () => {
  assert.ok(SILENCE_GAMES.length >= 5);
  for (const cfg of SILENCE_GAMES) {
    assert.ok(cfg.durationSec >= 5 && cfg.durationSec <= 15);
    assert.equal(cfg.hpPenalty, SILENCE_HP_PENALTY);
  }

  const built = buildTeams(
    [
      { id: 's1', name: 'Ana', preferences: ['caballero', 'mago', 'sanador'] },
      { id: 's2', name: 'Beto', preferences: ['mago', 'caballero', 'sanador'] },
      { id: 's3', name: 'Clara', preferences: ['sanador', 'mago', 'caballero'] },
    ],
    makeSeededRng(7),
  );
  const team = createTeamGameState(built.teams[0], DEMO_TEST_STORY, 1000);
  const initialHp = team.hp;

  const p1 = createSilencePenalty('s1', team.id, { kind: 'rapid_tap', now: 2000 });
  assert.equal(p1.expiresAt, 2000 + p1.durationSec * 1000);

  // Passing costs 0 PV
  const passOutcome = applySilencePenaltyOutcome(team, p1, true, 'Ana', 3000);
  assert.equal(passOutcome.hpDelta, 0);
  assert.equal(team.hp, initialHp);

  // Failing costs SILENCE_HP_PENALTY PV
  const failOutcome = applySilencePenaltyOutcome(team, p1, false, 'Ana', 4000);
  assert.equal(failOutcome.hpDelta, -SILENCE_HP_PENALTY);
  assert.equal(team.hp, initialHp - SILENCE_HP_PENALTY);
  assert.equal(failOutcome.defeated, false);

  // Failing at low HP triggers 0 PV defeat
  team.hp = 5;
  const lethal = applySilencePenaltyOutcome(team, p1, false, 'Ana', 5000);
  assert.equal(lethal.defeated, true);
  assert.equal(team.hp, 0);
  assert.equal(team.status, 'defeated');
});

test('team chat sanitizes whitespace, rejects empty messages, and caps history', () => {
  assert.equal(sanitizeChatText('   \n\t  '), null);
  assert.equal(sanitizeChatText('  Hola   equipo\n! '), 'Hola equipo !');
  const longText = 'x'.repeat(MAX_CHAT_LENGTH + 50);
  assert.equal(sanitizeChatText(longText)?.length, MAX_CHAT_LENGTH);

  let msgs: TeamChatMessage[] = [];
  for (let i = 0; i < MAX_CHAT_MESSAGES + 10; i++) {
    msgs = appendTeamChatMessage(msgs, {
      id: `m-${i}`,
      teamId: 't1',
      senderId: 's1',
      senderName: 'Ana',
      senderRole: 'caballero',
      text: `msg ${i}`,
      timestamp: i,
    });
  }
  assert.equal(msgs.length, MAX_CHAT_MESSAGES);
  assert.equal(msgs[0].id, 'm-10');
});

test('soundEngine defines valid Web Audio recipes for every student and teacher event', () => {
  const ids = getAllSoundIds();
  assert.ok(ids.length >= 18);
  for (const id of ids) {
    const recipe = getSoundRecipe(id);
    assert.ok(recipe.length > 0, `Sound ${id} must have at least 1 tone step`);
    for (const step of recipe) {
      assert.ok(step.freqStart >= 40 && step.freqStart <= 4000);
      if (step.freqEnd !== undefined) {
        assert.ok(step.freqEnd >= 20 && step.freqEnd <= 4000);
      }
      assert.ok(step.durationSec > 0 && step.durationSec <= 1);
      assert.ok(step.gain > 0 && step.gain <= 0.25);
    }
    // Safe fallback when window/AudioContext does not exist (Node test runner)
    assert.equal(playRpgSound(id), false);
  }
});

test('buildStudentFogMap leaks zero unvisited room info and shows only adjacent ? exits', () => {
  const grid = computeGridLayout(DEMO_TEST_STORY);
  const graph = analyzeStoryGraph(DEMO_TEST_STORY);
  const fogStart = buildStudentFogMap(DEMO_TEST_STORY, grid, ['p_a1'], 'p_a1', graph);

  const explored = fogStart.cells.filter((c) => c.explored);
  const frontier = fogStart.cells.filter((c) => !c.explored);
  assert.equal(explored.length, 1);
  assert.equal(explored[0].coordLabel, 'A1');
  assert.equal(explored[0].isCurrent, true);
  assert.equal(frontier.length, 2);
  assert.deepEqual(
    frontier.map((c) => c.coordLabel).sort(),
    ['A2', 'B1'],
  );
  // Frontier cells must NEVER leak room titles
  for (const cell of frontier) {
    assert.equal(cell.label, undefined);
  }

  // Visiting A2 reveals A2 and expands frontier to A3 & B2
  const fogStep2 = buildStudentFogMap(DEMO_TEST_STORY, grid, ['p_a1', 'p_a2'], 'p_a2', graph);
  assert.equal(fogStep2.cells.filter((c) => c.explored).length, 2);
  assert.ok(fogStep2.edges.some((e) => e.explored));
  assert.deepEqual(
    fogStep2.cells
      .filter((c) => !c.explored)
      .map((c) => c.coordLabel)
      .sort(),
    ['A3', 'B2'],
  );
});

test('global timer math handles unlimited, running, paused, and expired states cleanly', () => {
  assert.equal(formatTimerLabel(null), 'Sin límite');
  assert.equal(formatTimerLabel(125), '02:05');
  assert.equal(formatTimerLabel(0), '00:00');

  assert.equal(
    computeRemainingSeconds({
      durationSeconds: null,
      startedAt: 1000,
      pausedAt: null,
      totalPausedMs: 0,
      now: 5000,
    }),
    null,
  );
  // 10 min running, 90s elapsed -> 510s left
  assert.equal(
    computeRemainingSeconds({
      durationSeconds: 600,
      startedAt: 0,
      pausedAt: null,
      totalPausedMs: 0,
      now: 90_000,
    }),
    510,
  );
  // Paused at 60s for 120s -> still 540s left
  assert.equal(
    computeRemainingSeconds({
      durationSeconds: 600,
      startedAt: 0,
      pausedAt: 60_000,
      totalPausedMs: 0,
      now: 180_000,
    }),
    540,
  );
  // Resumed with 120s total paused time at t=180s -> only 60s active elapsed -> 540s left
  assert.equal(
    computeRemainingSeconds({
      durationSeconds: 600,
      startedAt: 0,
      pausedAt: null,
      totalPausedMs: 120_000,
      now: 180_000,
    }),
    540,
  );
  // Expired clamps to 0
  assert.equal(
    computeRemainingSeconds({
      durationSeconds: 60,
      startedAt: 0,
      pausedAt: null,
      totalPausedMs: 0,
      now: 95_000,
    }),
    0,
  );
});

test('editor draft snapshot roundtrips cleanly and rejects corrupt data', () => {
  const story = createEmptyStory('Borrador de Prueba', 'Prof');
  const snap = buildEditorDraftSnapshot(story, new Date('2026-12-23T10:00:00.000Z'));
  const restored = parseEditorDraftSnapshot(JSON.stringify(snap));
  assert.ok(restored);
  assert.equal(restored.story.title, 'Borrador de Prueba');
  assert.equal(restored.snapshot.pageCount, story.pages.length);

  assert.equal(parseEditorDraftSnapshot(null), null);
  assert.equal(parseEditorDraftSnapshot('{corrupt json'), null);
  assert.equal(parseEditorDraftSnapshot(JSON.stringify({ title: 'no story' })), null);
});

test('extended scoring and CSV track challenges and silence penalties accurately', () => {
  const built = buildTeams(
    [
      { id: 's1', name: 'Ana', preferences: ['caballero', 'mago', 'sanador'] },
      { id: 's2', name: 'Beto', preferences: ['mago', 'caballero', 'sanador'] },
      { id: 's3', name: 'Clara', preferences: ['sanador', 'mago', 'caballero'] },
    ],
    makeSeededRng(3),
  );
  const team = createTeamGameState(built.teams[0], DEMO_TEST_STORY, 1000);
  team.challengesPassed = 2;
  team.challengesFailed = 1;

  const scores = computeStudentScores([team], DEMO_TEST_STORY, {
    s1: { passed: 1, failed: 2 }, // -6 penalty
    s2: { passed: 0, failed: 6 }, // capped at -12
  });
  const ana = scores.find((s) => s.studentId === 's1')!;
  const beto = scores.find((s) => s.studentId === 's2')!;
  const clara = scores.find((s) => s.studentId === 's3')!;

  assert.equal(ana.challengesPassed, 2);
  assert.equal(ana.challengesFailed, 1);
  assert.equal(ana.silencePassed, 1);
  assert.equal(ana.silenceFailed, 2);
  assert.equal(ana.scoreBreakdown.silencePenalty, -6);
  assert.equal(beto.scoreBreakdown.silencePenalty, -12);
  assert.equal(clara.scoreBreakdown.silencePenalty, 0);
  assert.ok(clara.score > ana.score);
  assert.ok(ana.score > beto.score);

  const csv = buildScoresCsv({
    sessionId: 'EXT1',
    playedAt: '2026-12-23T12:00:00.000Z',
    roomCode: 'TEST',
    storyTitle: DEMO_TEST_STORY.title,
    storyAuthor: DEMO_TEST_STORY.author,
    teamCount: 1,
    studentCount: 3,
    endedEarly: true,
    endedReason: 'teacher_closed',
    students: scores,
  });
  assert.ok(csv.includes('Pruebas superadas;Pruebas falladas;Silencio superados;Silencio fallados'));
  assert.ok(csv.includes(';2;1;1;2;'));
});



