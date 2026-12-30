import type { SubastaPack } from './protocol.ts';

export const DEFAULT_SUBASTA_PACKS: SubastaPack[] = [
  {
    format: 'subasta-conocimiento-v1',
    id: 'demo-multiasignatura',
    title: 'Reto Multiasignatura (Demo · 4 rondas)',
    subject: 'Multidisciplinar',
    level: '4.º ESO / Bachillerato',
    description:
      'Cuatro retos combinando lotes directos caros e indirectos baratos: cálculo de Física, opción múltiple de Historia, conexiones de Lengua y una defensa presencial de Filosofía evaluada por el profesor.',
    defaultStartingBudget: 1000,
    defaultReward: 600,
    defaultPenalty: 200,
    defaultBidIncrement: 50,
    defaultAuctionDurationSec: 120,
    defaultSolvingDurationSec: 120,
    rounds: [
      {
        id: 'demo-r1',
        type: 'number',
        title: 'Energía de una caída libre',
        subject: 'Física',
        auctionSummary:
          'Calcula la velocidad con la que un objeto toca el suelo tras caer desde una altura desconocida.',
        prompt:
          'Un objeto de masa 2 kg cae sin rozamiento desde el reposo desde la azotea de una torre. ¿Con qué velocidad (en m/s) llega al suelo? Usa g = 10 m/s².',
        showPromptInAuction: false,
        solution: 20,
        tolerance: 0.5,
        unit: 'm/s',
        placeholder: 'Ejemplo: 14,5',
        reward: 600,
        penalty: 200,
        explanation:
          'Por conservación de la energía mecánica (o MRUA), v = √(2·g·h) = √(2 · 10 · 20) = √400 = 20 m/s. La masa no influye.',
        lots: [
          {
            id: 'd1-l1',
            title: 'Lote A · Altura exacta de la torre',
            teaser: 'Revela directamente la altura h en metros desde la que se deja caer el objeto.',
            tier: 'direct',
            startingBid: 250,
            content: 'Altura de la azotea: h = 20 metros.',
          },
          {
            id: 'd1-l2',
            title: 'Lote B · Fórmula de impacto',
            teaser: 'Entrega la ecuación despejada de velocidad en caída libre.',
            tier: 'intermediate',
            startingBid: 100,
            content: 'Conservación de energía: m·g·h = ½·m·v²  ⇒  v = √(2·g·h).',
          },
          {
            id: 'd1-l3',
            title: 'Lote C · Cronómetro parcial',
            teaser: 'Dato indirecto: tiempo que tarda el objeto en recorrer todo el trayecto.',
            tier: 'indirect',
            startingBid: 50,
            content: 'El cronómetro marcó exactamente t = 2 segundos de caída total.',
          },
          {
            id: 'd1-l4',
            title: 'Lote D · Energía potencial inicial',
            teaser: 'Dato indirecto expresado en julios en el instante de soltar el objeto.',
            tier: 'indirect',
            startingBid: 50,
            content: 'La energía potencial gravitatoria inicial era de 400 J (masa = 2 kg, g = 10 m/s²).',
          },
        ],
      },
      {
        id: 'demo-r2',
        type: 'choice',
        title: 'El tratado que cerró un imperio',
        subject: 'Historia',
        auctionSummary:
          'Identifica el tratado histórico decisivo del siglo XX a partir de fuentes y pistas.',
        prompt:
          '¿Qué tratado puso fin oficialmente a la Primera Guerra Mundial entre los Aliados y Alemania en junio de 1919?',
        showPromptInAuction: false,
        options: [
          { id: 'c1', label: 'Tratado de Versalles' },
          { id: 'c2', label: 'Tratado de Tordesillas' },
          { id: 'c3', label: 'Paz de Westfalia' },
          { id: 'c4', label: 'Tratado de Utrecht' },
        ],
        correctOptionId: 'c1',
        reward: 500,
        penalty: 150,
        explanation:
          'Firmado el 28 de junio de 1919 en la Galería de los Espejos del Palacio de Versalles, impuso duras reparaciones y restricciones a Alemania.',
        lots: [
          {
            id: 'd2-l1',
            title: 'Lote A · Sede de la firma',
            teaser: 'Indica el nombre del palacio francés donde se firmó el acuerdo.',
            tier: 'direct',
            startingBid: 200,
            content: 'Se firmó en la Galería de los Espejos del Palacio de Versalles (Francia).',
          },
          {
            id: 'd2-l2',
            title: 'Lote B · Cronología y participantes',
            teaser: 'Sitúa el año exacto y el bando vencido del conflicto.',
            tier: 'intermediate',
            startingBid: 100,
            content: 'Se firmó en 1919, cinco años después del inicio de la Gran Guerra, y fijó las reparaciones alemanas.',
          },
          {
            id: 'd2-l3',
            title: 'Lote C · Descarte del siglo XVII',
            teaser: 'Pista indirecta sobre uno de los acuerdos que no pertenece a este siglo.',
            tier: 'indirect',
            startingBid: 50,
            content: 'La Paz de Westfalia (1648) cerró la Guerra de los Treinta Años, no un conflicto contemporáneo.',
          },
          {
            id: 'd2-l4',
            title: 'Lote D · Pista sobre el reparto atlántico',
            teaser: 'Indica qué tratado solo dividió zonas de navegación entre coronas ibéricas.',
            tier: 'indirect',
            startingBid: 50,
            content: 'Tordesillas (1494) repartió tierras entre Castilla y Portugal; Utrecht (1713) cerró la Sucesión española.',
          },
        ],
      },
      {
        id: 'demo-r3',
        type: 'match',
        title: 'Figuras retóricas en contexto',
        subject: 'Lengua',
        auctionSummary:
          'Empareja cuatro ejemplos literarios con la figura retórica que contienen.',
        prompt:
          'Conecta cada expresión literaria con la figura retórica exacta que emplea.',
        showPromptInAuction: true,
        pairs: [
          { id: 'm1', left: '«Sus cabellos son de oro»', right: 'Metáfora' },
          { id: 'm2', left: '«Te lo dije un millón de veces»', right: 'Hipérbole' },
          { id: 'm3', left: '«El viento susurra entre los árboles»', right: 'Personificación' },
          { id: 'm4', left: '«Tus ojos brillan como luceros»', right: 'Símil' },
        ],
        reward: 650,
        penalty: 200,
        explanation:
          'La metáfora identifica dos términos sin nexo; el símil incluye «como»; la hipérbole exagera; la personificación atribuye rasgos humanos a objetos o fenómenos.',
        lots: [
          {
            id: 'd3-l1',
            title: 'Lote A · Tabla de definiciones completa',
            teaser: 'Define con precisión las cuatro figuras implicadas.',
            tier: 'direct',
            startingBid: 250,
            content: 'Metáfora: identificación sin «como». Símil: comparación con «como». Hipérbole: exageración. Personificación: rasgos humanos a seres inanimados.',
          },
          {
            id: 'd3-l2',
            title: 'Lote B · Clave del nexo comparativo',
            teaser: 'Distingue las dos figuras que suelen confundirse entre sí.',
            tier: 'intermediate',
            startingBid: 100,
            content: 'Si aparece un nexo explícito («como», «parece», «cual»), es comparación/símil; si desaparece, metáfora.',
          },
          {
            id: 'd3-l3',
            title: 'Lote C · Etimología griega',
            teaser: 'Dato indirecto basado en el origen de una de las palabras.',
            tier: 'indirect',
            startingBid: 50,
            content: '«Hyper-» significa «sobre» o «exceso» en griego antiguo.',
          },
        ],
      },
      {
        id: 'demo-r4',
        type: 'manual',
        title: 'Defensa oral: desmontar una falacia',
        subject: 'Filosofía',
        auctionSummary:
          'Reto presencial: cada equipo expone durante 45 segundos su argumento y el profesor decide si es correcto.',
        prompt:
          'Analiza en voz alta la frase: «Ese plan de reciclaje no sirve porque el alcalde no recicla en su casa». Identifica qué falacia comete y propón un contraargumento sólido.',
        showPromptInAuction: true,
        rubric:
          'Correcta si identifica la falacia ad hominem (atacar a la persona en vez del argumento) y propone un criterio objetivo para evaluar el plan.',
        placeholder: 'Ejemplo: «Listos para exponer»',
        reward: 800,
        penalty: 250,
        explanation:
          'Es una falacia ad hominem (tu quoque): la coherencia personal del emisor no invalida por sí misma la eficacia técnica de una medida.',
        lots: [
          {
            id: 'd4-l1',
            title: 'Lote A · Nombre exacto de la falacia',
            teaser: 'Revela el nombre latino y la definición exacta del fallo lógico.',
            tier: 'direct',
            startingBid: 300,
            content: 'Falacia ad hominem (variante tu quoque): desacreditar una tesis señalando la conducta personal de quien la propone.',
          },
          {
            id: 'd4-l2',
            title: 'Lote B · Estructura de refutación',
            teaser: 'Guion breve para construir el contraargumento en voz alta.',
            tier: 'intermediate',
            startingBid: 120,
            content: 'Separa emisor y propuesta: 1) señala que el ejemplo personal no demuestra un fallo del plan; 2) exige datos de costes o resultados.',
          },
          {
            id: 'd4-l3',
            title: 'Lote C · Pista por analogía médica',
            teaser: 'Ejemplo cotidiano que ilustra el mismo error de razonamiento.',
            tier: 'indirect',
            startingBid: 50,
            content: 'Piensa en un médico fumador que recomienda dejar de fumar: ¿su consejo deja de ser médicamente válido?',
          },
        ],
      },
    ],
  },
  {
    format: 'subasta-conocimiento-v1',
    id: 'ciencias-exactas',
    title: 'Matemáticas, Física y Química (3 rondas)',
    subject: 'Ciencias',
    level: '4.º ESO / 1.º Bachillerato',
    description:
      'Problemas cuantitativos y conceptuales donde comprar la fórmula completa sale caro, pero deducirla con datos indirectos dispara la rentabilidad.',
    defaultStartingBudget: 1200,
    defaultReward: 700,
    defaultPenalty: 250,
    defaultBidIncrement: 50,
    defaultAuctionDurationSec: 120,
    defaultSolvingDurationSec: 150,
    rounds: [
      {
        id: 'sci-r1',
        type: 'number',
        title: 'Triángulo rectángulo oculto',
        subject: 'Matemáticas',
        auctionSummary:
          'Encuentra el área de un triángulo rectángulo con las pistas que logres comprar.',
        prompt:
          'Un triángulo rectángulo tiene un cateto de 6 cm y una hipotenusa de 10 cm. ¿Cuál es su área en cm²?',
        showPromptInAuction: false,
        solution: 24,
        tolerance: 0.1,
        unit: 'cm²',
        placeholder: 'Valor en cm²',
        explanation:
          'El otro cateto vale √(10² − 6²) = √64 = 8 cm. El área es (base × altura) / 2 = (6 × 8) / 2 = 24 cm².',
        lots: [
          {
            id: 's1-l1',
            title: 'Lote A · Valor del segundo cateto',
            teaser: 'Entrega la longitud exacta del cateto que falta.',
            tier: 'direct',
            startingBid: 250,
            content: 'El segundo cateto mide exactamente 8 cm.',
          },
          {
            id: 's1-l2',
            title: 'Lote B · Terna pitagórica',
            teaser: 'Pista sobre una familia clásica de triángulos rectángulos.',
            tier: 'intermediate',
            startingBid: 100,
            content: 'Multiplica por 2 la terna pitagórica más famosa (3, 4, 5).',
          },
          {
            id: 's1-l3',
            title: 'Lote C · Perímetro total',
            teaser: 'Dato indirecto: suma de los tres lados.',
            tier: 'indirect',
            startingBid: 50,
            content: 'El perímetro completo del triángulo es 24 cm.',
          },
        ],
      },
      {
        id: 'sci-r2',
        type: 'multiselect',
        title: 'Características del enlace iónico',
        subject: 'Química',
        auctionSummary:
          'Selecciona todas las afirmaciones verdaderas sobre compuestos iónicos.',
        prompt:
          'Marca TODAS las propiedades propias de los sólidos iónicos (como el NaCl).',
        showPromptInAuction: true,
        options: [
          { id: 'q1', label: 'Elevados puntos de fusión y ebullición' },
          { id: 'q2', label: 'Conducen la electricidad en estado sólido' },
          { id: 'q3', label: 'Conducen la electricidad fundidos o en disolución acuosa' },
          { id: 'q4', label: 'Se forman entre un metal y un no metal' },
        ],
        correctOptionIds: ['q1', 'q3', 'q4'],
        explanation:
          'En estado sólido los iones están fijos en la red cristalina y no conducen; al fundirse o disolverse sí quedan libres para transportar carga.',
        lots: [
          {
            id: 's2-l1',
            title: 'Lote A · Prueba de conductividad',
            teaser: 'Resultados reales de laboratorio con sal común sólida y disuelta.',
            tier: 'direct',
            startingBid: 250,
            content: 'La sal seca no enciende la bombilla; el agua salada y la sal fundida sí la encienden.',
          },
          {
            id: 's2-l2',
            title: 'Lote B · Red cristalina',
            teaser: 'Describe cómo se colocan los cationes y aniones.',
            tier: 'intermediate',
            startingBid: 100,
            content: 'Alternan cargas positivas y negativas con fuerzas electrostáticas muy intensas entre metal y no metal.',
          },
          {
            id: 's2-l3',
            title: 'Lote C · Analogía cotidiana',
            teaser: 'Pista indirecta desde la cocina.',
            tier: 'indirect',
            startingBid: 50,
            content: 'Intenta derretir sal de mesa en una sartén doméstica: no se funde con facilidad.',
          },
        ],
      },
      {
        id: 'sci-r3',
        type: 'order',
        title: 'Pasos del método científico',
        subject: 'Física y Química',
        auctionSummary:
          'Ordena de principio a fin las fases esenciales de una investigación experimental.',
        prompt:
          'Coloca en orden cronológico correcto las cinco fases del método científico.',
        showPromptInAuction: true,
        items: [
          { id: 'o1', label: 'Observación del fenómeno y pregunta' },
          { id: 'o2', label: 'Formulación de hipótesis verificable' },
          { id: 'o3', label: 'Diseño y ejecución del experimento' },
          { id: 'o4', label: 'Análisis de datos obtenidos' },
          { id: 'o5', label: 'Conclusión y comunicación de resultados' },
        ],
        explanation:
          'Todo proceso riguroso parte de observar, plantear una hipótesis falsable, experimentar con variables controladas, analizar datos y concluir.',
        lots: [
          {
            id: 's3-l1',
            title: 'Lote A · Diagrama de inicio y cierre',
            teaser: 'Indica qué fase abre y qué fase cierra la secuencia.',
            tier: 'direct',
            startingBid: 200,
            content: 'La secuencia empieza con la observación y termina con la conclusión y comunicación.',
          },
          {
            id: 's3-l2',
            title: 'Lote B · Posición de la hipótesis',
            teaser: 'Aclara si la hipótesis va antes o después del experimento.',
            tier: 'indirect',
            startingBid: 60,
            content: 'Nunca se diseña una prueba controlada sin tener antes una predicción que poner a prueba.',
          },
        ],
      },
    ],
  },
  {
    format: 'subasta-conocimiento-v1',
    id: 'humanidades-comunicacion',
    title: 'Historia, Lengua y Filosofía (3 rondas)',
    subject: 'Humanidades',
    level: 'ESO / Bachillerato',
    description:
      'Fuentes históricas, léxico y argumentación crítica con retos de palabra clave, completar huecos y exposición evaluada por el profesor.',
    defaultStartingBudget: 900,
    defaultReward: 600,
    defaultPenalty: 180,
    defaultBidIncrement: 50,
    defaultAuctionDurationSec: 120,
    defaultSolvingDurationSec: 120,
    rounds: [
      {
        id: 'hum-r1',
        type: 'word',
        title: 'Corriente filosófica de la experiencia',
        subject: 'Filosofía',
        auctionSummary:
          'Nombra la corriente filosófica que defiende el origen sensorial del conocimiento.',
        prompt:
          '¿Cómo se denomina la corriente filosófica moderna (Locke, Berkeley, Hume) que afirma que todo conocimiento procede de la experiencia sensible?',
        showPromptInAuction: false,
        acceptedAnswers: ['empirismo', 'el empirismo'],
        placeholder: 'Una palabra...',
        explanation:
          'Frente al racionalismo continental (Descartes, Leibniz), el empirismo británico sostiene que la mente nace como una «tabula rasa».',
        lots: [
          {
            id: 'h1-l1',
            title: 'Lote A · Concepto en latín',
            teaser: 'Desvela la metáfora clásica de John Locke.',
            tier: 'direct',
            startingBid: 220,
            content: 'Locke afirmó que la mente es una «tabula rasa» escrita por la experiencia: ese principio define al empirismo.',
          },
          {
            id: 'h1-l2',
            title: 'Lote B · Raíz etimológica',
            teaser: 'Origen griego del término.',
            tier: 'intermediate',
            startingBid: 100,
            content: 'Proviene del griego «empeiria», que significa precisamente experiencia.',
          },
          {
            id: 'h1-l3',
            title: 'Lote C · Contraste con Descartes',
            teaser: 'A qué corriente se opone directamente.',
            tier: 'indirect',
            startingBid: 50,
            content: 'Es la postura contraria al racionalismo de las ideas innatas.',
          },
        ],
      },
      {
        id: 'hum-r2',
        type: 'fill',
        title: 'El Renacimiento en dos conceptos',
        subject: 'Historia',
        auctionSummary:
          'Completa los dos términos clave que resumen el cambio cultural del siglo XV–XVI.',
        prompt:
          'Rellena ambos huecos para completar la definición histórica del Renacimiento.',
        showPromptInAuction: true,
        template:
          'El Renacimiento sustituyó el {{1}} medieval por el {{2}}, colocando al ser humano en el centro de la reflexión.',
        answers: ['teocentrismo', 'antropocentrismo|humanismo'],
        explanation:
          'El paso del teocentrismo (Dios como centro) al antropocentrismo / humanismo (el ser humano como centro) sintetiza la edad moderna temprana.',
        lots: [
          {
            id: 'h2-l1',
            title: 'Lote A · Glosario de sufijos',
            teaser: 'Aclara ambos prefijos griegos.',
            tier: 'direct',
            startingBid: 220,
            content: '«Teo-» significa Dios; «ántropos-» significa ser humano.',
          },
          {
            id: 'h2-l2',
            title: 'Lote B · Segunda palabra clave',
            teaser: 'Da la clave del segundo hueco solamente.',
            tier: 'intermediate',
            startingBid: 90,
            content: 'El segundo término también admite «humanismo».',
          },
          {
            id: 'h2-l3',
            title: 'Lote C · Icono artístico',
            teaser: 'Referencia visual indirecta.',
            tier: 'indirect',
            startingBid: 50,
            content: 'Piensa en el Hombre de Vitruvio de Leonardo da Vinci como proporción central del universo.',
          },
        ],
      },
      {
        id: 'hum-r3',
        type: 'manual',
        title: 'Construcción oral en inglés',
        subject: 'Inglés',
        auctionSummary:
          'Produce una frase coherente en voz alta usando conectores y tiempo verbal correcto.',
        prompt:
          'Di en inglés (y justifica brevemente ante el profesor) una frase que exprese una condición improbable sobre el cambio climático usando Second Conditional y un conector de consecuencia.',
        showPromptInAuction: true,
        rubric:
          'Correcta si usa «If + past simple, ... would + infinitive» e incluye un conector adecuado (therefore, as a result, consequently, so).',
        placeholder: 'Escribe aquí tu borrador opcional o «Listos»...',
        reward: 750,
        penalty: 200,
        explanation:
          'Ejemplo válido: «If every city invested more in public transport, emissions would fall rapidly; therefore, air quality would improve.»',
        lots: [
          {
            id: 'h3-l1',
            title: 'Lote A · Estructura exacta',
            teaser: 'Esquema gramatical del Second Conditional.',
            tier: 'direct',
            startingBid: 250,
            content: 'If + Subject + Past Simple, Subject + would + base verb.',
          },
          {
            id: 'h3-l2',
            title: 'Lote B · Banco de conectores',
            teaser: 'Tres conectores de consecuencia válidos.',
            tier: 'intermediate',
            startingBid: 100,
            content: 'Usa «therefore», «consequently» o «as a result» (seguidos de coma).',
          },
          {
            id: 'h3-l3',
            title: 'Lote C · Vocabulario útil',
            teaser: 'Tres expresiones en inglés relacionadas con el tema.',
            tier: 'indirect',
            startingBid: 50,
            content: 'renewable energy · reduce emissions · global warming.',
          },
        ],
      },
    ],
  },
];

export function getDefaultSubastaPackById(id?: string): SubastaPack {
  if (!id) return DEFAULT_SUBASTA_PACKS[0];
  return (
    DEFAULT_SUBASTA_PACKS.find((p) => p.id === id) ?? DEFAULT_SUBASTA_PACKS[0]
  );
}
