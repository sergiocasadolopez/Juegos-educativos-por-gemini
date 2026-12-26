import test from 'node:test';
import assert from 'node:assert/strict';
import * as config from './config';
import {
  playTurnLockedChime,
  playTurnResolvedChime,
  playWarningChime,
} from './audioChime';
import {
  Constructora,
  fmtEur,
  repartirEnterosHamilton,
  SimuladorInmobiliario,
  VERSION_ESQUEMA_GUARDADO,
} from './simulador';

function withMockedRandom(value: number, fn: () => void): void {
  const orig = Math.random;
  Math.random = () => value;
  try {
    fn();
  } finally {
    Math.random = orig;
  }
}

interface MockAudioNode {
  connect: () => void;
}

function createMockAudioEnv(opts?: {
  state?: 'running' | 'suspended';
  useWebkit?: boolean;
  throwOnCreate?: boolean;
  throwOnOsc?: boolean;
}) {
  let resumeCalls = 0;
  let startCalls = 0;
  let stopCalls = 0;

  class MockAudioContext {
    state = opts?.state ?? 'running';
    currentTime = 1.0;
    destination: MockAudioNode = { connect() {} };
    constructor() {
      if (opts?.throwOnCreate) throw new Error('AudioContext blocked');
    }
    resume() {
      resumeCalls += 1;
      this.state = 'running';
      return Promise.resolve();
    }
    createOscillator() {
      if (opts?.throwOnOsc) throw new Error('osc blocked');
      return {
        type: 'sine',
        frequency: {
          setValueAtTime() {},
        },
        connect() {},
        start() {
          startCalls += 1;
        },
        stop() {
          stopCalls += 1;
        },
      };
    }
    createGain() {
      return {
        gain: {
          setValueAtTime() {},
          exponentialRampToValueAtTime() {},
        },
        connect() {},
      };
    }
  }

  const fakeWin = opts?.useWebkit
    ? { webkitAudioContext: MockAudioContext }
    : { AudioContext: MockAudioContext };

  return {
    fakeWin,
    getStats: () => ({ resumeCalls, startCalls, stopCalls }),
  };
}

test('inmobiliario config invariants and fmtEur formatting', () => {
  assert.equal(config.COHORTES_INICIALES.length, 18);
  assert.ok(config.POOL_EVENTOS_BASE.length >= 10);
  assert.equal(config.COSTES_BASE.Baja < config.COSTES_BASE.Media, true);
  assert.equal(config.COSTES_BASE.Media < config.COSTES_BASE.Alta, true);
  assert.equal(config.RECARGOS_IMPUESTO_LUJO.Alta, 1.1);
  assert.equal(fmtEur(1234567), '1,234,567');
  assert.equal(fmtEur(1234.5, 2), '1,234.50');
});

test('repartirEnterosHamilton handles empty, zero, caps, rotation ties, and excess total', () => {
  assert.deepEqual(repartirEnterosHamilton(10, []), []);
  assert.deepEqual(repartirEnterosHamilton(0, [1, 2]), [0, 0]);
  assert.deepEqual(repartirEnterosHamilton(5, [0, 0]), [0, 0]);

  // Exact cap enforcement and redistribution across active items
  assert.deepEqual(repartirEnterosHamilton(10, [1, 1, 1], [1, 10, 10]), [1, 5, 4]);
  assert.deepEqual(repartirEnterosHamilton(10, [1, 1], [0, 0]), [0, 0]);
  // Without explicit caps, uses ceil(peso)
  assert.deepEqual(repartirEnterosHamilton(5, [1.2, 2.3]), [2, 3]);
  // Excess total clamps to sum of caps
  assert.deepEqual(repartirEnterosHamilton(50, [1, 2], [3, 4]), [3, 4]);
  // Tie-breaking rotation shifts remainder recipient
  assert.deepEqual(repartirEnterosHamilton(1, [1, 1, 1], [5, 5, 5], 0), [1, 0, 0]);
  assert.deepEqual(repartirEnterosHamilton(1, [1, 1, 1], [5, 5, 5], 1), [0, 1, 0]);
  assert.deepEqual(repartirEnterosHamilton(1, [1, 1, 1], [5, 5, 5], 2), [0, 0, 1]);
  // Fractional caps where remainder rounds down during loop with zero weight on uncapped
  assert.deepEqual(repartirEnterosHamilton(5, [1, 0], [10, 10]), [5, 0]);
});

