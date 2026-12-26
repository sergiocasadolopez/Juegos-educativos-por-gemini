import test from 'node:test';
import assert from 'node:assert/strict';
import * as config from './config';
import {
  buildDiscussionPrompts,
  computeSustainabilityMetrics,
  computeTeamFeedback,
  fmtEurPesca,
  fmtIntPesca,
  fmtSignedEurPesca,
  formatClock,
  formatearK,
  generatePescaCsv,
  generatePescaReport,
  getEcosystemStatus,
  getEcosystemStatusLabel,
  parseAndValidatePescaSave,
  serializePescaSave,
  validateBoatDecision,
} from './pescaLogic';
import type { PescaMonthHistoryRecord, PescaTeamPublicDTO } from './protocol';
import { Alumno, SimuladorPesca } from './simulador';

function sampleMonthHistory(): PescaMonthHistoryRecord[] {
  return [
    {
      mes_idx: 0,
      mes_nombre: 'Septiembre',
      barcos_totales: 8,
      captura_total: 4000,
      precio_barco: 2500,
      precio_pescado_estimado: 7.5,
      precio_pescado_real: 7.1,
      poblacion_antes: 100000,
      poblacion_despues: 99500,
      crecimiento_natural: 3500,
      balance_biologico: -500,
      factor_allee: 1,
      alerta_ecologica: 'none',
      sostenible_mes: false,
      equipos: [
        {
          teamId: 't1',
          nombre: 'Flota Verde',
          color: '#059669',
          barcos: 2,
          captura: 1000,
          ingresos: 7100,
          gastos: 5400,
          sobrecoste: 0,
          intereses: 0,
          beneficio: 1700,
          dinero_tras: 21700,
          uso_rescate: false,
          share_captura_pct: 25,
          presion_flota_ratio: 0.67,
        },
        {
          teamId: 't2',
          nombre: 'Flota, "Intensiva"',
          color: '#DC2626',
          barcos: 6,
          captura: 3000,
          ingresos: 21300,
          gastos: 16525,
          sobrecoste: 1125,
          intereses: 0,
          beneficio: 4775,
          dinero_tras: 24775,
          uso_rescate: false,
          share_captura_pct: 75,
          presion_flota_ratio: 2.0,
        },
      ],
    },
  ];
}

test('formatters cover positive, negative, decimal, k-scale, and clock values', () => {
  assert.equal(fmtEurPesca(1234.5), '1,234.50');
  assert.equal(fmtSignedEurPesca(100), '+100.00 €');
  assert.equal(fmtSignedEurPesca(-50), '-50.00 €');
  assert.equal(fmtIntPesca(12345.9), '12,345');

  assert.equal(formatearK(500), '500');
  assert.equal(formatearK(2000), '2k');
  assert.equal(formatearK(2550), '2.5k');
  assert.equal(formatearK(-1500), '-1.5k');

  assert.equal(formatClock(-5), '00:00');
  assert.equal(formatClock(0), '00:00');
  assert.equal(formatClock(125.9), '02:05');
});

test('validateBoatDecision accepts 0 boats with mooring cost only', () => {
  const sim = new SimuladorPesca(['Flota A', 'Flota B']);
  const res = validateBoatDecision(sim, sim.empresas[0], 0);
  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal(res.alquiler, 0);
    assert.equal(res.sobrecoste, 0);
    assert.equal(res.gastoFijo, config.COSTE_FIJO_AMARRE);
    assert.equal(res.esRescate, false);
  }
});

test('validateBoatDecision rejects negative, non-integer, non-finite, and over-budget boats', () => {
  const sim = new SimuladorPesca(['Flota A', 'Flota B']);
  assert.equal(validateBoatDecision(sim, sim.empresas[0], -1).ok, false);
  assert.equal(validateBoatDecision(sim, sim.empresas[0], 1.5).ok, false);
  assert.equal(validateBoatDecision(sim, sim.empresas[0], Number.POSITIVE_INFINITY).ok, false);
  assert.equal(validateBoatDecision(sim, sim.empresas[0], 99).ok, false);
});

