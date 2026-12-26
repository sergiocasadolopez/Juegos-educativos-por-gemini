import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeStoryGraph,
  computeAutoLayout,
  computeGridLayout,
  computeNormalizedPositions,
  createEmptyStory,
  getAdjacentRooms,
  getCardinalDirection,
  getGridCoordinateLabel,
  getPageDisplayLabel,
  inferEndingType,
  parseStoryFile,
  serializeStoryFile,
  stripChallengeAnswer,
  stripImagesFromStory,
  validateStory,
  type StoryData,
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
  forceMoveTeam,
  getTeamMovementOptions,
  resolveTeamChallenge,
} from './gameEngine';
import {
  buildCumulativeHistoryCsv,
  buildResultsJson,
  buildResultsTextSummary,
  buildScoresCsv,
  buildScoresFilename,
  computeStudentScores,
  loadSavedSessions,
  saveSessionToHistory,
  SESSION_HISTORY_STORAGE_KEY,
} from './scoring';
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
import {
  getAllSoundIds,
  getSoundRecipe,
  loadSoundMuted,
  playRpgSound,
  saveSoundMuted,
  setSoundMuted,
} from './soundEngine';
import {
  buildEditorDraftSnapshot,
  buildStudentFogMap,
  clearEditorDraft,
  computeRemainingSeconds,
  EDITOR_DRAFT_STORAGE_KEY,
  formatTimerLabel,
  loadEditorDraft,
  parseEditorDraftSnapshot,
  saveEditorDraft,
} from './sessionExtras';

function makeSeededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

function createMockLocalStorage(opts?: { throwOnGet?: boolean; throwOnSet?: boolean; throwOnRemove?: boolean }) {
  const store = new Map<string, string>();
  return {
    getItem(k: string) {
      if (opts?.throwOnGet) throw new Error('storage blocked');
      return store.has(k) ? store.get(k)! : null;
    },
    setItem(k: string, v: string) {
      if (opts?.throwOnSet) throw new Error('quota exceeded');
      store.set(k, v);
    },
    removeItem(k: string) {
      if (opts?.throwOnRemove) throw new Error('remove blocked');
      store.delete(k);
    },
    store,
  };
}