test('Constructora toDict and fromDict preserve data and legacy accented keys', () => {
  const emp = new Constructora('ObraNova', 5_000_000, '#2980b9');
  emp.const_b = 2;
  emp.stock_m = 3;
  emp.prestamo_pendiente = 100_000;
  emp.interes_acumulado = 3_000;
  emp.turnos_negativo = 1;

  const snap = emp.toDict();
  const clone = new Constructora('Temp', 0, '#000000');
  clone.fromDict(snap);
  assert.equal(clone.nombre, 'ObraNova');
  assert.equal(clone.const_b, 2);
  assert.equal(clone.stock_m, 3);
  assert.equal(clone.prestamo_pendiente, 100_000);
  assert.equal(clone.interes_acumulado, 3_000);
  assert.equal(clone.turnos_negativo, 1);
  assert.equal(clone.quebrada, false);

  // Legacy accented field names and defaults
  clone.fromDict({
    ...snap,
    prestamo_pendiente: undefined,
    préstamo_pendiente: 250_000,
    interes_acumulado: undefined,
    interés_acumulado: 7_500,
    turnos_negativo: undefined,
    quebrada: undefined,
  });
  assert.equal(clone.prestamo_pendiente, 250_000);
  assert.equal(clone.interes_acumulado, 7_500);
  assert.equal(clone.turnos_negativo, 0);
  assert.equal(clone.quebrada, false);

  // Neither legacy nor new debt keys
  clone.fromDict({
    ...snap,
    prestamo_pendiente: undefined,
    préstamo_pendiente: undefined,
    interes_acumulado: undefined,
    interés_acumulado: undefined,
  });
  assert.equal(clone.prestamo_pendiente, 0);
  assert.equal(clone.interes_acumulado, 0);
});

test('SimuladorInmobiliario validates construction costs, loans, and interest clamping', () => {
  const sim = new SimuladorInmobiliario(['Alfa', 'Beta']);
  assert.equal(SimuladorInmobiliario.etiquetasCohortes().length, 18);
  assert.equal(SimuladorInmobiliario.etiquetasCohortes()[0], '0-4');
  assert.equal(SimuladorInmobiliario.etiquetasCohortes()[17], '85+');

  // Invalid quantities throw
  assert.throws(() => sim.calcularCosteConstruccion(-1, 0, 0));
  assert.throws(() => sim.calcularCosteConstruccion(1.5, 0, 0));

  // Block surcharge for >= 5 units
  const cost4 = sim.calcularCosteConstruccion(4, 0, 0);
  const cost5 = sim.calcularCosteConstruccion(5, 0, 0);
  assert.equal(cost4, 4 * config.COSTES_BASE.Baja);
  assert.equal(cost5, 5 * config.COSTES_BASE.Baja * (1 + config.RECARGO_CONSTRUCCION_POR_BLOQUE));

  // Loan validation and error when exceeding limit
  const emp = sim.empresas[0];
  const limit = sim.calcularLimitePrestamo(emp);
  assert.equal(limit, emp.dinero * config.FACTOR_LIMITE_CREDITO);

  // Negative cash uses base indexed loan limit
  const poorEmp = sim.empresas[1];
  poorEmp.dinero = -100_000;
  sim.ipc_actual = 150;
  assert.equal(sim.calcularLimitePrestamo(poorEmp), config.LIMITE_PRESTAMO_BASE * 1.5);
  poorEmp.dinero = config.PRESUPUESTO_INICIAL;
  sim.ipc_actual = config.IPC_INICIAL;

  assert.throws(() => sim.validarDecisionConstruccion(emp, 2000, 0, 0), /límite de crédito/i);

  // Low IPC clamps interest rate to TASA_INTERES_MIN
  sim.ipc_actual = 30;
  sim.estimarDemandaYCostes();
  const [costLoan, faltante] = sim.validarDecisionConstruccion(emp, 200, 0, 0);
  assert.ok(faltante > 0);
  const applied = sim.aplicarDecisionConstruccion(emp, 200, 0, 0);
  assert.equal(applied, costLoan);
  assert.equal(emp.prestamo_pendiente, faltante);
  assert.equal(emp.interes_acumulado, faltante * config.TASA_INTERES_MIN);

  // High IPC clamps interest rate to TASA_INTERES_MAX
  sim.ipc_actual = 300;
  sim.estimarDemandaYCostes();
  const emp2 = sim.empresas[1];
  emp2.dinero = 100_000;
  const [, falt2] = sim.validarDecisionConstruccion(emp2, 5, 0, 0);
  sim.aplicarDecisionConstruccion(emp2, 5, 0, 0);
  assert.equal(emp2.interes_acumulado, falt2 * config.TASA_INTERES_MAX);

  // Cash-only build takes no loan
  const emp3 = new Constructora('Cash', 10_000_000, '#000000');
  sim.ipc_actual = 100;
  sim.estimarDemandaYCostes();
  sim.aplicarDecisionConstruccion(emp3, 1, 1, 1);
  assert.equal(emp3.prestamo_pendiente, 0);
  assert.ok(emp3.dinero < 10_000_000);
});