test('validateBoatDecision activates rescue mode when credit is exhausted', () => {
  const sim = new SimuladorPesca(['Flota A']);
  const emp = sim.empresas[0];
  emp.dinero = -config.LIMITE_CREDITO;

  const rescueOne = validateBoatDecision(sim, emp, 1);
  assert.equal(rescueOne.ok, true);
  if (rescueOne.ok) {
    assert.equal(rescueOne.esRescate, true);
    assert.equal(rescueOne.alquiler, 0);
    assert.equal(rescueOne.gastoFijo, config.COSTE_FIJO_AMARRE);
  }

  const rescueTwo = validateBoatDecision(sim, emp, 2);
  assert.equal(rescueTwo.ok, false);
  if (!rescueTwo.ok) {
    assert.match(rescueTwo.error, /agotado tu crédito/i);
  }
});

test('validateBoatDecision charges extra fleet surcharge and credit interest', () => {
  const sim = new SimuladorPesca(['Flota A', 'Flota B']);
  const emp = sim.empresas[0];
  const res = validateBoatDecision(sim, emp, config.BARCOS_REF_POR_EQUIPO + 1);
  assert.equal(res.ok, true);
  if (res.ok) {
    assert.ok(res.sobrecoste > 0);
    assert.equal(res.gastoFijo, config.COSTE_FIJO_OPERATIVO);
  }

  // Trigger credit interest when spending exceeds cash on hand
  emp.dinero = 1000;
  const financed = validateBoatDecision(sim, emp, 2);
  assert.equal(financed.ok, true);
  if (financed.ok) {
    assert.ok(financed.intereses > 0);
  }
});

test('SimuladorPesca constructor validates inputs, profiles, and resolverMes edge cases', () => {
  assert.throws(() => new SimuladorPesca([]), /al menos una empresa/);
  assert.throws(() => new SimuladorPesca(['A', ' a ']), /duplicado/);
  assert.throws(() => new SimuladorPesca(['A'], 'Imposible'), /no reconocido/);

  const sim = new SimuladorPesca(['Flota A', 'Flota B'], 'Difícil (Mar Frágil)');
  // Zero boats month
  const zeroLog = sim.resolverMes({ 'Flota A': 0, 'Flota B': 0 });
  assert.match(zeroLog, /Total Barcos: 0/);
  assert.equal(sim.mes_idx, 1);

  // Rescue mode + debt interest + surcharge during resolverMes
  sim.empresas[0].dinero = -config.LIMITE_CREDITO;
  sim.empresas[1].dinero = 20000;
  const rescueLog = sim.resolverMes({ 'Flota A': 1, 'Flota B': 4 });
  assert.match(rescueLog, /barco rescate -50% ing\./);
  assert.match(rescueLog, /sobrecoste flota:/);
  assert.match(rescueLog, /int\.:/);

  // Mid-season visible history slices off current unresolved point
  const midHist = sim.obtenerHistorialVisible();
  assert.equal(midHist.meses.length, sim.historial_meses_nombres.length - 1);

  // Allee warning zone (0 <= factorAllee < 1)
  sim.poblacion_peces = sim.umbral_peligro * 0.8;
  const warnLog = sim.resolverMes({ 'Flota A': 0, 'Flota B': 0 });
  assert.match(warnLog, /AVISO ECOLÓGICO/);

  // Allee critical collapse zone (factorAllee < 0)
  sim.poblacion_peces = sim.umbral_colapso_allee * 0.2;
  const critLog = sim.resolverMes({ 'Flota A': 0, 'Flota B': 0 });
  assert.match(critLog, /ALERTA ECOLÓGICA/);

  // Advance to end of season so obtenerHistorialVisible returns full copy
  while (sim.mes_idx < sim.meses.length) {
    sim.resolverMes({ 'Flota A': 0, 'Flota B': 0 });
  }
  const fullHist = sim.obtenerHistorialVisible();
  assert.equal(fullHist.meses.length, sim.historial_meses_nombres.length);

  // Ranking sorts descending by dinero
  sim.empresas[0].dinero = 100;
  sim.empresas[1].dinero = 99999;
  assert.equal(sim.obtenerRanking()[0].nombre, 'Flota B');
});

