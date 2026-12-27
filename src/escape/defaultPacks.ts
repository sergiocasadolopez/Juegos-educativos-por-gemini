import type { EscapePack } from './protocol.ts';

export const DEFAULT_ESCAPE_PACKS: EscapePack[] = [
  {
    format: 'escape-room-v1',
    id: 'ciencias-demo',
    title: 'Laboratorio de Ciencias (Demo)',
    subject: 'Física, Química y Biología',
    description:
      'La puerta de seguridad del laboratorio se ha bloqueado. Supera ocho candados distintos (código, palabra, cálculo, opción múltiple, selección múltiple, huecos, secuencia y conexiones) para salir antes de que acabe el tiempo.',
    level: 'ESO / Bachillerato',
    defaultDurationSec: 1500,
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
        id: 'lab-3-densidad',
        type: 'number',
        title: 'Puerta 3: Densidad de la muestra',
        subject: 'Física y Química',
        prompt:
          'Una muestra mineral tiene una masa de 250 g y ocupa un volumen de 100 cm³. Introduce su densidad para calibrar la balanza.',
        clueText: 'Fórmula de la densidad: masa dividida entre volumen.',
        solution: 2.5,
        tolerance: 0.05,
        unit: 'g/cm³',
        placeholder: 'Ej.: 2,5',
        wrongPenaltySec: 15,
        explanation: 'La densidad se calcula como ρ = m / V = 250 g / 100 cm³ = 2,5 g/cm³.',
        hints: [
          {
            id: 'h-lab-3-den-a',
            text: 'Divide 250 entre 100. Puedes escribir coma o punto decimal.',
            penaltySec: 45,
          },
        ],
      },
      {
        id: 'lab-4-estado',
        type: 'choice',
        title: 'Puerta 4: Cambio de estado',
        subject: 'Física',
        prompt:
          'El hielo seco pasa directamente de estado sólido a gas sin pasar por líquido. ¿Qué nombre recibe este cambio de estado?',
        wrongPenaltySec: 15,
        explanation:
          'El paso directo de sólido a gas se denomina sublimación (y el inverso, sublimación inversa o deposición).',
        options: [
          { id: 'op-sub', label: 'Sublimación' },
          { id: 'op-con', label: 'Condensación' },
          { id: 'op-fus', label: 'Fusión' },
          { id: 'op-sol', label: 'Solidificación' },
        ],
        correctOptionId: 'op-sub',
        hints: [
          {
            id: 'h-lab-4-est-a',
            text: 'No es fusión porque no aparece ningún líquido intermedio.',
            penaltySec: 45,
          },
        ],
      },
      {
        id: 'lab-5-gases',
        type: 'multiselect',
        title: 'Puerta 5: Selector de gases nobles',
        subject: 'Química',
        prompt:
          'Para purgar la cámara debes activar únicamente las válvulas correspondientes a gases nobles (grupo 18 de la tabla periódica).',
        wrongPenaltySec: 15,
        explanation:
          'El helio (He), el neón (Ne) y el argón (Ar) son gases nobles; el oxígeno y el nitrógeno no pertenecen al grupo 18.',
        options: [
          { id: 'gn-he', label: 'Helio (He)' },
          { id: 'gn-o', label: 'Oxígeno (O)' },
          { id: 'gn-ne', label: 'Neón (Ne)' },
          { id: 'gn-n', label: 'Nitrógeno (N)' },
          { id: 'gn-ar', label: 'Argón (Ar)' },
        ],
        correctOptionIds: ['gn-he', 'gn-ne', 'gn-ar'],
        hints: [
          {
            id: 'h-lab-5-gn-a',
            text: 'Hay exactamente tres gases nobles en la lista y ninguno forma el aire que más respiramos.',
            penaltySec: 45,
          },
        ],
      },
      {
        id: 'lab-6-newton',
        type: 'fill',
        title: 'Puerta 6: Principio de la dinámica',
        subject: 'Física',
        prompt:
          'Completa el enunciado de la ley que desbloquea los pistones de la compuerta.',
        template:
          'Según la segunda ley de {{hueco}}, la {{hueco}} neta es igual al producto de la {{hueco}} por la aceleración.',
        answers: ['newton', 'fuerza', 'masa'],
        wrongPenaltySec: 15,
        explanation: 'La segunda ley de Newton establece que F = m · a (fuerza = masa × aceleración).',
        hints: [
          {
            id: 'h-lab-6-nw-a',
            text: 'La fórmula abreviada es F = m · a, formulada por Isaac...',
            penaltySec: 45,
          },
        ],
      },
      {
        id: 'lab-7-metodo',
        type: 'order',
        title: 'Puerta 7: Protocolo del método científico',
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
        id: 'lab-8-unidades',
        type: 'match',
        title: 'Puerta 8: Panel de unidades del SI',
        subject: 'Física',
        prompt:
          'Conecta cada magnitud física con su unidad oficial en el Sistema Internacional para abrir la salida final.',
        clueText: 'Cuatro cables, cuatro magnitudes físicas fundamentales o derivadas.',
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
    ],
  },
  {
    format: 'escape-room-v1',
    id: 'historia-geo',
    title: 'Archivo de Historia y Geografía',
    subject: 'Historia y Geografía',
    description:
      'Un mapa desaparecido se esconde tras seis archivadores sellados. Cruza fechas, continentes, capitales, meridianos y fuentes históricas.',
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
      {
        id: 'hg-5-meridiano',
        type: 'choice',
        title: 'Archivador 5: Meridiano de referencia',
        subject: 'Geografía',
        prompt:
          '¿Por qué ciudad europea pasa el meridiano 0° que sirve como referencia internacional para los husos horarios?',
        wrongPenaltySec: 15,
        explanation:
          'El meridiano de Greenwich atraviesa el Real Observatorio situado al sureste de Londres.',
        options: [
          { id: 'hg-lon', label: 'Londres (Greenwich)' },
          { id: 'hg-par', label: 'París' },
          { id: 'hg-mad', label: 'Madrid' },
          { id: 'hg-rom', label: 'Roma' },
        ],
        correctOptionId: 'hg-lon',
        hints: [
          {
            id: 'h-hg-5-a',
            text: 'El meridiano lleva el nombre de un barrio de la capital del Reino Unido.',
            penaltySec: 45,
          },
        ],
      },
      {
        id: 'hg-6-hueco',
        type: 'fill',
        title: 'Archivador 6: Carta de navegación',
        subject: 'Historia',
        prompt: 'Completa los dos datos que faltan en la ficha del descubrimiento de América.',
        template:
          'La expedición de Cristóbal {{hueco}} llegó al continente americano en el año {{hueco}}.',
        answers: ['colon|colón', '1492'],
        wrongPenaltySec: 15,
        explanation: 'Cristóbal Colón arribó a América el 12 de octubre de 1492.',
        hints: [
          {
            id: 'h-hg-6-a',
            text: 'Ocurrió a finales del siglo XV, ocho años antes de 1500.',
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
      'Seis manuscritos encriptados protegen el ensayo final. Descifra figuras retóricas, verbos irregulares, conceptos filosóficos y estructura textual.',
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
      {
        id: 'lf-5-multi',
        type: 'multiselect',
        title: 'Manuscrito 5: Palabras agudas',
        subject: 'Lengua',
        prompt:
          'Marca TODAS las palabras cuya sílaba tónica es la última (palabras agudas).',
        wrongPenaltySec: 15,
        explanation:
          '«Canción», «reloj» y «café» son agudas; «árbol» es llana y «música» es esdrújula.',
        options: [
          { id: 'ag-1', label: 'Canción' },
          { id: 'ag-2', label: 'Árbol' },
          { id: 'ag-3', label: 'Reloj' },
          { id: 'ag-4', label: 'Música' },
          { id: 'ag-5', label: 'Café' },
        ],
        correctOptionIds: ['ag-1', 'ag-3', 'ag-5'],
        hints: [
          {
            id: 'h-lf-5-a',
            text: 'Recuerda que las agudas pueden no llevar tilde si no terminan en n, s o vocal.',
            penaltySec: 45,
          },
        ],
      },
      {
        id: 'lf-6-fill',
        type: 'fill',
        title: 'Manuscrito 6: Máxima cartesiana',
        subject: 'Filosofía',
        prompt: 'Completa la célebre frase con la que Descartes inicia su método.',
        template: 'Pienso, luego {{hueco}}.',
        answers: ['existo'],
        wrongPenaltySec: 15,
        explanation: 'En latín «Cogito, ergo sum»: pienso, luego existo.',
        hints: [
          {
            id: 'h-lf-6-a',
            text: 'En latín se dice «Cogito, ergo sum».',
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
