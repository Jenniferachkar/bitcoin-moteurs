import test from 'node:test';
import assert from 'node:assert/strict';
import { cagnotteCritique, crushPossible, induction, borneTroncature } from '../src/double-depense.js';
import { TABLEAU_DD } from '../src/references.js';

test('entrées hors domaine refusées', () => {
  for (const q of [0, 0.5, -0.1, 0.7, NaN]) assert.throws(() => cagnotteCritique({ q, z: 1 }), RangeError);
  for (const z of [0, -1, 1.5, NaN]) assert.throws(() => cagnotteCritique({ q: 0.2, z }), RangeError);
  for (const delta of [0, -1e-6, NaN]) assert.throws(() => cagnotteCritique({ q: 0.2, z: 1, delta }), RangeError);
  assert.throws(() => cagnotteCritique({ q: 0.2, z: 1, B: 0 }), RangeError);
});

test('Crush : il faut a > h >= z', () => {
  assert.equal(crushPossible(2, 1, 1), true);
  assert.equal(crushPossible(1, 1, 1), false);
  assert.equal(crushPossible(5, 1, 2), false);
});

test("conditions à l'horizon, cas n = 3 et z = 1 fait à la main", () => {
  // Avec theta = 0, on ne gagne que si on atteint (2, 1) : 3 chemins de proba q²p.
  // Les autres fins sont (3,0), (1,2) et (0,3), où on abandonne a blocs.
  const q = 0.3, p = 0.7;
  const r = induction(q, 1, 3, 0);
  assert.ok(Math.abs(r.P - 3 * q * q * p) < 1e-15);
  assert.ok(Math.abs(r.L - (3 * q ** 3 + 3 * q * p * p)) < 1e-15);
});

test('F = P - theta L', () => {
  const r = induction(0.3, 3, 64, 0.15);
  assert.ok(Math.abs(r.F - (r.P - 0.15 * r.L)) < 1e-14);
});

test('F_n est négatif quand le coût est trop grand (premier Toss imposé)', () => {
  assert.ok(induction(0.3, 3, 64, 0.5).F < 0);
});

test('non-régression : tableau 1 de [1]', () => {
  for (const { q, z, v } of TABLEAU_DD) {
    const r = cagnotteCritique({ q, z, delta: 1e-10 });
    assert.equal(r.statut, 'complet');
    assert.equal(Number(r.v.toPrecision(7)), v, `q=${q} z=${z}`);
  }
});

test("v_n décroît avec l'horizon et beta respecte delta", () => {
  const r = cagnotteCritique({ q: 0.4, z: 6, delta: 1e-8 });
  for (let i = 1; i < r.historique.length; i++) {
    assert.ok(r.historique[i].v <= r.historique[i - 1].v * (1 + 1e-13));
    assert.equal(r.historique[i].n, 2 * r.historique[i - 1].n);
  }
  assert.equal(r.historique[0].n, 4 * 6 + 20);
  assert.ok(r.beta <= 1e-8);
  assert.equal(r.beta, borneTroncature(0.4, r.horizon, r.theta));
});

test('calcul interrompu signalé comme incomplet', () => {
  const r = cagnotteCritique({ q: 0.45, z: 6, delta: 1e-10, horizonMax: 500 });
  assert.equal(r.statut, 'incomplet');
  assert.ok(r.raison.includes('horizon'));
  assert.ok(r.beta > 1e-10);
  assert.equal(cagnotteCritique({ q: 0.45, z: 6, tempsMaxMs: -1 }).statut, 'incomplet');
});

test('conversion en BTC', () => {
  const r = cagnotteCritique({ q: 0.2, z: 1, B: 3.125 });
  assert.equal(r.vBTC, 3.125 * r.v);
});
