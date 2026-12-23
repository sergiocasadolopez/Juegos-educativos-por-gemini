import type { AptitudeChallenge } from './storyFormat';

export interface ChallengeTemplate {
  templateId: string;
  subject: string;
  title: string;
  challenge: Omit<AptitudeChallenge, 'id'>;
}

export const CHALLENGE_SUBJECTS = [
  'Matemáticas',
  'Ciencias',
  'Historia',
  'Lengua',
  'Inglés',
  'Lógica',
] as const;

export const CHALLENGE_TEMPLATES: ChallengeTemplate[] = [
  {
    templateId: 'mat_ecuacion',
    subject: 'Matemáticas',
    title: 'Candado algebraico',
    challenge: {
      title: 'Candado algebraico',
      subject: 'Matemáticas',
      question:
        'Para desactivar el mecanismo debéis resolver la ecuación: 3x − 7 = 14. ¿Cuánto vale x?',
      options: ['x = 5', 'x = 7', 'x = 9', 'x = 21'],
      correctOptionIndex: 1,
      onSuccessText:
        '¡Correcto! Al marcar el 7 en la rueda numérica, el candado se abre sin activar las cuchillas.',
      onFailureText:
        'Error de cálculo: los engranajes se traban y liberan una descarga mecánica (-30 PV).',
      successHpDelta: 5,
      failureHpDelta: -30,
      hint: 'Primero suma 7 a ambos lados de la igualdad y luego divide entre 3.',
    },
  },
  {
    templateId: 'mat_porcentaje',
    subject: 'Matemáticas',
    title: 'Balanza de proporciones',
    challenge: {
      title: 'Balanza de proporciones',
      subject: 'Matemáticas',
      question:
        'Un cofre contiene 240 monedas. Si el peaje de la puerta es el 25% del total, ¿cuántas monedas debéis depositar?',
      options: ['40 monedas', '50 monedas', '60 monedas', '80 monedas'],
      correctOptionIndex: 2,
      onSuccessText:
        '¡Exacto! El 25% equivale a la cuarta parte: la balanza queda nivelada y podéis avanzar.',
      onFailureText:
        'La balanza se inclina bruscamente y un dardo golpea al equipo (-25 PV).',
      successHpDelta: 0,
      failureHpDelta: -25,
      hint: 'Calcular el 25% es lo mismo que dividir la cantidad entre 4.',
    },
  },
  {
    templateId: 'cie_fotosintesis',
    subject: 'Ciencias',
    title: 'Jardín de cristal',
    challenge: {
      title: 'Jardín de cristal',
      subject: 'Ciencias',
      question:
        '¿Qué gas absorben principalmente las plantas durante la fotosíntesis para fabricar glucosa?',
      options: ['Oxígeno (O₂)', 'Dióxido de carbono (CO₂)', 'Nitrógeno (N₂)', 'Metano (CH₄)'],
      correctOptionIndex: 1,
      onSuccessText:
        '¡Bien hecho! El invernadero se ilumina de verde y os regala aire fresco (+5 PV).',
      onFailureText:
        'Las plantas se marchitan de golpe y exhalan esporas irritantes (-25 PV).',
      successHpDelta: 5,
      failureHpDelta: -25,
      hint: 'Las plantas liberan oxígeno, pero necesitan otro gas del aire para producir su alimento.',
    },
  },
  {
    templateId: 'cie_estados',
    subject: 'Ciencias',
    title: 'Válvula de vapor',
    challenge: {
      title: 'Válvula de vapor',
      subject: 'Ciencias',
      question:
        '¿Cómo se llama el paso directo de estado sólido a estado gaseoso sin pasar por líquido?',
      options: ['Condensación', 'Fusión', 'Sublimación', 'Evaporación'],
      correctOptionIndex: 2,
      onSuccessText:
        '¡Correcto! Reguláis la presión del vapor justo a tiempo y despejáis el paso.',
      onFailureText:
        'La válvula se abre antes de tiempo y el vapor hirviendo os alcanza (-35 PV).',
      successHpDelta: 0,
      failureHpDelta: -35,
      hint: 'Piensa en lo que ocurre con el hielo seco o la naftalina al calentarse.',
    },
  },
  {
    templateId: 'his_edades',
    subject: 'Historia',
    title: 'Archivo del cronista',
    challenge: {
      title: 'Archivo del cronista',
      subject: 'Historia',
      question:
        '¿Qué acontecimiento de 1492 suele utilizarse en España para marcar el paso de la Edad Media a la Edad Moderna?',
      options: [
        'La Revolución Francesa',
        'La llegada de Colón a América',
        'La invención de la imprenta',
        'La caída del Imperio romano',
      ],
      correctOptionIndex: 1,
      onSuccessText:
        '¡Acertado! El cronista sella vuestro salvoconducto y abre la compuerta.',
      onFailureText:
        'El archivo se cierra de golpe y activa una trampa de arena (-25 PV).',
      successHpDelta: 0,
      failureHpDelta: -25,
      hint: 'Es un famoso viaje oceánico patrocinado por los Reyes Católicos.',
    },
  },
  {
    templateId: 'len_metafora',
    subject: 'Lengua',
    title: 'Inscripción del poeta',
    challenge: {
      title: 'Inscripción del poeta',
      subject: 'Lengua',
      question:
        'En la frase «Las perlas de tu boca brillaban en la sala», ¿qué figura literaria se emplea?',
      options: ['Hipérbole', 'Metáfora', 'Anáfora', 'Onomatopeya'],
      correctOptionIndex: 1,
      onSuccessText:
        '¡Correcto! Identificáis la comparación implícita y la losa encantada se aparta.',
      onFailureText:
        'La inscripción resuena con furia y debilita al equipo (-20 PV).',
      successHpDelta: 5,
      failureHpDelta: -20,
      hint: 'Sustituye directamente un elemento real (dientes) por otro imaginario (perlas) sin usar «como».',
    },
  },
  {
    templateId: 'ing_past',
    subject: 'Inglés',
    title: 'Puerta bilingüe',
    challenge: {
      title: 'Puerta bilingüe',
      subject: 'Inglés',
      question:
        'Completa la frase correctamente: «Yesterday our team _____ the secret key behind the clock.»',
      options: ['find', 'finded', 'found', 'finding'],
      correctOptionIndex: 2,
      onSuccessText:
        '¡Well done! La cerradura reconoce la forma irregular del verbo y cede.',
      onFailureText:
        'La puerta rechaza la palabra y libera una ráfaga de chispas (-25 PV).',
      successHpDelta: 0,
      failureHpDelta: -25,
      hint: '«Find» es un verbo irregular en pasado simple (past simple).',
    },
  },
  {
    templateId: 'log_serie',
    subject: 'Lógica',
    title: 'Enigma del péndulo',
    challenge: {
      title: 'Enigma del péndulo',
      subject: 'Lógica',
      question:
        'Observad la serie grabada en la pared: 2, 6, 12, 20, 30, ___. ¿Qué número sigue?',
      options: ['36', '40', '42', '48'],
      correctOptionIndex: 2,
      onSuccessText:
        '¡Brillante! Las diferencias crecen de dos en dos (+4, +6, +8, +10, +12). El mecanismo os premia (+5 PV).',
      onFailureText:
        'El patrón falla y una baldosa se hunde bajo vuestros pies (-35 PV).',
      successHpDelta: 5,
      failureHpDelta: -35,
      hint: 'Fíjate en cuánto sumas en cada paso: +4, +6, +8, +10…',
    },
  },
];

export function instantiateChallengeTemplate(
  template: ChallengeTemplate,
  id: string,
): AptitudeChallenge {
  return {
    id,
    ...template.challenge,
    options: [...template.challenge.options],
  };
}