test('calcularPrecioPescadoParaCaptura accepts explicit mesIdx after advancing month', () => {
  const sim = new SimuladorPesca(['Flota A', 'Flota B']);
  const expected = sim.calcularPrecioPescadoParaCaptura(3000, 0);
  sim.resolverMes({ 'Flota A': 2, 'Flota B': 2 });
  assert.equal(sim.mes_idx, 1);
  assert.equal(sim.calcularPrecioPescadoParaCaptura(3000, 0), expected);
});

test('getEcosystemStatus and labels classify all thresholds accurately', () => {
  assert.equal(getEcosystemStatus(10000, 20000, 80000), 'colapsado');
  assert.equal(getEcosystemStatus(50000, 20000, 80000), 'debil');
  assert.equal(getEcosystemStatus(80000, 20000, 80000), 'sostenible');

  assert.match(getEcosystemStatusLabel('colapsado'), /COLAPSADO/);
  assert.equal(getEcosystemStatusLabel('sostenible'), 'SOSTENIBLE');
  assert.match(getEcosystemStatusLabel('debil'), /DÉBIL/);
});

test('computeSustainabilityMetrics covers zero months, alerts, rescue, and all strategy profiles', () => {
  const empty = computeSustainabilityMetrics('Nueva', config.PRESUPUESTO_INICIAL, []);
  assert.equal(empty.indice_sostenibilidad, 100);
  assert.equal(empty.perfil_estrategia, 'Conservadora');
  assert.equal(empty.cuota_captura_pct, 0);

  const hist = sampleMonthHistory();
  const green = computeSustainabilityMetrics('Flota Verde', 21700, hist);
  const heavy = computeSustainabilityMetrics('Flota, "Intensiva"', 24775, hist);
  assert.equal(green.beneficio_total, 1700);
  assert.equal(green.meses_sobrepesca, 0);
  assert.equal(green.indice_sostenibilidad, 100);
  assert.equal(green.perfil_estrategia, 'Conservadora');
  assert.equal(heavy.meses_sobrepesca, 1);
  assert.ok(heavy.indice_sostenibilidad < green.indice_sostenibilidad);
  assert.equal(heavy.cuota_captura_pct, 75);

  // Build stressed multi-month history hitting rescue, aviso, critica, Equilibrada & Extractiva
  const stressHist: PescaMonthHistoryRecord[] = [
    {
      ...hist[0],
      mes_idx: 0,
      alerta_ecologica: 'aviso',
      sostenible_mes: false,
      captura_total: 0,
      equipos: [
        {
          ...hist[0].equipos[0],
          nombre: 'Moderada',
          barcos: 5,
          uso_rescate: false,
          captura: 0,
        },
        {
          ...hist[0].equipos[0],
          nombre: 'Agresiva',
          barcos: 8,
          uso_rescate: true,
          captura: 0,
        },
      ],
    },
    {
      ...hist[0],
      mes_idx: 1,
      alerta_ecologica: 'critica',
      sostenible_mes: false,
      equipos: [
        {
          ...hist[0].equipos[0],
          nombre: 'Agresiva',
          barcos: 8,
          uso_rescate: true,
        },
      ],
    },
  ];
  const absent = computeSustainabilityMetrics('Ausente', config.PRESUPUESTO_INICIAL, stressHist);
  assert.equal(absent.indice_sostenibilidad, 100);
  const mod = computeSustainabilityMetrics('Moderada', 20000, stressHist);
  assert.equal(mod.perfil_estrategia, 'Equilibrada');
  const agg = computeSustainabilityMetrics('Agresiva', 10000, stressHist);
  assert.equal(agg.perfil_estrategia, 'Extractiva');
  assert.equal(agg.meses_en_rescate, 2);
});

test('computeTeamFeedback covers every branch', () => {
  const emp = new Alumno('Test', 20000);

  emp.uso_rescate_mes = true;
  assert.match(computeTeamFeedback(emp, 'none'), /rescate/i);

  emp.uso_rescate_mes = false;
  emp.barcos_alquilados = 0;
  assert.match(computeTeamFeedback(emp, 'none'), /puerto/i);

  emp.barcos_alquilados = 2;
  emp.beneficio_mes = -100;
  assert.match(computeTeamFeedback(emp, 'critica'), /colapso crítico/i);

  emp.intereses_mes = 50;
  assert.match(computeTeamFeedback(emp, 'none'), /crédito/i);

  emp.intereses_mes = 0;
  assert.match(computeTeamFeedback(emp, 'none'), /Pérdidas/i);

  emp.beneficio_mes = 1000;
  emp.sobrecoste_flota_mes = 300;
  assert.match(computeTeamFeedback(emp, 'none'), /recargo de flota/i);

  emp.sobrecoste_flota_mes = 0;
  emp.beneficio_mes = 6000;
  assert.match(computeTeamFeedback(emp, 'none'), /Excelente mes/i);

  emp.beneficio_mes = 1000;
  assert.match(computeTeamFeedback(emp, 'none'), /Buen mes/i);
});

