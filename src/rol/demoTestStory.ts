import type { StoryData } from './storyFormat';

/**
 * Historia inventada exclusivamente para el modo de prueba (RpgTestSandbox).
 * NO se precarga en el Creador de historias ni en el Servidor real.
 *
 * Mapa en cuadrícula 4 columnas × 3 filas (A1..C4):
 * - Movimiento normal estrictamente entre salas adyacentes (Norte, Sur, Este, Oeste).
 * - Los peligros son pruebas de aptitud (preguntas por asignatura) donde ocurren
 *   consecuencias distintas según si el equipo acierta o falla.
 * - Incluye 2 finales buenos, 2 finales malos y rutas que pueden dejar al equipo en 0 PV.
 *
 * Distribución de la cuadrícula:
 *   Fila A: [A1 Inicio]   [A2 Engranajes (MAT)]  [A3 Observatorio]      [A4 Final bueno: Alba]
 *   Fila B: [B1 Pasillo]  [B2 Invern. (CIE)]     [B3 Biblioteca (HIS)]  [B4 Final bueno: Guardianes]
 *   Fila C: [C1 Vapor (LOG)] [C2 Grieta]         [C3 Final malo: Colapso] [C4 Final malo: Noche]
 */
export const DEMO_TEST_STORY: StoryData = {
  id: 'demo_torre_reloj_roto_v2',
  title: 'La Torre del Reloj Roto',
  author: 'Historia de prueba',
  language: 'es',
  showPageTitles: true,
  firstPageId: 'p_a1',
  pages: [
    {
      id: 'p_a1',
      title: 'Atrio del Péndulo',
      text: 'El gran reloj se ha detenido a las 11:59. Tenéis que explorar la torre avanzando entre salas adyacentes de la cuadrícula. Desde el atrio podéis ir al Este hacia los Engranajes o al Sur hacia el Pasillo de Bronce.',
      isEnding: false,
      gridPos: { col: 0, row: 0 },
      choices: [],
    },
    {
      id: 'p_a2',
      title: 'Galería de Engranajes',
      text: 'Una compuerta algebraica protege el eje central del reloj. Si acertáis la prueba, recibiréis impulso y podréis avanzar al Observatorio.',
      isEnding: false,
      gridPos: { col: 1, row: 0 },
      choices: [],
      challenge: {
        id: 'ch_engranajes_mat',
        title: 'Candado algebraico',
        subject: 'Matemáticas',
        question: 'Resuelve la ecuación para calibrar el engranaje: 3x − 7 = 14. ¿Cuánto vale x?',
        options: ['x = 5', 'x = 7', 'x = 9', 'x = 12'],
        correctOptionIndex: 1,
        onSuccessText: '¡Exacto! El eje se alinea sin daño y el reloj os premia (+5 PV).',
        onFailureText: 'El engranaje retrocede bruscamente y os golpea (-35 PV).',
        successHpDelta: 5,
        failureHpDelta: -35,
        hint: 'Suma 7 a ambos lados y divide el resultado entre 3.',
      },
    },
    {
      id: 'p_a3',
      title: 'Observatorio del Sol',
      text: 'Las vidrieras iluminan el altar principal. Al Este está la cámara de la Llave de Cristal (restauración total) y al Sur la Biblioteca Histórica.',
      isEnding: false,
      gridPos: { col: 2, row: 0 },
      choices: [],
    },
    {
      id: 'p_a4',
      title: 'Alba Restaurada',
      text: '¡Victoria total! El péndulo vuelve a oscilar y las campanadas despejan la niebla sobre la ciudad. Vuestro equipo ha devuelto el tiempo a su cauce.',
      isEnding: true,
      endingType: 'good',
      gridPos: { col: 3, row: 0 },
      choices: [],
    },
    {
      id: 'p_b1',
      title: 'Pasillo de Bronce',
      text: 'Un corredor silencioso une el atrio con el invernadero (Este) y la caldera de vapor (Sur). Se oyen tuberías vibrando hacia abajo.',
      isEnding: false,
      gridPos: { col: 0, row: 1 },
      choices: [],
    },
    {
      id: 'p_b2',
      title: 'Invernadero de Cristal',
      text: 'La sala está llena de lianas encantadas que os bloquean el paso con una pregunta de Ciencias.',
      isEnding: false,
      gridPos: { col: 1, row: 1 },
      choices: [],
      challenge: {
        id: 'ch_invernadero_cie',
        title: 'Jardín de cristal',
        subject: 'Ciencias',
        question: '¿Qué gas absorben principalmente las plantas durante la fotosíntesis?',
        options: ['Oxígeno (O₂)', 'Dióxido de carbono (CO₂)', 'Nitrógeno (N₂)', 'Helio (He)'],
        correctOptionIndex: 1,
        onSuccessText: '¡Correcto! Las lianas se abren y purifican el aire (+5 PV).',
        onFailureText: 'Las plantas sueltan esporas irritantes (-40 PV).',
        successHpDelta: 5,
        failureHpDelta: -40,
        failureLeadsTo: 'p_c2',
        hint: 'Las plantas liberan oxígeno, pero absorben otro gas presente en el aire.',
      },
    },
    {
      id: 'p_b3',
      title: 'Biblioteca del Cronista',
      text: 'Un autómata custodia la salida hacia los Guardianes de Plata (Este) y os plantea una cuestión de Historia.',
      isEnding: false,
      gridPos: { col: 2, row: 1 },
      choices: [],
      challenge: {
        id: 'ch_biblioteca_his',
        title: 'Archivo del cronista',
        subject: 'Historia',
        question:
          '¿Qué hecho de 1492 suele marcar el paso de la Edad Media a la Edad Moderna en España?',
        options: [
          'La Revolución Francesa',
          'La llegada de Colón a América',
          'La invención de la rueda',
          'La caída del Imperio romano',
        ],
        correctOptionIndex: 1,
        onSuccessText: '¡Acertado! El cronista os concede acceso a la cámara de plata.',
        onFailureText: 'Un tomo encantado se cierra sobre el equipo (-35 PV) y caéis al piso inferior.',
        successHpDelta: 0,
        failureHpDelta: -35,
        failureLeadsTo: 'p_c3',
        hint: 'Fue un viaje marítimo patrocinado por los Reyes Católicos.',
      },
    },
    {
      id: 'p_b4',
      title: 'Guardianes de Plata',
      text: '¡Éxito! El reloj arranca de nuevo y el consejo os nombra guardianes honoríficos de la torre. La ciudad queda a salvo.',
      isEnding: true,
      endingType: 'good',
      gridPos: { col: 3, row: 1 },
      choices: [],
    },
    {
      id: 'p_c1',
      title: 'Caldera de Vapor',
      text: 'Las tuberías amenazan con estallar. Una prueba de Lógica decide si lográis cerrar la válvula o sufrís una grave descarga de vapor.',
      isEnding: false,
      gridPos: { col: 0, row: 2 },
      choices: [],
      challenge: {
        id: 'ch_vapor_log',
        title: 'Enigma de la válvula',
        subject: 'Lógica',
        question: '¿Qué número completa la serie: 2, 6, 12, 20, 30, ___?',
        options: ['36', '40', '42', '48'],
        correctOptionIndex: 2,
        onSuccessText: '¡Brillante! Cerráis la válvula con precisión y evitáis la explosión.',
        onFailureText: '¡Estallido de vapor hirviendo! El equipo sufre graves daños (-60 PV).',
        successHpDelta: 0,
        failureHpDelta: -60,
        hint: 'Las diferencias aumentan de 2 en 2: +4, +6, +8, +10…',
      },
    },
    {
      id: 'p_c2',
      title: 'Grieta Temporal',
      text: 'Un remolino de segundos perdidos os rodea. Si falláis esta prueba de Lengua, la torre colapsará y perderéis mucha salud.',
      isEnding: false,
      gridPos: { col: 1, row: 2 },
      choices: [],
      challenge: {
        id: 'ch_grieta_len',
        title: 'Inscripción del poeta',
        subject: 'Lengua',
        question:
          'En «Las perlas de tu boca brillaban en la sala», ¿qué figura literaria se emplea?',
        options: ['Hipérbole', 'Metáfora', 'Anáfora', 'Onomatopeya'],
        correctOptionIndex: 1,
        onSuccessText: '¡Correcto! Estabilizáis la grieta y podéis regresar al invernadero.',
        onFailureText: '¡La grieta se expande con furia! Sufrís una descarga temporal devastadora (-55 PV).',
        successHpDelta: 0,
        failureHpDelta: -55,
        hint: 'Identifica un elemento real (dientes) con uno imaginario (perlas) sin usar «como».',
      },
    },
    {
      id: 'p_c3',
      title: 'Colapso de la Torre',
      text: 'La maquinaria se derrumba a vuestras espaldas. Aunque lográis salir, el gran reloj queda destruido y la misión ha fracasado.',
      isEnding: true,
      endingType: 'bad',
      gridPos: { col: 2, row: 2 },
      choices: [],
    },
    {
      id: 'p_c4',
      title: 'Noche Eterna',
      text: 'La campana agrietada detiene el reloj para siempre. La ciudad queda atrapada en una noche eterna sin amanecer.',
      isEnding: true,
      endingType: 'bad',
      gridPos: { col: 3, row: 2 },
      choices: [],
    },
  ],
};