test('SimuladorInmobiliario runs full lifecycle: events, luxury tax, IPC pressures, bankruptcy, ranking, and reports', () => {
  withMockedRandom(0.5, () => {
    const sim = new SimuladorInmobiliario(['Sol, "Sur"', 'Norte']);

    // Pre-turn report hits legacy/empty branch cleanly
    const earlyReport = sim.generarInformeTexto();
    assert.match(earlyReport, /Informe parcial en curso/);
    assert.match(earlyReport, /No aplicado/);

    // Advance IPC with all pressure branches active and floor clamp
    sim.avanzarIpc(200, 50, 400, 300);
    assert.ok(sim.ipc_actual > config.IPC_INICIAL);
    sim.avanzarIpc(0, 0, 0, 0);
    sim.ipc_actual = 31;
    sim.avanzarIpc(100, 100, 0, 1000);
    assert.ok(sim.ipc_actual >= config.IPC_MINIMO);

    // avanzarDemografia with zero demand and explicit/omitted ventasTotales
    const demoZero = sim.avanzarDemografia(100, 0);
    assert.equal(demoZero.ratioCobertura, 1.0);
    const demoPos = sim.avanzarDemografia(50, 100, 25);
    assert.equal(demoPos.ratioCobertura, 0.5);

    // Run turns up through luxury tax turn (TURNO_IMPUESTO_LUJO = 9)
    sim.ipc_actual = 100;
    sim.poder_adquisitivo = 1.0;
    sim.demanda_insatisfecha_acumulada = 0;

    // Force first company into negative balance warning & then bankruptcy
    sim.empresas[0].dinero = -10_000;
    sim.evento_anunciado = ['Evento Negativo', -0.1, 5.0, false];
    const log1 = sim.resolverMercado();
    assert.match(log1, /Peligro de quiebra/);
    assert.equal(sim.empresas[0].turnos_negativo, 1);
    assert.equal(sim.empresas[0].quebrada, false);

    // Turn 2: Alfa goes bankrupt, Beta builds heavily with debt so sector profit shifts
    sim.empresas[0].dinero = -20_000;
    sim.empresas[1].stock_b = 5;
    sim.empresas[1].stock_m = 5;
    sim.empresas[1].stock_a = 5;
    sim.aplicarDecisionConstruccion(sim.empresas[1], 40, 20, 10);
    const log2 = sim.resolverMercado();
    assert.match(log2, /HA QUEBRADO/);
    assert.equal(sim.empresas[0].quebrada, true);

    // Ranking puts active company ahead of bankrupt
    const ranking = sim.obtenerRanking();
    assert.equal(ranking[0].nombre, 'Norte');
    assert.equal(ranking[1].nombre, 'Sol, "Sur"');

    // Run turn 3 with one bankrupted company (estaba_quebrada branch) and empty pool fallback
    sim.pool_eventos = [];
    sim.prepararSiguienteEvento();
    assert.equal(sim.evento_anunciado[0], config.EVENTO_ESTABILIDAD[0]);
    sim.empresas[1].dinero = 10_000_000;
    sim.empresas[1].stock_b = 100; // heavy maintenance loss makes this the worst sector turn
    sim.resolverMercado();

    // Luxury tax turn
    sim.turno_actual = config.TURNO_IMPUESTO_LUJO;
    sim.prepararSiguienteEvento();
    assert.equal(sim.evento_anunciado[3], true);
    const taxLog = sim.resolverMercado();
    assert.match(taxLog, /Impuesto de lujo aprobado/);
    assert.equal(sim.impuesto_ricos, true);
    const [, ] = sim.estimarDemandaYCostes();
    assert.ok(sim.costes_actuales.Alta > config.COSTES_BASE.Alta);

    // Exhaust turn counter to test full report + CSV quoting
    sim.turno_actual = config.MAX_TURNOS;
    const fullReport = sim.generarInformeTexto();
    assert.match(fullReport, /Finalización completa/);
    assert.match(fullReport, /Impuesto de lujo:\s+SÍ/);
    assert.match(fullReport, /CSV_MERCADO_TURNOS/);
    assert.match(fullReport, /CSV_EMPRESAS_TURNOS/);
    assert.match(fullReport, /"Sol, ""Sur"""/);
    assert.match(fullReport, /QUEBRADA \(sin actividad\)/);

    // All companies bankrupt report branch
    sim.empresas[1].quebrada = true;
    const bankruptReport = sim.generarInformeTexto();
    assert.match(bankruptReport, /todas las empresas quebraron/);

    // Filenames
    assert.match(sim.nombreArchivoGuardado(), /^partida_guardada_\d{8}_\d{6}\.json$/);
    assert.match(SimuladorInmobiliario.exportNombreInforme(), /^Informe_Inmobiliario_\d{8}\.txt$/);
  });
});