test('generatePescaCsv, buildDiscussionPrompts, and generatePescaReport cover all branches', () => {
  const rescueHist = sampleMonthHistory();
  rescueHist[0].equipos[0].uso_rescate = true;
  const csv = generatePescaCsv('ABCD', 'Equilibrado (Estándar)', rescueHist);
  assert.ok(csv.startsWith('\uFEFF'));
  assert.match(csv, /"Flota, ""Intensiva"""/);
  assert.match(csv, /,SI,/);
  assert.match(csv, /,NO,/);

  const sim = new SimuladorPesca(['Flota Norte', 'Flota Sur']);
  sim.resolverMes({ 'Flota Norte': 0, 'Flota Sur': 3 });

  const t1: PescaTeamPublicDTO = {
    id: '1',
    nombre: 'Flota Norte',
    color: '#0284C7',
    connected: true,
    submitted: false,
    restored_unclaimed: false,
    dinero: 25000,
    max_barcos: 5,
    es_rescate: false,
    total_captura: 0,
    total_barcos: 0,
    historial_dinero: [config.PRESUPUESTO_INICIAL, 25000],
    sostenibilidad: {
      ...computeSustainabilityMetrics('Flota Norte', 25000, rescueHist),
      indice_sostenibilidad: 40,
    },
  };
  const t2: PescaTeamPublicDTO = {
    ...t1,
    id: '2',
    nombre: 'Flota Sur',
    dinero: 21000,
    sostenibilidad: {
      ...computeSustainabilityMetrics('Flota Sur', 21000, rescueHist),
      indice_sostenibilidad: 95,
    },
  };

  // Collapsed + different leader vs most sustainable
  const pCol = buildDiscussionPrompts('colapsado', [t1, t2], rescueHist);
  assert.match(pCol[0], /colaps/i);
  assert.match(pCol[1], /más sostenible fue/i);

  // Sustainable + same leader & most sustainable
  const pSos = buildDiscussionPrompts('sostenible', [t2], rescueHist);
  assert.match(pSos[0], /sostenible/i);
  assert.match(pSos[1], /lideró la clasificación/i);

  // Weak + empty ranking
  const pDeb = buildDiscussionPrompts('debil', [], rescueHist);
  assert.match(pDeb[0], /zona de riesgo/i);
  assert.equal(pDeb.length, 2);

  // Report with and without lastMonth/logs
  const reportFull = generatePescaReport('ABCD', sim, [t1, t2], ['Mes 1 resuelto'], {
    mes_idx: 0,
    mes_nombre: 'Septiembre',
    barcos_totales: 3,
    captura_total: 1000,
    precio_barco: 2500,
    precio_pescado_estimado: 7.5,
    precio_pescado_real: 7.5,
    poblacion_antes: 100000,
    crecimiento_natural: 1000,
    balance_biologico: 0,
    factor_allee: 1,
    alerta_ecologica: 'none',
    log_text: 'ok',
  });
  assert.match(reportFull, /Último mes registrado: Septiembre/);
  assert.match(reportFull, /REGISTRO DE MESES/);

  const reportMinimal = generatePescaReport('ABCD', sim, [t1], [], null);
  assert.doesNotMatch(reportMinimal, /Último mes registrado/);
  assert.doesNotMatch(reportMinimal, /REGISTRO DE MESES/);
});

