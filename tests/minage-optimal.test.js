import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../src/minage-optimal.js';
import { TABLEAU_PTO, REGLAGES_PTO, formuleSM1 } from '../src/references.js';

function pourChaqueEtat(Lmax, f) {
  for (let a = 0; a <= Lmax; a++) for (let h = 0; h <= Lmax; h++) for (let k = 0; k < 3; k++) {
    if (M.etatValide(a, h, k, Lmax)) f(a, h, k);
  }
}

test('entrées hors domaine refusées', () => {
  const ok = { alpha: 0.3, gamma: 0.5, Lmax: 10, H: 1e4, tol: 1e-5 };
  for (const faux of [{ alpha: 0 }, { alpha: 0.5 }, { gamma: -0.1 }, { gamma: 1.1 }, { Lmax: 1 }, { Lmax: 2.5 }, { H: 1 }, { tol: 0 }]) {
    assert.throws(() => M.minageOptimal({ ...ok, ...faux }), RangeError, JSON.stringify(faux));
  }
});

test('probabilités de somme 1 et états suivants dans le modèle', () => {
  const Lmax = 8;
  pourChaqueEtat(Lmax, (a, h, f) => {
    const actions = M.actionsPossibles(a, h, f, Lmax);
    assert.ok(actions.length > 0, `aucune action en (${a},${h},${f})`);
    for (const act of actions) {
      let s = 0;
      for (const t of M.transitions(a, h, f, act, 0.35, 0.4)) {
        s += t.proba;
        assert.ok(M.etatValide(t.a, t.h, t.f, Lmax), `(${a},${h},${f}) ${M.ACTIONS[act]}`);
        assert.ok(t.R >= 0 && t.R <= t.D);
      }
      assert.ok(Math.abs(s - 1) < 1e-15);
    }
  });
});

test('la politique calculée ne contient que des actions admissibles', () => {
  const Lmax = 20;
  const r = M.minageOptimal({ alpha: 0.4, gamma: 0.5, Lmax });
  pourChaqueEtat(Lmax, (a, h, f) => {
    assert.ok(M.actionsPossibles(a, h, f, Lmax).includes(r.politique[M.indice(a, h, f, Lmax)]));
  });
});

test('minage honnête : revenu alpha', () => {
  for (const alpha of [0.1, 0.25, 0.4, 0.49]) for (const gamma of [0, 0.5, 1]) {
    const rho = M.revenuRelatif({ alpha, gamma, Lmax: 15 }, M.politiqueHonnete(15));
    assert.ok(Math.abs(rho - alpha) < 1e-14);
  }
});

test("SM1 : formule d'Eyal et Sirer", () => {
  for (const alpha of [0.1, 0.2, 0.3]) for (const gamma of [0, 0.5, 1]) {
    const rho = M.revenuRelatif({ alpha, gamma, Lmax: 95 }, M.politiqueSM1(95));
    assert.ok(Math.abs(rho - formuleSM1(alpha, gamma)) < 1e-10, `alpha=${alpha} gamma=${gamma}`);
  }
});

test('non-régression : tableau 1 de [3]', () => {
  for (const { alpha, rho } of TABLEAU_PTO) {
    const r = M.minageOptimal({ alpha, ...REGLAGES_PTO });
    assert.equal(r.statut, 'complet');
    assert.equal(Number(r.revenu.toFixed(5)), rho, `alpha=${alpha}`);
  }
});

test("gamma = 1 : on retrouve alpha / (1 - alpha)", () => {
  const r = M.minageOptimal({ alpha: 0.3, gamma: 1, Lmax: 60 });
  assert.ok(Math.abs(r.revenu - 0.3 / 0.7) < 1e-6);
});

test('jamais moins bien que honnête et SM1', () => {
  for (const alpha of [0.15, 0.3, 0.45]) for (const gamma of [0, 0.5, 1]) {
    const r = M.minageOptimal({ alpha, gamma, Lmax: 30 });
    assert.ok(r.revenu >= alpha - 1e-9);
    assert.ok(r.revenu >= r.sm1 - 1e-6);
  }
});

test('simulation de la politique (graine fixe)', () => {
  const alpha = 0.4, gamma = 0.5, Lmax = 30;
  const r = M.minageOptimal({ alpha, gamma, Lmax });
  let graine = 12345;
  const alea = () => { // mulberry32
    graine = (graine + 0x6d2b79f5) | 0;
    let t = Math.imul(graine ^ (graine >>> 15), 1 | graine);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  let s = { a: 0, h: 0, f: 0 }, R = 0, D = 0;
  for (let i = 0; i < 4e6; i++) {
    const ts = M.transitions(s.a, s.h, s.f, r.politique[M.indice(s.a, s.h, s.f, Lmax)], alpha, gamma);
    let u = alea(), k = 0;
    while (k < ts.length - 1 && u >= ts[k].proba) { u -= ts[k].proba; k++; }
    s = ts[k]; R += s.R; D += s.D;
  }
  assert.ok(Math.abs(R / D - r.revenu) < 3e-3, `simulé ${R / D}, calculé ${r.revenu}`);
});

test('contrôle de Lmax : même revenu, et écart plus petit quand Lmax augmente', () => {
  const p = { alpha: 0.4, gamma: 0 };
  const petit = M.minageAvecControle({ ...p, Lmax: 20 });
  const grand = M.minageAvecControle({ ...p, Lmax: 80 });
  assert.equal(grand.revenu, M.minageOptimal({ ...p, Lmax: 80 }).revenu);
  assert.ok(grand.ecartLmax < petit.ecartLmax);
});

test('calcul interrompu signalé comme incomplet', () => {
  assert.equal(M.minageOptimal({ alpha: 0.4, gamma: 0.5, Lmax: 20, maxIter: 1 }).statut, 'incomplet');
});
