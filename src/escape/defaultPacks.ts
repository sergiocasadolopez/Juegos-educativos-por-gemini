import type { EscapePack } from './protocol.ts';

export const DEFAULT_ESCAPE_PACKS: EscapePack[] = [
  {
    format: 'escape-room-v1',
    id: 'ciencias-demo',
    title: 'Laboratorio de Ciencias (Demo)',
    subject: 'Física, Química y Biología',
    description:
      'La puerta de seguridad del laboratorio se ha bloqueado. Resuelve cinco enigmas de código, palabra clave, secuencia y conexiones para salir antes de que acabe el tiempo.',
    level: 'ESO / Bachillerato',
    defaultDurationSec: 1200,
    defaultWrongPenaltySec: 15,
    locks: [
      {
        id: 'lab-1-agua',
        type: 'code',
        title: 'Puerta 1: Números atómicos',
        subject: 'Química',
        prompt:
          'La caja de seguridad pide el código formado por el número atómico del carbono seguido del número atómico del oxígeno y, por último, el del hidrógeno.',
        clueText: 'Orden exacto: Carbono (C) · Oxígeno (O) · Hidrógeno (H)',
        numericOnly: true,
        solution: '681',
        placeholder: '3 dígitos',
        wrongPenaltySec: 15,
        explanation:
          'En la tabla periódica, C tiene Z = 6, O tiene Z = 8 y H tiene Z = 1, formando el código 681.',
        hints: [
          {
            id: 'h-lab-1-a',
            text: 'El hidrógeno es el primer elemento de la tabla periódica.',
            penaltySec: 45,
          },
          {
            id: 'h-lab-1-b',
            text: 'El carbono tiene 6 protones y el oxígeno tiene 8.',
            penaltySec: 60,
          },
        ],
      },
      {
        id: 'lab-2-energia',
        type: 'word',
        title: 'Puerta 2: El proceso de la luz',
        subject: 'Biología',
        prompt:
          'En la pizarra del invernadero aparece: «Dióxido de carbono + agua + luz solar → glucosa + oxígeno». ¿Cómo se llama este proceso?',
        clueText: 'Es el proceso que realizan las plantas verdes, algas y cianobacterias.',
        acceptedAnswers: ['fotosintesis', 'la fotosintesis'],
        placeholder: 'Nombre del proceso',
        wrongPenaltySec: 15,
        explanation:
          'La fotosíntesis transforma la energía luminosa en energía química almacenada en moléculas de glucosa.',
        hints: [
          {
            id: 'h-lab-2-a',
            text: 'Empieza por «foto-» (luz) y termina en «-síntesis».',
            penaltySec: 45,
          },
        ],
      },
      {
        id: 'lab-3-metodo',
        type: 'order',
        title: 'Puerta 3: Protocolo del método científico',
        subject: 'Física',
        prompt:
          'Ordena las fases del método científico desde la primera hasta la última para reactivar la consola.',
        clueText: 'Primero se observa un fenómeno; al final se comparten los hallazgos.',
        wrongPenaltySec: 15,
        explanation:
          'El método científico sigue una secuencia lógica que permite contrastar ideas con evidencias reproducibles.',
        items: [
          { id: 'obs', label: 'Observación y pregunta' },
          { id: 'hip', label: 'Formulación de hipótesis' },
          { id: 'exp', label: 'Experimentación controlada' },
          { id: 'ana', label: 'Análisis de resultados y conclusión' },
        ],
        hints: [
          {
            id: 'h-lab-3-a',
            text: 'No puedes diseñar el experimento antes de plantear una hipótesis.',
            penaltySec: 45,
          },
        ],
      },
      {
        id: 'lab-4-unidades',
        type: 'match',
        title: 'Puerta 4: Panel de unidades del SI',
        subject: 'Física',
        prompt:
          'Conecta cada magnitud física con su unidad oficial en el Sistema Internacional para equilibrar el circuito.',
        clueText: 'Cuatro cables, cuatro magnitudes fundamentales o derivadas.',
        wrongPenaltySec: 15,
        explanation:
          'El SI unifica medidas en ciencia: fuerza en newton, energía en julio, potencia en vatio y presión en pascal.',
        pairs: [
          { id: 'p-f', left: 'Fuerza', right: 'Newton (N)' },
          { id: 'p-e', left: 'Energía', right: 'Julio (J)' },
          { id: 'p-p', left: 'Potencia', right: 'Vatio (W)' },
          { id: 'p-pr', left: 'Presión', right: 'Pascal (Pa)' },
        ],
        hints: [
          {
            id: 'h-lab-4-a',
            text: 'Recuerda que la potencia mide julios por segundo (vatio).',
            penaltySec: 45,
          },
          {
            id: 'h-lab-4-b',
            text: 'La fuerza se mide en la unidad bautizada en honor a Isaac Newton.',
            penaltySec: 60,
          },
        ],
      },
      {
        id: 'lab-5-matematica',
        type: 'code',
        title: 'Puerta 5: Ecuación de salida',
        subject: 'Matemáticas',
        prompt:
          'Última cerradura: si un triángulo rectángulo tiene catetos de 3 m y 4 m, y la clave es «hipotenusa × área», ¿qué número abre la puerta?',
        clueText: 'Calcula primero la hipotenusa (Teorema de Pitágoras) y luego el área (base × altura / 2).',
        numericOnly: true,
        solution: '30',
        placeholder: 'Resultado numérico',
        wrongPenaltySec: 20,
        explanation:
          'La hipotenusa vale √(3² + 4²) = 5 m y el área vale (3 × 4) / 2 = 6 m². El producto 5 × 6 = 30 abre el laboratorio.',
        hints: [
          {
            id: 'h-lab-5-a',
            text: '3, 4 y 5 forman una terna pitagórica clásica.',
            penaltySec: 45,
          },
          {
            id: 'h-lab-5-b',
            text: 'No olvides dividir entre 2 al calcular el área del triángulo.',
            penaltySec: 60,
          },
        ],
      },
    ],
  },
  {
    format: 'escape-room-v1',
    id: 'historia-geo',
    title: 'Archivo de Historia y Geografía',
    subject: 'Historia y Geografía',
    description:
      'Un mapa desaparecido se esconde tras cuatro archivadores sellados. Cruza fechas, continentes, capitales y causas históricas.',
    level: '2.º - 4.º ESO',
    defaultDurationSec: 1200,
    defaultWrongPenaltySec: 15,
    locks: [
      {
        id: 'hg-1-fechas',
        type: 'code',
        title: 'Archivador 1: El año clave',
        subject: 'Historia',
        prompt:
          '¿En qué año se produjo el inicio de la Revolución Francesa con la toma de la Bastilla?',
        clueText: 'Cuatro cifras en el último cuarto del siglo XVIII.',
        numericOnly: true,
        solution: '1789',
        placeholder: 'Año de 4 dígitos',
        wrongPenaltySec: 15,
        explanation:
          'La toma de la Bastilla ocurrió el 14 de julio de 1789 y marca tradicionalmente el inicio de la Edad Contemporánea.',
        hints: [
          {
            id: 'h-hg-1-a',
            text: 'Ocurrió justo once años antes del año 1800.',
            penaltySec: 45,
          },
        ],
      },
      {
        id: 'hg-2-etapas',
        type: 'order',
        title: 'Archivador 2: Edades de la Historia',
        subject: 'Historia',
        prompt: 'Ordena las cuatro edades históricas desde la más antigua hasta la más reciente.',
        clueText: 'Desde las primeras civilizaciones con escritura hasta el presente.',
        wrongPenaltySec: 15,
        explanation:
          'Las grandes etapas tradicionales de la historiografía occidental son Antigua, Media, Moderna y Contemporánea.',
        items: [
          { id: 'ant', label: 'Edad Antigua' },
          { id: 'med', label: 'Edad Media' },
          { id: 'mod', label: 'Edad Moderna' },
          { id: 'con', label: 'Edad Contemporánea' },
        ],
        hints: [
          {
            id: 'h-hg-2-a',
            text: 'La Edad Moderna empieza entre la Edad Media y la Contemporánea.',
            penaltySec: 45,
          },
        ],
      },
      {
        id: 'hg-3-capitales',
        type: 'match',
        title: 'Archivador 3: Brújula de capitales',
        subject: 'Geografía',
        prompt: 'Empareja cada país con su capital para desbloquear el cajón del atlas.',
        wrongPenaltySec: 15,
        explanation:
          'Canberra es capital de Australia (no Sídney), Ottawa de Canadá, Lisboa de Portugal y Rabat de Marruecos.',
        pairs: [
          { id: 'p-au', left: 'Australia', right: 'Canberra' },
          { id: 'p-ca', left: 'Canadá', right: 'Ottawa' },
          { id: 'p-pt', left: 'Portugal', right: 'Lisboa' },
          { id: 'p-ma', left: 'Marruecos', right: 'Rabat' },
        ],
        hints: [
          {
            id: 'h-hg-3-a',
            text: 'La capital de Australia no es Sídney ni Melbourne.',
            penaltySec: 45,
          },
        ],
      },
      {
        id: 'hg-4-linea',
        type: 'word',
        title: 'Archivador 4: Coordenadas cero',
        subject: 'Geografía',
        prompt:
          '¿Cómo se llama el paralelo de latitud 0° que divide la Tierra en hemisferio norte y hemisferio sur?',
        acceptedAnswers: ['ecuador', 'el ecuador', 'linea del ecuador'],
        placeholder: 'Nombre del paralelo',
        wrongPenaltySec: 15,
        explanation:
          'El ecuador es el paralelo máximo (0° de latitud) y da nombre al país sudamericano atravesado por esta línea.',
        hints: [
          {
            id: 'h-hg-4-a',
            text: 'También es el nombre de un país de América del Sur.',
            penaltySec: 45,
          },
        ],
      },
    ],
  },
  {
    format: 'escape-room-v1',
    id: 'lengua-filo',
    title: 'Cámara de Lengua, Inglés y Filosofía',
    subject: 'Humanidades',
    description:
      'Cuatro manuscritos encriptados protegen el ensayo final. Descifra figuras retóricas, verbos irregulares y conceptos filosóficos.',
    level: '3.º ESO - Bachillerato',
    defaultDurationSec: 1200,
    defaultWrongPenaltySec: 15,
    locks: [
      {
        id: 'lf-1-figura',
        type: 'word',
        title: 'Manuscrito 1: Retórica',
        subject: 'Lengua',
        prompt:
          '«Tus cabellos son de oro». ¿Qué figura literaria identifica un término real con uno imaginario sin usar la palabra «como»?',
        acceptedAnswers: ['metafora', 'la metafora'],
        placeholder: 'Nombre de la figura',
        wrongPenaltySec: 15,
        explanation:
          'La metáfora identifica dos términos por semejanza; si incluyese el nexo «como» sería una comparación o símil.',
        hints: [
          {
            id: 'h-lf-1-a',
            text: 'Si dijese «como el oro» sería un símil; al quitar el nexo se convierte en...',
            penaltySec: 45,
          },
        ],
      },
      {
        id: 'lf-2-english',
        type: 'match',
        title: 'Manuscrito 2: Irregular verbs',
        subject: 'Inglés',
        prompt: 'Conecta cada infinitivo inglés con su forma en past participle.',
        wrongPenaltySec: 15,
        explanation:
          'Las formas de participio pasado son: go → gone, write → written, see → seen y break → broken.',
        pairs: [
          { id: 'v-go', left: 'go', right: 'gone' },
          { id: 'v-wr', left: 'write', right: 'written' },
          { id: 'v-se', left: 'see', right: 'seen' },
          { id: 'v-br', left: 'break', right: 'broken' },
        ],
        hints: [
          {
            id: 'h-lf-2-a',
            text: 'El participio de «write» lleva doble «t».',
            penaltySec: 45,
          },
        ],
      },
      {
        id: 'lf-3-filo',
        type: 'order',
        title: 'Manuscrito 3: Historia de la filosofía',
        subject: 'Filosofía',
        prompt: 'Ordena a estos filósofos del más antiguo al más moderno.',
        wrongPenaltySec: 15,
        explanation:
          'La secuencia histórica correcta es Sócrates (siglo V a.C.), Descartes (XVII), Kant (XVIII) y Nietzsche (XIX).',
        items: [
          { id: 'soc', label: 'Sócrates (Antigua Grecia)' },
          { id: 'des', label: 'René Descartes (Racionalismo)' },
          { id: 'kan', label: 'Immanuel Kant (Ilustración)' },
          { id: 'nie', label: 'Friedrich Nietzsche (Siglo XIX)' },
        ],
        hints: [
          {
            id: 'h-lf-3-a',
            text: 'Descartes vivió en el siglo XVII, antes que la Ilustración de Kant.',
            penaltySec: 45,
          },
        ],
      },
      {
        id: 'lf-4-silabas',
        type: 'code',
        title: 'Manuscrito 4: Métrica de cierre',
        subject: 'Lengua',
        prompt:
          '¿Cuántos versos tiene en total un soneto clásico (dos cuartetos más dos tercetos)?',
        clueText: 'Un cuarteto tiene 4 versos y un terceto tiene 3.',
        numericOnly: true,
        solution: '14',
        placeholder: 'Número de versos',
        wrongPenaltySec: 15,
        explanation:
          'Un soneto clásico suma 4 + 4 + 3 + 3 = 14 versos, generalmente endecasílabos.',
        hints: [
          {
            id: 'h-lf-4-a',
            text: 'Suma (2 × 4) + (2 × 3).',
            penaltySec: 45,
          },
        ],
      },
    ],
  },
];

export function getDefaultEscapePackById(id?: string): EscapePack {
  if (!id) return DEFAULT_ESCAPE_PACKS[0];
  return DEFAULT_ESCAPE_PACKS.find((p) => p.id === id) ?? DEFAULT_ESCAPE_PACKS[0];
}
