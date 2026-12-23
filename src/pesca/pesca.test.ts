import test from 'node:test';
import assert from 'node:assert/strict';
import * as config from './config';
import {
  computeTeamFeedback,
  generatePescaReport,
  getEcosystemStatus,
  validateBoatDecision,
} from './pescaLogic';
import { SimuladorPesca } from './simulador';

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

test('validateBoatDecision rejects negative, non-integer, and over-budget boats', () => {
  const sim = new SimuladorPesca(['Flota A', 'Flota B']);
  assert.equal(validateBoatDecision(sim, sim.empresas[0], -1).ok, false);
  assert.equal(validateBoatDecision(sim, sim.empresas[0], 1.5).ok, false);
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
});

test('validateBoatDecision charges extra fleet surcharge above reference boats', () => {
  const sim = new SimuladorPesca(['Flota A', 'Flota B']);
  const res = validateBoatDecision(sim, sim.empresas[0], config.BARCOS_REF_POR_EQUIPO + 1);
  assert.equal(res.ok, true);
  if (res.ok) {
    assert.ok(res.sobrecoste > 0);
    assert.equal(res.gastoFijo, config.COSTE_FIJO_OPERATIVO);
  }
});

test('calcularPrecioPescadoParaCaptura accepts explicit mesIdx after advancing month', () => {
  const sim = new SimuladorPesca(['Flota A', 'Flota B']);
  const expected = sim.calcularPrecioPescadoParaCaptura(3000, 0);
  sim.resolverMes({ 'Flota A': 2, 'Flota B': 2 });
  assert.equal(sim.mes_idx, 1);
  assert.equal(sim.calcularPrecioPescadoParaCaptura(3000, 0), expected);
});

test('getEcosystemStatus classifies thresholds accurately', () => {
  assert.equal(getEcosystemStatus(10000, 20000, 80000), 'colapsado');
  assert.equal(getEcosystemStatus(50000, 20000, 80000), 'debil');
  assert.equal(getEcosystemStatus(80000, 20000, 80000), 'sostenible');
});

test('computeTeamFeedback and generatePescaReport return meaningful Spanish output', () => {
  const sim = new SimuladorPesca(['Flota Norte', 'Flota Sur']);
  sim.resolverMes({ 'Flota Norte': 0, 'Flota Sur': 3 });
  const feedbackZero = computeTeamFeedback(sim.empresas[0], 'none');
  assert.match(feedbackZero, /puerto/i);

  const report = generatePescaReport(
    'ABCD',
    sim,
    [
      {
        id: '1',
        nombre: 'Flota Norte',
        color: '#0284C7',
        connected: true,
        submitted: false,
        dinero: sim.empresas[0].dinero,
        max_barcos: 5,
        es_rescate: false,
        total_captura: 0,
        total_barcos: 0,
        historial_dinero: [config.PRESUPUESTO_INICIAL, sim.empresas[0].dinero],
      },
    ],
    ['Mes 1 resuelto'],
    null,
  );
  assert.match(report, /Sala: ABCD/);
  assert.match(report, /Flota Norte/);
  assert.match(report, /Mes 1 resuelto/);
});
