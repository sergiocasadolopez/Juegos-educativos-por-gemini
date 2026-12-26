import type { OrdenPack } from './protocol';

export const DEFAULT_ORDEN_PACKS: OrdenPack[] = [
  {
    format: 'orden-conexiones-v1',
    id: 'demo-multiasignatura',
    title: 'Demo multiasignatura (4 mecánicas)',
    subject: 'Multiasignatura',
    level: '4.º ESO',
    description:
      'Recorrido rápido con Línea temporal real (Historia/Física), Ordenar (Filosofía), Clasificar (Lengua) y Conectar (Física). Ideal para estrenar la app.',
    rounds: [
      {
        id: 'demo-linea-temporal',
        type: 'timeline',
        title: 'Hitos clave entre 1750 y 1950',
        prompt: 'Coloca cada acontecimiento en su lugar aproximado de la línea temporal.',
        subject: 'Historia',
        startYear: 1750,
        endYear: 1950,
        showDates: true,
        toleranceYears: 8,
        explanation:
          'Revolución Francesa (1789), Congreso de Viena (1815), Unificación de Alemania (1871), Hipótesis cuántica de Planck (1900, marca exacta) y Crack de 1929 (1929).',
        items: [
          { id: 'tl1', label: 'Revolución Francesa', year: 1789, hint: 'Toma de la Bastilla' },
          { id: 'tl2', label: 'Congreso de Viena', year: 1815, hint: 'Restauración europea' },
          { id: 'tl3', label: 'Unificación de Alemania', year: 1871, hint: 'Bismarck en Versalles' },
          { id: 'tl4', label: 'Hipótesis cuántica de Planck', year: 1900, hint: 'Nace la física cuántica' },
          { id: 'tl5', label: 'Crack de 1929', year: 1929, hint: 'Gran Depresión' },
        ],
      },
      {
        id: 'demo-historia-orden',
        type: 'order',
        title: 'De la Ilustración a la Segunda Guerra Mundial',
        prompt: 'Ordena estos acontecimientos históricos desde el más antiguo hasta el más reciente.',
        subject: 'Historia',
        axisLeft: 'Más antiguo',
        axisRight: 'Más reciente',
        explanation:
          'Revolución Francesa (1789), Congreso de Viena (1815), Unificación de Alemania (1871), Revolución Rusa (1917) y Crack del 29 (1929).',
        items: [
          { id: 'h1', label: 'Revolución Francesa', hint: 'Toma de la Bastilla' },
          { id: 'h2', label: 'Congreso de Viena', hint: 'Restauración europea' },
          { id: 'h3', label: 'Unificación de Alemania', hint: 'Bismarck en Versalles' },
          { id: 'h4', label: 'Revolución Rusa', hint: 'Caída del zar' },
          { id: 'h5', label: 'Crack de 1929', hint: 'Gran Depresión' },
        ],
      },
      {
        id: 'demo-lengua-clasificar',
        type: 'classify',
        title: 'Categorías gramaticales y figuras',
        prompt: 'Clasifica cada ejemplo en el grupo lingüístico que le corresponde.',
        subject: 'Lengua',
        explanation:
          'La metáfora identifica dos términos sin nexo; la hipérbole exagera; el epíteto resalta una cualidad propia del sustantivo.',
        categories: [
          { id: 'metafora', label: 'Metáfora' },
          { id: 'hiperbole', label: 'Hipérbole' },
          { id: 'epiteto', label: 'Epíteto' },
        ],
        items: [
          { id: 'l1', label: 'Sus dientes son perlas', categoryId: 'metafora' },
          { id: 'l2', label: 'Te lo dije un millón de veces', categoryId: 'hiperbole' },
          { id: 'l3', label: 'La blanca nieve', categoryId: 'epiteto' },
          { id: 'l4', label: 'El tiempo es oro', categoryId: 'metafora' },
          { id: 'l5', label: 'Lloró mares por su partida', categoryId: 'hiperbole' },
          { id: 'l6', label: 'El ardiente fuego', categoryId: 'epiteto' },
        ],
      },
      {
        id: 'demo-fisica-conectar',
        type: 'connect',
        title: 'Magnitudes y unidades del Sistema Internacional',
        prompt: 'Conecta cada magnitud física con su unidad oficial en el Sistema Internacional.',
        subject: 'Física',
        leftLabel: 'Magnitud',
        rightLabel: 'Unidad SI',
        explanation:
          'La fuerza se mide en newton (N), la energía/trabajo en julio (J), la potencia en vatio (W), la presión en pascal (Pa) y la frecuencia en hercio (Hz).',
        pairs: [
          { id: 'f1', left: 'Fuerza', right: 'Newton (N)' },
          { id: 'f2', left: 'Energía y trabajo', right: 'Julio (J)' },
          { id: 'f3', left: 'Potencia', right: 'Vatio (W)' },
          { id: 'f4', left: 'Presión', right: 'Pascal (Pa)' },
          { id: 'f5', left: 'Frecuencia', right: 'Hercio (Hz)' },
        ],
      },
      {
        id: 'demo-filosofia-orden',
        type: 'order',
        title: 'Etapas de la historia de la filosofía',
        prompt: 'Sitúa estas corrientes en orden cronológico según su aparición principal.',
        subject: 'Filosofía',
        axisLeft: 'Antigüedad',
        axisRight: 'Siglo XX',
        explanation:
          'Filosofía presocrática (s. VI a.C.), Escolástica medieval (s. XIII), Racionalismo moderno (s. XVII), Ilustración crítica (s. XVIII) y Existencialismo (s. XX).',
        items: [
          { id: 'ph1', label: 'Presocráticos', hint: 'Paso del mito al logos' },
          { id: 'ph2', label: 'Escolástica', hint: 'Razón y fe en la Edad Media' },
          { id: 'ph3', label: 'Racionalismo', hint: 'Duda metódica de Descartes' },
          { id: 'ph4', label: 'Idealismo crítico (Kant)', hint: 'Giro copernicano' },
          { id: 'ph5', label: 'Existencialismo', hint: 'La existencia precede a la esencia' },
        ],
      },
    ],
  },
  {
    format: 'orden-conexiones-v1',
    id: 'historia-geografia',
    title: 'Historia y Geografía: Causas y Territorio',
    subject: 'Historia',
    level: '4.º ESO',
    description:
      'Secuencia de la España contemporánea, clasificación de climas y relaciones causa–efecto en procesos históricos.',
    rounds: [
      {
        id: 'hg-timeline',
        type: 'timeline',
        title: 'España en el siglo XX sobre la línea real',
        prompt: 'Sitúa cada etapa de España en su año aproximado entre 1900 y 2000.',
        subject: 'Historia',
        startYear: 1900,
        endYear: 2000,
        showDates: true,
        toleranceYears: 5,
        explanation:
          'Primo de Rivera (1923), II República (1931), Guerra Civil (1936), Constitución (1978) e ingreso en la CEE (1986).',
        items: [
          { id: 'hgt1', label: 'Dictadura de Primo de Rivera', year: 1923 },
          { id: 'hgt2', label: 'Proclamación de la II República', year: 1931 },
          { id: 'hgt3', label: 'Inicio de la Guerra Civil', year: 1936 },
          { id: 'hgt4', label: 'Constitución española', year: 1978 },
          { id: 'hgt5', label: 'Ingreso en la CEE', year: 1986 },
        ],
      },
      {
        id: 'hg-orden',
        type: 'order',
        title: 'España en el siglo XX',
        prompt: 'Ordena cronológicamente estas etapas de la historia reciente de España.',
        subject: 'Historia',
        axisLeft: 'Inicio siglo XX',
        axisRight: 'Final siglo XX',
        explanation:
          'Dictadura de Primo de Rivera (1923), II República (1931), Guerra Civil (1936), Transición y Constitución (1978) y entrada en la CEE (1986).',
        items: [
          { id: 'es1', label: 'Dictadura de Primo de Rivera' },
          { id: 'es2', label: 'Proclamación de la II República' },
          { id: 'es3', label: 'Guerra Civil española' },
          { id: 'es4', label: 'Constitución de 1978' },
          { id: 'es5', label: 'Ingreso en la Comunidad Europea' },
        ],
      },
      {
        id: 'hg-clasificar',
        type: 'classify',
        title: 'Climas de la península ibérica',
        prompt: 'Asigna cada rasgo geográfico al clima correspondiente.',
        subject: 'Geografía',
        explanation:
          'El clima oceánico presenta lluvias todo el año; el mediterráneo sufre sequía estival; el de montaña destaca por temperaturas bajas y precipitaciones abundantes.',
        categories: [
          { id: 'oceanico', label: 'Oceánico' },
          { id: 'mediterraneo', label: 'Mediterráneo' },
          { id: 'montana', label: 'De montaña' },
        ],
        items: [
          { id: 'g1', label: 'Lluvias abundantes todo el año', categoryId: 'oceanico' },
          { id: 'g2', label: 'Veranos secos y calurosos', categoryId: 'mediterraneo' },
          { id: 'g3', label: 'Precipitaciones en forma de nieve en invierno', categoryId: 'montana' },
          { id: 'g4', label: 'Bosques caducifolios (robles y hayas)', categoryId: 'oceanico' },
          { id: 'g5', label: 'Bosque perennifolio (encinas y olivos)', categoryId: 'mediterraneo' },
          { id: 'g6', label: 'Vegetación escalonada en pisos', categoryId: 'montana' },
        ],
      },
      {
        id: 'hg-conectar',
        type: 'connect',
        title: 'Causa y efecto en la Edad Moderna y Contemporánea',
        prompt: 'Une cada proceso histórico con su consecuencia directa más importante.',
        subject: 'Historia',
        leftLabel: 'Causa',
        rightLabel: 'Consecuencia',
        explanation:
          'Cada transformación económica, social o política desencadenó cambios estructurales en la demografía, los mapas y los derechos ciudadanos.',
        pairs: [
          { id: 'ce1', left: 'Revolución agrícola e industrial', right: 'Éxodo rural y crecimiento urbano' },
          { id: 'ce2', left: 'Invención de la imprenta', right: 'Difusión masiva de libros e ideas' },
          { id: 'ce3', left: 'Tratado de Versalles (1919)', right: 'Descontento alemán y tensiones en Europa' },
          { id: 'ce4', left: 'Conferencia de Berlín (1884)', right: 'Reparto colonial de África' },
        ],
      },
    ],
  },
  {
    format: 'orden-conexiones-v1',
    id: 'ciencias-stem',
    title: 'Física, Química y Matemáticas',
    subject: 'Química',
    level: '3.º–4.º ESO',
    description:
      'Método científico y jerarquía de operaciones, cambios físicos vs. químicos y conexión entre compuestos, leyes y fórmulas.',
    rounds: [
      {
        id: 'stem-orden',
        type: 'order',
        title: 'Pasos del método científico',
        prompt: 'Ordena las fases habituales de una investigación científica desde el inicio.',
        subject: 'Física',
        axisLeft: 'Primer paso',
        axisRight: 'Último paso',
        explanation:
          'Toda investigación parte de observar un fenómeno, formular una hipótesis comprobable, diseñar un experimento, analizar resultados y comunicar conclusiones.',
        items: [
          { id: 'mc1', label: 'Observación y pregunta' },
          { id: 'mc2', label: 'Formulación de hipótesis' },
          { id: 'mc3', label: 'Experimentación controlada' },
          { id: 'mc4', label: 'Análisis de datos y gráficas' },
          { id: 'mc5', label: 'Conclusión y verificación' },
        ],
      },
      {
        id: 'stem-clasificar',
        type: 'classify',
        title: 'Cambios físicos frente a cambios químicos',
        prompt: 'Clasifica cada proceso según si altera o no la naturaleza química de las sustancias.',
        subject: 'Química',
        explanation:
          'Si la sustancia sigue siendo la misma (estado, forma, mezcla), es cambio físico; si aparecen sustancias nuevas (combustión, oxidación, fermentación), es químico.',
        categories: [
          { id: 'fisico', label: 'Cambio físico' },
          { id: 'quimico', label: 'Cambio químico' },
        ],
        items: [
          { id: 'q1', label: 'Fusión de un cubito de hielo', categoryId: 'fisico' },
          { id: 'q2', label: 'Combustión de la madera', categoryId: 'quimico' },
          { id: 'q3', label: 'Disolver sal en agua', categoryId: 'fisico' },
          { id: 'q4', label: 'Oxidación de un clavo de hierro', categoryId: 'quimico' },
          { id: 'q5', label: 'Doblar una lámina de aluminio', categoryId: 'fisico' },
          { id: 'q6', label: 'Fermentación de la uva', categoryId: 'quimico' },
        ],
      },
      {
        id: 'stem-conectar',
        type: 'connect',
        title: 'Fórmulas y leyes fundamentales',
        prompt: 'Empareja cada expresión matemática o física con el concepto al que pertenece.',
        subject: 'Matemáticas',
        leftLabel: 'Concepto / Ley',
        rightLabel: 'Expresión',
        explanation:
          'Reconocer rápidamente cada ley permite modelar problemas de movimiento, electricidad, densidad y geometría.',
        pairs: [
          { id: 'm1', left: 'Segunda ley de Newton', right: 'F = m · a' },
          { id: 'm2', left: 'Ley de Ohm', right: 'V = I · R' },
          { id: 'm3', left: 'Densidad', right: 'd = m / V' },
          { id: 'm4', left: 'Teorema de Pitágoras', right: 'a² + b² = c²' },
          { id: 'm5', left: 'Velocidad media (MRU)', right: 'v = Δx / Δt' },
        ],
      },
    ],
  },
  {
    format: 'orden-conexiones-v1',
    id: 'lengua-ingles-filosofia',
    title: 'Lengua, Inglés y Filosofía',
    subject: 'Inglés',
    level: '4.º ESO',
    description:
      'Estructura de un texto argumentativo, tiempos verbales en inglés y relación entre pensadores y tesis filosóficas.',
    rounds: [
      {
        id: 'lif-orden',
        type: 'order',
        title: 'Estructura del texto argumentativo',
        prompt: 'Ordena los bloques para construir una argumentación clara y coherente.',
        subject: 'Lengua',
        axisLeft: 'Apertura',
        axisRight: 'Cierre',
        explanation:
          'Primero se contextualiza el tema, se enuncia la tesis, se desarrollan argumentos, se refuta una objeción posible y se cierra con la conclusión.',
        items: [
          { id: 'ta1', label: 'Presentación del tema' },
          { id: 'ta2', label: 'Exposición de la tesis' },
          { id: 'ta3', label: 'Cuerpo de argumentos' },
          { id: 'ta4', label: 'Contraargumento y refutación' },
          { id: 'ta5', label: 'Conclusión y síntesis' },
        ],
      },
      {
        id: 'lif-clasificar',
        type: 'classify',
        title: 'English Verb Tenses in Context',
        prompt: 'Clasifica cada frase en inglés según su tiempo verbal principal.',
        subject: 'Inglés',
        explanation:
          'El Present Simple indica hábitos; el Past Continuous describe acciones en progreso en el pasado; el Present Perfect conecta el pasado con el presente.',
        categories: [
          { id: 'pres_simple', label: 'Present Simple' },
          { id: 'past_cont', label: 'Past Continuous' },
          { id: 'pres_perf', label: 'Present Perfect' },
        ],
        items: [
          { id: 'en1', label: 'She usually takes the bus.', categoryId: 'pres_simple' },
          { id: 'en2', label: 'They were studying at 8 pm.', categoryId: 'past_cont' },
          { id: 'en3', label: 'We have finished the project.', categoryId: 'pres_perf' },
          { id: 'en4', label: 'Water boils at 100 degrees.', categoryId: 'pres_simple' },
          { id: 'en5', label: 'I was walking when it rained.', categoryId: 'past_cont' },
          { id: 'en6', label: 'Have you ever visited Lisbon?', categoryId: 'pres_perf' },
        ],
      },
      {
        id: 'lif-conectar',
        type: 'connect',
        title: 'Pensadores y conceptos clave',
        prompt: 'Conecta cada filósofo o filósofa con la idea que mejor representa su obra.',
        subject: 'Filosofía',
        leftLabel: 'Autor / Autora',
        rightLabel: 'Idea clave',
        explanation:
          'Distinguir las nociones esenciales de cada autor facilita comparar sus respuestas ante el conocimiento, la ética y la libertad.',
        pairs: [
          { id: 'fp1', left: 'Platón', right: 'Alegoría de la caverna' },
          { id: 'fp2', left: 'Descartes', right: 'Pienso, luego existo' },
          { id: 'fp3', left: 'Kant', right: 'Imperativo categórico' },
          { id: 'fp4', left: 'Simone de Beauvoir', right: 'No se nace mujer: se llega a serlo' },
          { id: 'fp5', left: 'Sócrates', right: 'Solo sé que no sé nada' },
        ],
      },
    ],
  },
];

export function getDefaultPackById(packId: string | undefined): OrdenPack {
  if (packId) {
    const found = DEFAULT_ORDEN_PACKS.find((p) => p.id === packId);
    if (found) return structuredClone(found);
  }
  return structuredClone(DEFAULT_ORDEN_PACKS[0]);
}