function withMockWindow(mockWin: unknown, fn: () => void): void {
  const orig = (globalThis as { window?: unknown }).window;
  (globalThis as { window?: unknown }).window = mockWin;
  try {
    fn();
  } finally {
    (globalThis as { window?: unknown }).window = orig;
  }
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

test('buildTeams handles empty, 1-2 players, balanced trios, 2-opt swaps, leftovers, and >12 teams', () => {
  const empty = buildTeams([]);
  assert.equal(empty.totalStudents, 0);
  assert.equal(empty.teams.length, 0);

  // 1-2 players small-group fallback
  const duo = buildTeams(
    [
      { id: '1', name: 'Ana', preferences: ['caballero', 'mago', 'sanador'] },
      { id: '2', name: 'Beto', preferences: ['caballero', 'mago', 'sanador'] },
    ],
    makeSeededRng(1),
  );
  assert.equal(duo.baseTeamCount, 1);
  assert.equal(duo.rogueCount, 0);
  assert.equal(duo.teams[0].members.length, 2);

  // Balanced trios (N % 3 === 0)
  const six: LobbyStudentInput[] = [
    { id: '1', name: 'Ana', preferences: ['caballero', 'mago', 'sanador'] },
    { id: '2', name: 'Beto', preferences: ['mago', 'caballero', 'sanador'] },
    { id: '3', name: 'Clara', preferences: ['sanador', 'mago', 'caballero'] },
    { id: '4', name: 'Dani', preferences: ['caballero', 'sanador', 'mago'] },
    { id: '5', name: 'Elena', preferences: ['mago', 'sanador', 'caballero'] },
    { id: '6', name: 'Fede', preferences: ['sanador', 'caballero', 'mago'] },
  ];
  const res6 = buildTeams(six, makeSeededRng(42));
  assert.equal(res6.baseTeamCount, 2);
  assert.equal(res6.rogueCount, 0);
  assert.equal(res6.firstChoiceMatches, 6);

  // Force greedy fallback & 2-opt swap improvement with conflicting preferences
  const swapped: LobbyStudentInput[] = [
    { id: '1', name: 'S1', preferences: ['caballero', 'mago', 'sanador'] },
    { id: '2', name: 'S2', preferences: ['caballero', 'mago', 'sanador'] },
    { id: '3', name: 'S3', preferences: ['caballero', 'mago', 'sanador'] },
    { id: '4', name: 'S4', preferences: ['sanador', 'mago', 'caballero'] },
    { id: '5', name: 'S5', preferences: ['mago', 'sanador', 'caballero'] },
    { id: '6', name: 'S6', preferences: ['sanador', 'caballero', 'mago'] },
  ];
  const resSwap = buildTeams(swapped, makeSeededRng(9));
  assert.equal(resSwap.teams.length, 2);
  assert.ok(resSwap.firstChoiceMatches >= 4);

  // Explicit 2-opt swap case: student with preference for sanador forced into caballero then swapped
  const forceSwap: LobbyStudentInput[] = [
    { id: 'f1', name: 'F1', preferences: ['caballero', 'mago', 'sanador'] },
    { id: 'f2', name: 'F2', preferences: ['mago', 'sanador', 'caballero'] },
    { id: 'f3', name: 'F3', preferences: ['caballero', 'sanador', 'mago'] },
    { id: 'f4', name: 'F4', preferences: ['caballero', 'mago', 'sanador'] },
    { id: 'f5', name: 'F5', preferences: ['mago', 'caballero', 'sanador'] },
    { id: 'f6', name: 'F6', preferences: ['sanador', 'caballero', 'mago'] },
  ];
  const resForceSwap = buildTeams(forceSwap, () => 0.999);
  assert.equal(resForceSwap.teams.length, 2);
  assert.equal(resForceSwap.firstChoiceMatches, 4);

  // Fallback bucket branch when prefs array omits available roles
  const resFallback = buildTeams(
    [
      { id: 'x1', name: 'X1', preferences: ['caballero', 'caballero', 'caballero'] },
      { id: 'x2', name: 'X2', preferences: ['caballero', 'caballero', 'caballero'] },
      { id: 'x3', name: 'X3', preferences: ['caballero', 'caballero', 'caballero'] },
    ],
    () => 0,
  );
  assert.equal(resFallback.teams.length, 1);

  // Leftovers become hidden picaros
  const eight: LobbyStudentInput[] = Array.from({ length: 8 }, (_, i) => ({
    id: `s${i + 1}`,
    name: `Alumno ${i + 1}`,
    preferences: ['caballero', 'mago', 'sanador'],
  }));
  const res8 = buildTeams(eight, makeSeededRng(123));
  assert.equal(res8.baseTeamCount, 2);
  assert.equal(res8.rogueCount, 2);
  assert.equal(
    res8.teams.flatMap((t) => t.members).filter((m) => m.roleClass === 'picaro').length,
    2,
  );

  // >12 teams exercises generic "Equipo N" naming fallback
  const thirtyNine: LobbyStudentInput[] = Array.from({ length: 39 }, (_, i) => ({
    id: `p${i}`,
    name: `P${i}`,
    preferences: ['caballero', 'mago', 'sanador'],
  }));
  const res39 = buildTeams(thirtyNine, makeSeededRng(77));
  assert.equal(res39.baseTeamCount, 13);
  assert.equal(res39.teams[12].name, 'Equipo 13');
});

test('storyFormat parses complex inline adventure JSON, normalizes fields, and detects traps/loops/errors', () => {
  const inlineAdventure = {
    format: 'adventure-builder-story',
    version: 1,
    story: {
      id: 'ignis_inline',
      title: 'Cripta del Sol Rojo',
      author: 'Profe',
      language: 'es',
      showPageTitles: true,
      firstPageId: 'start',
      pages: [
        {
          id: 'start',
          title: 'Atrio Solar',
          text: 'Tres puertas se abren ante vosotros.',
          picture: { dataUrl: 'https://example.com/atrio.png' },
          isEnding: false,
          position: { x: 0, y: 0 },
          choices: [
            { id: 'c_lab', text: 'Bajar al laberinto', leadsTo: 'lab', hint: 'Ojo a los bucles.' },
            { id: 'c_trap', text: 'Puerta de dardos', leadsTo: 'trap', isTrap: true, hpDelta: -10, classBonus: 'caballero' },
            { id: 'c_good', text: 'Salón del tesoro', leadsTo: 'end_good' },
            { id: 'c_bad', text: 'Sótano sellado', leadsTo: 'end_bad' },
            { id: 'c_neu', text: 'Archivo antiguo', leadsTo: 'end_neutral' },
          ],
        },
        {
          id: 'lab',
          title: 'Pasillo Circular',
          text: 'Un eco os devuelve atrás.',
          picture: { dataUrl: 'javascript:alert(1)' }, // disallowed URL stripped
          isEnding: false,
          position: { x: 4000, y: 120 }, // wide layout > 3000 triggers scaleX
          hpDelta: -5,
          teacherNote: 'Preguntar por qué hay un ciclo',
          choices: [
            { id: 'c_back', text: 'Retroceder', leadsTo: 'start' },
            { id: 'c_self', text: 'Girar en círculo', leadsTo: 'lab' },
          ],
        },
        {
          id: 'trap',
          title: 'Foso',
          text: 'Se activa una trampa de dardos.',
          isEnding: false,
          isTrap: true,
          position: { x: 300, y: 300 },
          choices: [{ id: 'c_escape', text: 'Volver', leadsTo: 'start' }],
        },
        {
          id: 'end_good',
          title: '',
          text: '¡Victoria! Reclamáis el tesoro.',
          isEnding: true,
          choices: [],
          position: { x: 600, y: 0 },
        },
        {
          id: 'end_bad',
          title: '',
          text: 'Quedáis atrapados en eterna oscuridad.',
          isEnding: true,
          choices: [],
          position: { x: 600, y: 180 },
        },
        {
          id: 'end_neutral',
          title: 'Regreso',
          text: 'Salís de la cripta sin noticias.',
          isEnding: true,
          endingType: 'neutral',
          choices: [],
          position: { x: 600, y: 360 },
        },
      ],
    },
  };

  const parsed = parseStoryFile(JSON.stringify(inlineAdventure));
  assert.equal(parsed.story.pages.length, 6);
  assert.equal(parsed.story.pages[0].picture?.dataUrl, 'https://example.com/atrio.png');
  assert.equal(parsed.story.pages[1].picture, null);
  assert.equal(parsed.story.pages[1].teacherNote, 'Preguntar por qué hay un ciclo');
  assert.equal(inferEndingType(parsed.story.pages[3]), 'good');
  assert.equal(inferEndingType(parsed.story.pages[4]), 'bad');
  assert.equal(inferEndingType(parsed.story.pages[5]), 'neutral');
  assert.equal(inferEndingType(parsed.story.pages[0]), 'neutral');
  assert.equal(inferEndingType(undefined), 'neutral');

  assert.equal(getPageDisplayLabel(undefined), 'Sala desconocida');
  assert.equal(getPageDisplayLabel(parsed.story.pages[3]), 'Final');
  assert.equal(getPageDisplayLabel(parsed.story.pages[4]), 'Desenlace');
  assert.equal(
    getPageDisplayLabel({ id: 'x', title: '', text: 'A'.repeat(50), isEnding: false, choices: [] }),
    `${'A'.repeat(32)}…`,
  );
  assert.equal(
    getPageDisplayLabel({ id: 'x', title: '', text: '', isEnding: false, choices: [] }, 2),
    'Sala 3',
  );
  assert.equal(
    getPageDisplayLabel({ id: 'x', title: '', text: '', isEnding: false, choices: [] }),
    'Sala sin título',
  );

  // stripImagesFromStory retains hasPicture flag
  const stripped = stripImagesFromStory(parsed.story);
  assert.equal(stripped.pages[0].picture, null);
  assert.equal(stripped.pages[0].hasPicture, true);

  const graph = analyzeStoryGraph(parsed.story);
  assert.equal(graph.endingPageIds.length, 3);
  assert.ok(graph.backEdges.length >= 2);
  assert.ok(graph.trapPageIds.has('trap'));
  assert.ok(graph.trapPageIds.has('lab'));
  assert.equal(validateStory(parsed.story).filter((i) => i.severity === 'error').length, 0);

  // serializeStoryFile round-trips optional fields
  const resaved = parseStoryFile(serializeStoryFile(parsed.story));
  assert.equal(resaved.story.pages[0].choices[1].classBonus, 'caballero');
  assert.equal(resaved.story.pages[1].hpDelta, -5);

  // Auto layout & normalized positions (wide explicit + auto fallback)
  const normWide = computeNormalizedPositions(parsed.story);
  assert.ok(normWide.bounds.width >= 600);

  const noPosStory: StoryData = {
    ...parsed.story,
    pages: [
      ...parsed.story.pages.map((p) => ({ ...p, position: undefined, gridPos: undefined })),
      { id: 'orphan', title: 'Aislada', text: '', isEnding: false, choices: [] },
    ],
  };
  const autoPos = computeAutoLayout(noPosStory);
  assert.ok(autoPos.orphan.x > autoPos.start.x);
  const normAuto = computeNormalizedPositions(noPosStory);
  assert.ok(normAuto.positions.orphan);

  // Legacy grid layout fallback with unreachable & >5 nodes per layer
  const legacyGrid = computeGridLayout({
    ...noPosStory,
    pages: [
      ...noPosStory.pages,
      ...Array.from({ length: 6 }, (_, i) => ({
        id: `u${i}`,
        title: `U${i}`,
        text: '',
        isEnding: false,
        choices: [],
      })),
    ],
  });
  assert.equal(legacyGrid.hasExplicitGrid, false);
  assert.ok(legacyGrid.cols >= 2);
  assert.equal(getGridCoordinateLabel(undefined), '—');
  assert.equal(getGridCoordinateLabel({ col: 0, row: 26 }), '1A1');
  assert.equal(getCardinalDirection({ col: 0, row: 0 }, { col: 0, row: 1 }), 'Sur');
  assert.equal(getCardinalDirection({ col: 1, row: 0 }, { col: 0, row: 0 }), 'Oeste');
  assert.equal(getCardinalDirection({ col: 0, row: 1 }, { col: 0, row: 0 }), 'Norte');
  assert.equal(getCardinalDirection({ col: 0, row: 0 }, { col: 1, row: 1 }), null);
  assert.deepEqual(getAdjacentRooms(parsed.story, 'missing_id'), []);
  assert.equal(stripChallengeAnswer(null), null);
});

test('storyFormat parseStoryFile and validateStory catch corrupt payloads and structural errors', () => {
  assert.throws(() => parseStoryFile('{bad'), /JSON válido/);
  assert.throws(() => parseStoryFile([]), /no es válida/);
  assert.throws(() => parseStoryFile({ pages: [] }), /ninguna sala/);
  assert.throws(() => parseStoryFile({ pages: [null] }), /formato válido/);
  assert.throws(() => parseStoryFile({ pages: [{ title: 'No id' }] }), /carece de identificador/);
  assert.throws(
    () => parseStoryFile({ pages: [{ id: 'a' }, { id: 'a' }] }),
    /mismo identificador/,
  );

  // Standalone story without wrapper + challenge normalization edge cases
  const standalone = parseStoryFile({
    firstPageId: 'missing',
    pages: [
      {
        id: 'c1',
        title: 'Reto',
        text: 'Pregunta',
        choices: [{ id: '', text: '', leadsTo: 'ghost' }],
        gridPos: { col: 0, row: 0 },
        challenge: {
          id: '',
          question: '',
          options: ['Solo una'],
          correctOptionIndex: 99,
          failureHpDelta: -10,
          successHpDelta: 5,
          successLeadsTo: 'nope',
          failureLeadsTo: 'nope2',
          hint: 'Pista',
        },
      },
      {
        id: 'c2',
        title: 'Sin salidas',
        text: '',
        gridPos: { col: 0, row: 0 }, // overlap warning
        choices: [],
      },
    ],
  });
  assert.equal(standalone.story.firstPageId, 'c1');
  assert.equal(standalone.story.pages[0].challenge?.options.length, 2);
  assert.equal(standalone.story.pages[0].challenge?.correctOptionIndex, 1);

  const issues = validateStory(standalone.story);
  assert.ok(issues.some((i) => i.message.includes('no es alcanzable')));
  assert.ok(issues.some((i) => i.message.includes('no tiene opciones')));
  assert.ok(issues.some((i) => i.message.includes('sala inexistente')));
  assert.ok(issues.some((i) => i.message.includes('marcada como final')));
  assert.ok(issues.some((i) => i.message.includes('misma casilla')));
  assert.ok(issues.some((i) => i.message.includes('no tiene pregunta')));
  assert.ok(issues.some((i) => i.message.includes('destino de fallo')));
  assert.ok(issues.some((i) => i.message.includes('destino de acierto')));

  const emptyIssues = validateStory({ ...standalone.story, pages: [] });
  assert.equal(emptyIssues[0].severity, 'error');
  const badFirst = validateStory({ ...standalone.story, firstPageId: 'missing' });
  assert.ok(badFirst.some((i) => i.message.includes('sala inicial')));

  // Direct validateStory on un-normalized challenge with <2 options & bad correctOptionIndex
  const badChallengeIssues = validateStory({
    ...standalone.story,
    pages: [
      {
        id: 'bc',
        title: 'Mala prueba',
        text: '',
        isEnding: false,
        choices: [],
        challenge: {
          id: 'ch_bad',
          title: 'Mal',
          subject: 'X',
          question: '¿Ok?',
          options: ['Una'],
          correctOptionIndex: 5,
          onSuccessText: '',
          onFailureText: '',
          failureHpDelta: -10,
        },
      },
    ],
  });
  assert.ok(badChallengeIssues.some((i) => i.message.includes('al menos 2 respuestas')));
  assert.ok(badChallengeIssues.some((i) => i.message.includes('respuesta correcta válida')));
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

test('gameEngine executes class powers, traps, shield blocking, healing, rogue tools, challenges, forceMove, and voting edge cases', () => {
  const story = createEmptyStory('Cripta Test', 'Test');
  story.pages = [
    {
      id: 'start',
      title: 'Inicio',
      text: 'Dos puertas.',
      isEnding: false,
      choices: [
        { id: 'c_ok', text: 'Segura', leadsTo: 'safe' },
        { id: 'c_bad', text: 'Trampa', leadsTo: 'trap' },
      ],
    },
    {
      id: 'safe',
      title: 'Santuario',
      text: 'Tranquilo.',
      isEnding: false,
      choices: [
        { id: 'c_win', text: 'Salir', leadsTo: 'win' },
        { id: 'c_chal', text: 'Sala del acertijo', leadsTo: 'chal' },
      ],
    },
    {
      id: 'chal',
      title: 'Acertijo',
      text: 'Resuelve esto.',
      isEnding: false,
      choices: [{ id: 'c_to_win', text: 'Fin', leadsTo: 'win' }],
      challenge: {
        id: 'ch1',
        title: 'Suma',
        subject: 'Mate',
        question: '¿2+2?',
        options: ['3', '4', '5'],
        correctOptionIndex: 1,
        onSuccessText: 'Bien',
        onFailureText: 'Mal',
        successHpDelta: 10,
        failureHpDelta: -20,
        successLeadsTo: 'win',
        failureLeadsTo: 'trap',
      },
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

  assert.equal(state.maxHp, 105);

  // Power validation guards
  assert.equal(activateTeamPower(state, graph, 'nobody', 'escudo').ok, false);
  assert.equal(activateTeamPower(state, graph, knight.id, 'plegaria').ok, false);
  assert.equal(activateTeamPower(state, graph, healer.id, 'plegaria').ok, false); // full HP
  assert.equal(activateTeamPower(state, graph, rogue.id, 'sombra_sigilosa').ok, false); // empty stack

  // Mage scans room
  assert.equal(activateTeamPower(state, graph, mage.id, 'vision_runica', 1100).ok, true);
  // Knight raises shield twice -> second fails
  assert.equal(activateTeamPower(state, graph, knight.id, 'escudo', 1200).ok, true);
  assert.equal(activateTeamPower(state, graph, knight.id, 'escudo', 1210).ok, false);

  // Blocked trap damage
  const trapRes = advanceTeamByChoice(state, story, graph, 'c_bad', 1300);
  assert.equal(trapRes.shieldBlocked, true);
  assert.equal(state.hp, 105);

  // Rogue steps back using Sombra Sigilosa
  assert.equal(activateTeamPower(state, graph, rogue.id, 'sombra_sigilosa', 1400).ok, true);
  assert.equal(state.currentPageId, 'start');

  // Hit trap twice without shield, then heal (reduced by rogue distrust to +20)
  advanceTeamByChoice(state, story, graph, 'c_bad', 1500);
  advanceTeamByChoice(state, story, graph, 'c_back', 1520);
  advanceTeamByChoice(state, story, graph, 'c_bad', 1540);
  const beforeHeal = state.hp;
  assert.equal(activateTeamPower(state, graph, healer.id, 'plegaria', 1600).ok, true);
  assert.equal(state.hp - beforeHeal, 20);

  // Return to start and eliminate trap choice with Ganzúa; test eliminated choice guard
  advanceTeamByChoice(state, story, graph, 'c_back', 1700);
  assert.equal(activateTeamPower(state, graph, rogue.id, 'ganzua', 1800).ok, true);
  assert.equal(advanceTeamByChoice(state, story, graph, 'c_bad', 1810).ok, false);
  assert.equal(advanceTeamByChoice(state, story, graph, 'nonexistent', 1810).ok, false);

  // Vote tie & change vote doesn't double-count
  const activeIds = teamBuilt.members.map((m) => m.id);
  castTeamVote(state, knight.id, 'c_ok', activeIds, 'majority', ['c_ok', 'c_bad']);
  castTeamVote(state, knight.id, 'c_ok', activeIds, 'majority', ['c_ok', 'c_bad']);
  assert.equal(state.votesCastByMember[knight.id], 1);
  castTeamVote(state, mage.id, 'c_ok', [], 'any', ['c_ok', 'c_bad']);
  // Enter safe room (healer passive +5 PV)
  const safeRes = advanceTeamByChoice(state, story, graph, 'c_ok', 1820);
  assert.ok((safeRes.healedPassive ?? 0) > 0);

  // Force move to challenge room, use Ganzúa during challenge, answer wrong then test failureLeadsTo
  assert.equal(forceMoveTeam(state, graph, 'invalid').ok, false);
  assert.equal(forceMoveTeam(state, graph, 'chal').ok, true);
  assert.equal(state.activeChallengePageId, 'chal');
  state.powersRemaining.ganzua = 1;
  castChallengeVote(state, knight.id, 0, activeIds, 'majority', 3);
  assert.equal(activateTeamPower(state, graph, rogue.id, 'ganzua', 1830).ok, true);
  assert.equal(state.challengeVotes[knight.id], undefined);
  assert.equal(resolveTeamChallenge(state, story, graph, 0, 1840).ok, false); // eliminated
  assert.equal(resolveTeamChallenge(state, story, graph, 99, 1840).ok, false); // invalid idx

  // Default hint when challenge has no hint
  assert.equal(activateTeamPower(state, graph, mage.id, 'vision_runica', 1850).ok, true);

  // Wrong answer with Ganzúa armed triggers extra -5 PV & moves to trap
  const wrongChal = resolveTeamChallenge(state, story, graph, 2, 1860);
  assert.equal(wrongChal.passed, false);
  assert.equal(wrongChal.movedToPageId, 'trap');

  // Re-test challenge success with HP gain and successLeadsTo ending
  forceMoveTeam(state, graph, 'chal');
  state.resolvedChallengePageIds = [];
  state.activeChallengePageId = 'chal';
  const okChal = resolveTeamChallenge(state, story, graph, 1, 1870);
  assert.equal(okChal.passed, true);
  assert.equal(okChal.reachedEnding, true);
  assert.equal(state.status, 'ended');

  // Guards after ending
  assert.equal(advanceTeamByChoice(state, story, graph, 'c_ok').ok, false);
  assert.equal(resolveTeamChallenge(state, story, graph, 1).ok, false);
  assert.equal(activateTeamPower(state, graph, knight.id, 'escudo').ok, false);
  assert.deepEqual(getTeamMovementOptions(state, story, graph), []);
  // Power out of charges
  state.status = 'playing';
  state.powersRemaining.vision_runica = 0;
  assert.equal(activateTeamPower(state, graph, mage.id, 'vision_runica').ok, false);

  // Legacy getTeamMovementOptions + no-choice vision_runica error
  forceMoveTeam(state, graph, 'win');
  assert.equal(state.status, 'ended');
  state.status = 'playing';
  state.powersRemaining.vision_runica = 1;
  assert.equal(activateTeamPower(state, graph, mage.id, 'vision_runica').ok, false);
  state.currentPageId = 'safe';
  assert.equal(getTeamMovementOptions(state, story, graph).length, 2);

  // castTeamVote tie detection across 2 eligible voters
  state.votes = {};
  castTeamVote(state, knight.id, 'c_win', [knight.id, mage.id], 'majority', ['c_win', 'c_chal']);
  const tieRes = castTeamVote(state, mage.id, 'c_chal', [knight.id, mage.id], 'majority', ['c_win', 'c_chal']);
  assert.equal(tieRes.tied, true);

  // castChallengeVote tie detection and immediate quorum resolution
  state.challengeVotes = {};
  castChallengeVote(state, knight.id, 0, [knight.id, mage.id], 'majority', 2);
  const chalTie = castChallengeVote(state, mage.id, 1, [knight.id, mage.id], 'majority', 2);
  assert.equal(chalTie.tied, true);
  const chalWin = castChallengeVote(state, mage.id, 1, [mage.id], 'majority', 2);
  assert.equal(chalWin.resolvedOptionIndex, 1);

  // Explicit grid movement options, choice non-adjacent error, invalid room/target, trap hpDelta, ganzuaArmed+trap, defeat via trap, ending challenge
  const gridStory = createEmptyStory('Grid Edge', 'Test');
  gridStory.pages = [
    {
      id: 'g1',
      title: 'G1',
      text: '',
      isEnding: false,
      gridPos: { col: 0, row: 0 },
      choices: [
        { id: 'gc_adj', text: 'Bajar al pozo', leadsTo: 'g2', hpDelta: -10, isTrap: true, hint: 'Pista explícita' },
        { id: 'gc_far', text: 'Salto ilegal', leadsTo: 'g4' },
        { id: 'gc_ghost', text: 'Nada', leadsTo: 'ghost' },
      ],
    },
    {
      id: 'g2',
      title: 'Pozo',
      text: '',
      isEnding: false,
      isTrap: true,
      hpDelta: -5,
      gridPos: { col: 0, row: 1 },
      choices: [
        { id: 'gc_to_end', text: 'Cámara final', leadsTo: 'g3' },
        { id: 'gc_back_g1', text: 'Subir', leadsTo: 'g1' },
      ],
    },
    {
      id: 'g3',
      title: 'Reto final',
      text: '',
      isEnding: true,
      gridPos: { col: 1, row: 1 },
      choices: [],
      challenge: {
        id: 'ch_end',
        title: 'Final',
        subject: 'Logica',
        question: '¿Sí?',
        options: ['No', 'Sí'],
        correctOptionIndex: 1,
        onSuccessText: 'Victoria',
        onFailureText: 'Mal',
        failureHpDelta: -5,
      },
    },
    {
      id: 'g4',
      title: 'Aislada lejana',
      text: '',
      isEnding: false,
      gridPos: { col: 2, row: 2 },
      choices: [{ id: 'gc_loop', text: 'Bucle', leadsTo: 'g4' }],
    },
  ];
  gridStory.firstPageId = 'g1';
  const gGraph = analyzeStoryGraph(gridStory);
  const gLayout = computeGridLayout(gridStory);
  const gState = createTeamGameState(teamBuilt, gridStory, 2000);

  // Explicit grid options include custom label
  const gOpts = getTeamMovementOptions(gState, gridStory, gGraph, gLayout);
  assert.ok(gOpts.some((o) => o.text.includes('Bajar al pozo')));
  // Non-adjacent choice error & invalid target page
  assert.equal(advanceTeamByChoice(gState, gridStory, gGraph, 'gc_far', 2010, gLayout).ok, false);
  // Missing currentPage guards
  gState.currentPageId = 'no_such_room';
  assert.equal(advanceTeamByChoice(gState, gridStory, gGraph, 'gc_adj', 2020, gLayout).ok, false);
  assert.equal(activateTeamPower(gState, gGraph, mage.id, 'vision_runica').ok, false);
  gState.currentPageId = 'g1';

  // Vision runica with explicit hint, and ganzua eliminating choice that knight voted for
  assert.equal(activateTeamPower(gState, gGraph, mage.id, 'vision_runica', 2030).message, 'Pista explícita');
  gState.votes[knight.id] = 'gc_adj';
  assert.equal(activateTeamPower(gState, gGraph, rogue.id, 'ganzua', 2040).ok, true);
  assert.equal(gState.votes[knight.id], undefined);
  // All remaining choices non-risky triggers safe-distance branch in ganzua & vision_runica
  gState.eliminatedChoicesByPage.g1 = [];
  gState.ganzuaArmed = true;
  // Enter g2 (choice hpDelta -10 + page hpDelta -5 + ganzua -5) -> hits trap & triggers defeat when hp is low
  gState.hp = 10;
  const defeatMove = advanceTeamByChoice(gState, gridStory, gGraph, 'gc_adj', 2050, gLayout);
  assert.equal(defeatMove.defeated, true);
  assert.equal(gState.status, 'defeated');

  // Challenge on ending page with no redirect marks ended
  gState.status = 'playing';
  gState.hp = 50;
  gState.currentPageId = 'g3';
  gState.activeChallengePageId = 'g3';
  gState.eliminatedChallengeOptionsByPage.g3 = [0];
  gState.powersRemaining.ganzua = 1;
  assert.equal(activateTeamPower(gState, gGraph, rogue.id, 'ganzua').ok, false); // no wrong left
  const endChal = resolveTeamChallenge(gState, gridStory, gGraph, 1, 2060);
  assert.equal(endChal.reachedEnding, true);

  // Vision runica all risky vs none risky + ganzua <2 choices & non-risky farthest choice
  gState.status = 'playing';
  gState.currentPageId = 'g4';
  gState.powersRemaining.ganzua = 1;
  assert.equal(activateTeamPower(gState, gGraph, rogue.id, 'ganzua').ok, false);
  const safeStory = createEmptyStory('Safe', 'T');
  safeStory.pages = [
    {
      id: 's0',
      title: 'S0',
      text: '',
      isEnding: false,
      choices: [
        { id: 'c1', text: 'A', leadsTo: 's1' },
        { id: 'c2', text: 'B', leadsTo: 's2' },
      ],
    },
    { id: 's1', title: 'S1', text: '', isEnding: true, choices: [] },
    { id: 's2', title: 'S2', text: '', isEnding: false, choices: [{ id: 'c3', text: 'D', leadsTo: 's3' }] },
    { id: 's3', title: 'S3', text: '', isEnding: true, choices: [] },
  ];
  safeStory.firstPageId = 's0';
  const sGraph = analyzeStoryGraph(safeStory);
  const sState = createTeamGameState(teamBuilt, safeStory, 3000);
  assert.match(activateTeamPower(sState, sGraph, mage.id, 'vision_runica').message ?? '', /acerca más rápido/);
  assert.equal(activateTeamPower(sState, sGraph, rogue.id, 'ganzua').ok, true);
  assert.deepEqual(sState.eliminatedChoicesByPage.s0, ['c2']); // farthest from ending

  // All-risky choices branch in vision_runica
  safeStory.pages[0].choices[0].isTrap = true;
  safeStory.pages[0].choices[1].isTrap = true;
  assert.match(activateTeamPower(sState, sGraph, mage.id, 'vision_runica').message ?? '', /Todas las salidas/);

  // Cover target.isTrap and backEdge branches in isChoiceRisky (choice.isTrap false)
  safeStory.pages[0].choices[0].isTrap = false;
  safeStory.pages[0].choices[1].isTrap = false;
  safeStory.pages[1].isTrap = true;
  sState.powersRemaining.vision_runica = 2;
  sState.currentPageId = 's2';
  safeStory.pages[2].choices.push({ id: 'c_back_s0', text: 'Volver', leadsTo: 's0' });
  const backGraph = analyzeStoryGraph(safeStory);
  assert.ok(activateTeamPower(sState, backGraph, mage.id, 'vision_runica').ok);
  sState.currentPageId = 's0';
  assert.ok(activateTeamPower(sState, backGraph, mage.id, 'vision_runica').ok);
  safeStory.pages[1].isTrap = false;

  // Choice pointing to nonexistent room returns error in advanceTeamByChoice
  safeStory.pages[0].choices.push({ id: 'c_dead', text: 'Dead', leadsTo: 'nope' });
  assert.equal(advanceTeamByChoice(sState, safeStory, sGraph, 'c_dead').ok, false);
  // resolveTeamChallenge when no active challenge
  assert.equal(resolveTeamChallenge(sState, safeStory, sGraph, 0).ok, false);

  // Also test redirect to another page containing an unresolved challenge
  safeStory.pages[0].challenge = {
    id: 'ch_chain',
    title: 'Chain',
    subject: 'Mate',
    question: '¿1+1?',
    options: ['1', '2'],
    correctOptionIndex: 1,
    onSuccessText: 'Ok',
    onFailureText: 'No',
    failureHpDelta: -5,
    successLeadsTo: 's2',
  };
  safeStory.pages[2].challenge = {
    id: 'ch_next',
    title: 'Next',
    subject: 'Mate',
    question: '¿3+3?',
    options: ['5', '6'],
    correctOptionIndex: 1,
    onSuccessText: 'Ok',
    onFailureText: 'No',
    failureHpDelta: -5,
  };
  const chGraph = analyzeStoryGraph(safeStory);
  const chState = createTeamGameState(teamBuilt, safeStory, 4000);
  const chRes = resolveTeamChallenge(chState, safeStory, chGraph, 1, 4010);
  assert.equal(chRes.movedToPageId, 's2');
  assert.equal(chState.activeChallengePageId, 's2');
});

test('DEMO_TEST_STORY is a valid 4x3 grid with aptitude challenges, good/bad endings, and 0 PV defeat', () => {
  const issues = validateStory(DEMO_TEST_STORY);
  assert.equal(issues.filter((i) => i.severity === 'error').length, 0);
  const grid = computeGridLayout(DEMO_TEST_STORY);
  assert.equal(grid.hasExplicitGrid, true);
  assert.equal(grid.cols, 4);
  assert.equal(grid.rows, 3);

  const endings = DEMO_TEST_STORY.pages.filter((p) => p.isEnding);
  assert.equal(endings.filter((e) => inferEndingType(e) === 'good').length, 2);
  assert.equal(endings.filter((e) => inferEndingType(e) === 'bad').length, 2);

  const startNeighbors = getAdjacentRooms(DEMO_TEST_STORY, 'p_a1', grid);
  assert.deepEqual(startNeighbors.map((n) => n.direction).sort(), ['Este', 'Sur']);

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

  // Invalid non-adjacent grid movement rejected
  assert.equal(advanceTeamByChoice(goodTeam, DEMO_TEST_STORY, graph, 'grid_p_a4', 1050, grid).ok, false);

  const eastMove = advanceTeamByChoice(goodTeam, DEMO_TEST_STORY, graph, 'grid_p_a2', 1100, grid);
  assert.equal(eastMove.triggeredChallenge, true);
  assert.equal(advanceTeamByChoice(goodTeam, DEMO_TEST_STORY, graph, 'grid_p_a3', 1120, grid).ok, false);
  const strippedChallenge = stripChallengeAnswer(graph.pageMap.get('p_a2')!.challenge);
  assert.equal('correctOptionIndex' in (strippedChallenge as Record<string, unknown>), false);

  const mage1 = goodTeam.members.find((m) => m.roleClass === 'mago')!;
  assert.equal(activateTeamPower(goodTeam, graph, mage1.id, 'vision_runica', 1150).ok, true);
  castChallengeVote(goodTeam, mage1.id, 1, goodTeam.members.map((m) => m.id), 'majority', 4);
  assert.equal(resolveTeamChallenge(goodTeam, DEMO_TEST_STORY, graph, 1, 1200).passed, true);

  advanceTeamByChoice(goodTeam, DEMO_TEST_STORY, graph, 'grid_p_a3', 1250, grid);
  const endRes = advanceTeamByChoice(goodTeam, DEMO_TEST_STORY, graph, 'grid_p_a4', 1300, grid);
  assert.equal(endRes.reachedEnding, true);

  // Team 2 defeat path
  advanceTeamByChoice(deadTeam, DEMO_TEST_STORY, graph, 'grid_p_b1', 1100, grid);
  advanceTeamByChoice(deadTeam, DEMO_TEST_STORY, graph, 'grid_p_c1', 1200, grid);
  // Shield blocks challenge failure damage
  const k2 = deadTeam.members.find((m) => m.roleClass === 'caballero')!;
  activateTeamPower(deadTeam, graph, k2.id, 'escudo', 1220);
  const blocked = resolveTeamChallenge(deadTeam, DEMO_TEST_STORY, graph, 0, 1250);
  assert.equal(blocked.blockedByShield, true);

  // Force failure lethal test
  advanceTeamByChoice(deadTeam, DEMO_TEST_STORY, graph, 'grid_p_c2', 1300, grid);
  deadTeam.hp = 10;
  const fail2 = resolveTeamChallenge(deadTeam, DEMO_TEST_STORY, graph, 0, 1350);
  assert.equal(fail2.defeated, true);
  assert.equal(deadTeam.status, 'defeated');

  const scores = computeStudentScores([goodTeam, deadTeam], DEMO_TEST_STORY);
  assert.equal(scores.length, 6);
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
  const pRandom = createSilencePenalty('s1', team.id, { now: 2000 });
  assert.ok(pRandom.expiresAt > 2000);
  const p1 = createSilencePenalty('s1', team.id, { kind: 'rapid_tap', now: 2000 });
  assert.equal(applySilencePenaltyOutcome(team, p1, true, 'Ana', 3000).hpDelta, 0);
  assert.equal(applySilencePenaltyOutcome(team, p1, false, 'Ana', 4000).hpDelta, -SILENCE_HP_PENALTY);
  team.hp = 5;
  assert.equal(applySilencePenaltyOutcome(team, p1, false, 'Ana', 5000).defeated, true);
});

test('team chat sanitizes whitespace, rejects empty messages, and caps history', () => {
  assert.equal(sanitizeChatText('   \n\t  '), null);
  assert.equal(sanitizeChatText('  Hola   equipo\n! '), 'Hola equipo !');
  assert.equal(sanitizeChatText('x'.repeat(MAX_CHAT_LENGTH + 50))?.length, MAX_CHAT_LENGTH);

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

test('soundEngine handles recipes, mute persistence, Node fallback, and mocked AudioContext', () => {
  const ids = getAllSoundIds();
  assert.ok(ids.length >= 18);
  for (const id of ids) {
    const recipe = getSoundRecipe(id);
    assert.ok(recipe.length > 0);
    assert.equal(playRpgSound(id), false);
  }
  assert.equal(loadSoundMuted(), false);
  saveSoundMuted(true);

  const storage = createMockLocalStorage();
  let started = 0;
  class MockCtx {
    state: 'running' | 'suspended' | 'closed' = 'suspended';
    currentTime = 0;
    destination = {};
    resume() {
      this.state = 'running';
      return Promise.resolve();
    }
    createOscillator() {
      return {
        type: 'sine',
        frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
        connect() {},
        start() {
          started++;
        },
        stop() {},
      };
    }
    createGain() {
      return {
        gain: { setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} },
        connect() {},
      };
    }
  }

  withMockWindow({ localStorage: storage, AudioContext: MockCtx }, () => {
    setSoundMuted(true);
    assert.equal(loadSoundMuted(), true);
    assert.equal(playRpgSound('vote'), false);
    assert.equal(playRpgSound('move', true), true);
    assert.ok(started >= 2);
    setSoundMuted(false);
    assert.equal(playRpgSound('challenge_start'), true);
    assert.equal(playRpgSound('unknown_sound' as never), false);
  });

  // Error-throwing localStorage & AudioContext
  withMockWindow(
    {
      localStorage: createMockLocalStorage({ throwOnGet: true, throwOnSet: true }),
      AudioContext: class {
        constructor() {
          throw new Error('blocked');
        }
      },
    },
    () => {
      assert.equal(loadSoundMuted(), false);
      saveSoundMuted(false);
      assert.equal(playRpgSound('vote', true), true);
    },
  );
});

test('buildStudentFogMap, global timer math, and editor draft persistence work across all branches', () => {
  const grid = computeGridLayout(DEMO_TEST_STORY);
  const graph = analyzeStoryGraph(DEMO_TEST_STORY);
  const fogStart = buildStudentFogMap(DEMO_TEST_STORY, grid, ['p_a1'], 'p_a1', graph);
  assert.equal(fogStart.cells.filter((c) => c.explored).length, 1);
  assert.equal(fogStart.cells.filter((c) => !c.explored).length, 2);

  // Without optional graph argument + explored neighbor edge
  const fogStep2 = buildStudentFogMap(DEMO_TEST_STORY, grid, ['p_a1', 'p_a2'], 'p_a2');
  assert.ok(fogStep2.edges.some((e) => e.explored));

  // Missing currentPageId still renders visited cells cleanly
  const fogMissing = buildStudentFogMap(DEMO_TEST_STORY, grid, ['p_a1'], 'missing_page');
  assert.equal(fogMissing.cells.length, 1);

  assert.equal(formatTimerLabel(null), 'Sin límite');
  assert.equal(formatTimerLabel(Number.NaN), 'Sin límite');
  assert.equal(formatTimerLabel(125), '02:05');
  assert.equal(formatTimerLabel(-3), '00:00');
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
  assert.equal(
    computeRemainingSeconds({
      durationSeconds: 120,
      startedAt: null,
      pausedAt: null,
      totalPausedMs: 0,
      now: 5000,
    }),
    120,
  );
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

  // Node fallback without window
  assert.equal(loadEditorDraft(), null);
  clearEditorDraft();
  const story = createEmptyStory('Borrador de Prueba', 'Prof');
  assert.ok(saveEditorDraft(story));

  const storage = createMockLocalStorage();
  withMockWindow({ localStorage: storage }, () => {
    const saved = saveEditorDraft(story);
    assert.ok(saved);
    assert.ok(storage.store.has(EDITOR_DRAFT_STORAGE_KEY));
    const loaded = loadEditorDraft();
    assert.equal(loaded?.story.title, 'Borrador de Prueba');
    clearEditorDraft();
    assert.equal(loadEditorDraft(), null);
  });

  withMockWindow(
    { localStorage: createMockLocalStorage({ throwOnGet: true, throwOnSet: true, throwOnRemove: true }) },
    () => {
      assert.equal(loadEditorDraft(), null);
      assert.equal(saveEditorDraft(story), null);
      clearEditorDraft();
    },
  );

  assert.equal(parseEditorDraftSnapshot(null), null);
  assert.equal(parseEditorDraftSnapshot('{corrupt json'), null);
  assert.equal(parseEditorDraftSnapshot(JSON.stringify({ title: 'no story' })), null);
  const snap = buildEditorDraftSnapshot({ ...story, title: '  ' });
  assert.equal(snap.title, 'Historia sin título');
});

test('scoring exports (CSV, cumulative CSV, JSON, TXT, filenames) and localStorage history cover all branches', () => {
  const built = buildTeams(
    [
      { id: 's1', name: 'Ana; "Líder"', preferences: ['caballero', 'mago', 'sanador'] },
      { id: 's2', name: 'Beto', preferences: ['mago', 'caballero', 'sanador'] },
      { id: 's3', name: 'Clara', preferences: ['sanador', 'mago', 'caballero'] },
    ],
    makeSeededRng(3),
  );
  const team = createTeamGameState(built.teams[0], DEMO_TEST_STORY, 1000);
  team.challengesPassed = 2;
  team.challengesFailed = 1;

  const scores = computeStudentScores([team], DEMO_TEST_STORY, {
    s1: { passed: 1, failed: 2 },
    s2: { passed: 0, failed: 6 },
  });
  const snap = {
    sessionId: 'EXT1',
    playedAt: '2026-12-23T12:00:00.000Z',
    roomCode: 'TEST',
    storyTitle: DEMO_TEST_STORY.title,
    storyAuthor: 'Profe',
    teamCount: 1,
    studentCount: 3,
    endedEarly: true,
    endedReason: 'teacher_closed' as const,
    students: scores,
  };

  const csv = buildScoresCsv(snap);
  assert.ok(csv.includes('"Ana; ""Líder"""'));
  assert.ok(csv.includes('Pruebas superadas;Pruebas falladas;Silencio superados;Silencio fallados'));

  const cumCsv = buildCumulativeHistoryCsv([snap]);
  assert.ok(cumCsv.startsWith('\uFEFFFecha;Sala;Historia;Alumno;'));
  assert.ok(cumCsv.includes('"Ana; ""Líder"""'));

  assert.match(buildScoresFilename('¡Cripta Ácida!', 'AB12', 'csv'), /^resultados_rol_cripta_acida_AB12_\d{4}-\d{2}-\d{2}\.csv$/);
  assert.match(buildScoresFilename('!!!', 'AB12', 'txt'), /^resultados_rol_aventura_AB12_\d{4}-\d{2}-\d{2}\.txt$/);

  const jsonParsed = JSON.parse(buildResultsJson(snap));
  assert.equal(jsonParsed.sessionId, 'EXT1');

  const txtTeacher = buildResultsTextSummary(snap);
  assert.match(txtTeacher, /Autor: Profe/);
  assert.match(txtTeacher, /Finalizada anticipadamente por el profesor/);
  const txtTimer = buildResultsTextSummary({ ...snap, endedReason: 'timer_expired', storyAuthor: '' });
  assert.match(txtTimer, /Tiempo agotado/);

  // History persistence fallback in Node and mocked localStorage
  assert.deepEqual(loadSavedSessions(), []);
  assert.equal(saveSessionToHistory(snap).length, 1);

  const storage = createMockLocalStorage();
  withMockWindow({ localStorage: storage }, () => {
    storage.store.set(SESSION_HISTORY_STORAGE_KEY, '{corrupt');
    assert.deepEqual(loadSavedSessions(), []);
    storage.store.set(SESSION_HISTORY_STORAGE_KEY, JSON.stringify({ notArray: true }));
    assert.deepEqual(loadSavedSessions(), []);

    saveSessionToHistory(snap);
    assert.equal(loadSavedSessions().length, 1);
    saveSessionToHistory({ ...snap, sessionId: 'EXT2' });
    assert.equal(loadSavedSessions().length, 2);
  });

  withMockWindow({ localStorage: createMockLocalStorage({ throwOnGet: true, throwOnSet: true }) }, () => {
    assert.deepEqual(loadSavedSessions(), []);
    assert.equal(saveSessionToHistory(snap).length, 1);
  });
});