test('SimuladorInmobiliario toJSON / fromJSON roundtrip, legacy fallback, and error validation', () => {
  const sim = new SimuladorInmobiliario(['Uno', 'Dos']);
  sim.aplicarDecisionConstruccion(sim.empresas[0], 5, 3, 1);
  sim.resolverMercado();

  const saved = sim.toJSON();
  assert.equal(saved.version_esquema, VERSION_ESQUEMA_GUARDADO);
  const { simulador: restored, fechaGuardado } = SimuladorInmobiliario.fromJSON(saved);
  assert.equal(restored.turno_actual, 1);
  assert.equal(restored.empresas.length, 2);
  assert.equal(restored.empresas[0].dinero, sim.empresas[0].dinero);
  assert.ok(fechaGuardado.length > 0);

  // Legacy save without optional fields or evento_anunciado
  const legacyRaw = {
    ...saved,
    fecha_guardado: undefined,
    presupuesto_inicial: undefined,
    ano_actual: undefined,
    historial_log: undefined,
    historial_turnos: undefined,
    cohortes: undefined,
    costes_base: undefined,
    costes_actuales: undefined,
    evento_anunciado: null,
  };
  const { simulador: legacyRestored, fechaGuardado: legacyDate } =
    SimuladorInmobiliario.fromJSON(legacyRaw);
  assert.equal(legacyDate, 'Desconocida');
  assert.equal(legacyRestored.historial_turnos.length, 0);
  assert.ok(legacyRestored.evento_anunciado.length === 4);

  // Legacy report branch when empresa has historial_inversion without historial_turnos
  const legacyReport = legacyRestored.generarInformeTexto();
  assert.match(legacyReport, /partida antigua sin detalle completo/);

  // Single-company gap branch skipped & empty pool / invalid JSON errors
  assert.throws(() => SimuladorInmobiliario.fromJSON(null), /formato JSON válido/);
  assert.throws(() => SimuladorInmobiliario.fromJSON([]), /formato JSON válido/);
  assert.throws(() => SimuladorInmobiliario.fromJSON({ turno_actual: 0 }), /incompleto/);
  assert.throws(
    () => SimuladorInmobiliario.fromJSON({ ...saved, empresas: [] }),
    /no contiene empresas/,
  );

  // Single company simulator with zero sales covers zero-division branches in report
  const single = new SimuladorInmobiliario(['Solo']);
  single.resolverMercado();
  const singleReport = single.generarInformeTexto();
  assert.doesNotMatch(singleReport, /Brecha capital líder–último/);
});

test('inmobiliario audioChime safely handles Node environment and mocked Web Audio API', () => {
  // Without window (Node)
  playWarningChime(10);
  playWarningChime(3);
  playWarningChime(5);
  playTurnLockedChime();
  playTurnResolvedChime();

  const origWindow = (globalThis as { window?: unknown }).window;
  try {
    // No AudioContext constructor
    (globalThis as { window?: unknown }).window = {};
    playWarningChime(10);

    // Suspended AudioContext triggers resume() and oscillator playback
    const env = createMockAudioEnv({ state: 'suspended', useWebkit: true });
    (globalThis as { window?: unknown }).window = env.fakeWin;
    playWarningChime(10);
    playWarningChime(2);
    playWarningChime(7);
    playTurnLockedChime();
    playTurnResolvedChime();
    const stats = env.getStats();
    assert.ok(stats.resumeCalls >= 1);
    assert.equal(stats.startCalls, 8);
    assert.equal(stats.stopCalls, 8);
  } finally {
    (globalThis as { window?: unknown }).window = origWindow;
  }
});