test('serializePescaSave and parseAndValidatePescaSave cover roundtrip, fallbacks, and every error path', () => {
  const sim = new SimuladorPesca(['Flota Norte', 'Flota Sur']);
  sim.resolverMes({ 'Flota Norte': 2, 'Flota Sur': 3 });
  const hist = sampleMonthHistory();

  const saved = serializePescaSave({
    sim,
    durationSec: 120,
    autoAdvance: true,
    autoResolveAllSubmitted: true,
    pauseAfterMonth: true,
    teamsMeta: [
      {
        nombre: 'Flota Norte',
        color: '#0284C7',
        totalCaptura: 1000,
        totalBarcos: 2,
        historialDinero: [config.PRESUPUESTO_INICIAL, sim.empresas[0].dinero],
      },
    ], // Intentionally omit Flota Sur to hit fallback metadata
    monthHistory: hist,
    historyLogs: ['Log 1'],
    lastMonthSummary: {
      mes_idx: 0,
      mes_nombre: 'Septiembre',
      barcos_totales: 5,
      captura_total: 2500,
      precio_barco: 2500,
      precio_pescado_estimado: 7.5,
      precio_pescado_real: 7.5,
      poblacion_antes: 100000,
      crecimiento_natural: 2500,
      balance_biologico: 0,
      factor_allee: 1,
      alerta_ecologica: 'none',
      log_text: 'log',
    },
  });

  const restored = parseAndValidatePescaSave(JSON.stringify(saved));
  assert.equal(restored.ok, true);
  if (restored.ok) {
    assert.equal(restored.simulador.mes_idx, 1);
    assert.equal(restored.simulador.empresas.length, 2);
    assert.equal(restored.save.durationSec, 120);
    assert.ok(restored.save.lastMonthSummary);
  }

  // Fallback optional properties on valid minimal save
  const minimalSave = {
    version: 1,
    app: 'pesca',
    perfil: 'Equilibrado (Estándar)',
    mes_idx: 1,
    poblacion_peces: 50000,
    durationSec: 5, // out of range -> defaults to PESCA_DEFAULT_TIMER_SEC
    teams: [
      {
        nombre: 'Equipo Uno',
        dinero: 15000,
        color: 'invalid',
      },
    ],
    historial_poblacion: [100000],
    historial_meses_nombres: [123],
  };
  const minRes = parseAndValidatePescaSave(JSON.stringify(minimalSave));
  assert.equal(minRes.ok, true);
  if (minRes.ok) {
    assert.equal(minRes.save.durationSec, 180);
    assert.equal(minRes.save.teams[0].barcos_alquilados, 0);
    assert.equal(minRes.save.lastMonthSummary, null);
    assert.deepEqual(minRes.save.historial_meses_nombres, ['']);
  }

  // Error validation paths
  assert.equal(parseAndValidatePescaSave('').ok, false);
  assert.equal(parseAndValidatePescaSave('x'.repeat(1024 * 512 + 1)).ok, false);
  assert.equal(parseAndValidatePescaSave('{invalid').ok, false);
  assert.equal(parseAndValidatePescaSave('null').ok, false);
  assert.equal(parseAndValidatePescaSave(JSON.stringify({ app: 'other', version: 1 })).ok, false);
  assert.equal(parseAndValidatePescaSave(JSON.stringify({ ...minimalSave, perfil: 'Fake' })).ok, false);
  assert.equal(parseAndValidatePescaSave(JSON.stringify({ ...minimalSave, teams: [] })).ok, false);
  assert.equal(parseAndValidatePescaSave(JSON.stringify({ ...minimalSave, mes_idx: 99 })).ok, false);
  assert.equal(parseAndValidatePescaSave(JSON.stringify({ ...minimalSave, poblacion_peces: -5 })).ok, false);
  assert.equal(parseAndValidatePescaSave(JSON.stringify({ ...minimalSave, teams: [null] })).ok, false);
  assert.equal(
    parseAndValidatePescaSave(
      JSON.stringify({ ...minimalSave, teams: [{ nombre: 'A', dinero: 100 }] }),
    ).ok,
    false,
  );
  assert.equal(
    parseAndValidatePescaSave(
      JSON.stringify({
        ...minimalSave,
        teams: [
          { nombre: 'Alpha', dinero: 100 },
          { nombre: 'alpha', dinero: 100 },
        ],
      }),
    ).ok,
    false,
  );
  assert.equal(
    parseAndValidatePescaSave(
      JSON.stringify({ ...minimalSave, teams: [{ nombre: 'Alpha', dinero: 'bad' }] }),
    ).ok,
    false,
  );
});
