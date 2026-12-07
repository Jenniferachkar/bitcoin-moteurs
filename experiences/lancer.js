// Lance toutes les expériences du rapport et écrit les CSV dans resultats/.
//   node experiences/lancer.js
import { execSync } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import os from 'node:os';
import { cagnotteCritique } from '../src/double-depense.js';
import { minageOptimal, etatsAtteints, indice, etatValide, revenuRelatif, ACTIONS } from '../src/minage-optimal.js';
import { politiqueCSV } from '../src/export.js';
import { TABLEAU_DD, TABLEAU_PTO, REGLAGES_PTO, formuleSM1 } from '../src/references.js';
import { VERSION } from '../src/version.js';

const dossier = new URL('../resultats/', import.meta.url);
mkdirSync(dossier, { recursive: true });

const sh = (c) => { try { return execSync(c, { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { return ''; } };
const modifie = sh('git status --porcelain -- src experiences/lancer.js') !== '';
const commit = (sh('git rev-parse --short HEAD') || 'inconnu') + (modifie ? '-modifie' : '');

function ecrire(nom, lignes) {
  const complet = lignes.map((l) => ({ ...l, version: VERSION, commit }));
  const cles = Object.keys(complet[0]);
  writeFileSync(new URL(nom, dossier), [cles.join(','), ...complet.map((l) => cles.map((c) => l[c] ?? '').join(','))].join('\n') + '\n');
  console.log(nom, `(${lignes.length} lignes)`);
}

const ligneDD = (r) => ({
  q: r.parametres.q, z: r.parametres.z, delta: r.parametres.delta,
  n_initial: r.reglages.nInitial, tol_interne: r.reglages.tolInterne,
  v: r.v, v_min: r.vMin, beta: r.beta, horizon: r.horizon, inductions: r.inductions,
  P: r.P, L: r.L, statut: r.statut, temps_ms: r.tempsMs.toFixed(2),
});
const ligneMO = (r) => ({
  alpha: r.parametres.alpha, gamma: r.parametres.gamma, Lmax: r.reglages.Lmax, H: r.reglages.H, tol: r.reglages.tol,
  revenu: r.revenu, ecart: r.ecart, valeur_pto: r.valeurPTO, sm1: r.sm1,
  etats: r.nbEtats, iterations: r.iterations, statut: r.statut, temps_ms: r.tempsMs.toFixed(1),
});

// Premier appel pour que le temps de compilation JIT ne fausse pas la première ligne.
cagnotteCritique({ q: 0.4, z: 6 });
minageOptimal({ alpha: 0.4, gamma: 0.5, Lmax: 40 });

// --- Moteur 1 ---
ecrire('dd_reproduction.csv', TABLEAU_DD.map(({ q, z, v }) => {
  const r = cagnotteCritique({ q, z, delta: 1e-10 });
  return { ...ligneDD(r), publie: v, accord: Number(r.v.toPrecision(7)) === v };
}));

const exploDD = [];
for (const z of [1, 3, 6]) for (const q of [0.1, 0.2, 0.3, 0.4]) exploDD.push(ligneDD(cagnotteCritique({ q, z, delta: 1e-6 })));
ecrire('dd_exploration.csv', exploDD);

const courbeDD = [];
for (const z of [1, 3, 6]) for (let i = 5; i <= 45; i++) courbeDD.push(ligneDD(cagnotteCritique({ q: i / 100, z, delta: 1e-6 })));
ecrire('dd_courbe.csv', courbeDD);

const stabDD = [];
for (const [q, z] of [[0.3, 3], [0.4, 6]]) {
  for (const delta of [1e-2, 1e-6, 1e-10, 1e-14]) stabDD.push({ essai: 'delta', ...ligneDD(cagnotteCritique({ q, z, delta })) });
  for (const tolInterne of [1e-2, 1e-6, 1e-15]) stabDD.push({ essai: 'tol_interne', ...ligneDD(cagnotteCritique({ q, z, delta: 1e-10, tolInterne })) });
  for (const k of [1, 16, 128]) stabDD.push({ essai: 'n_initial', ...ligneDD(cagnotteCritique({ q, z, delta: 1e-10, nInitial: k * (4 * z + 20) })) });
}
ecrire('dd_stabilite.csv', stabDD);

// --- Moteur 2 ---
ecrire('mo_reproduction.csv', TABLEAU_PTO.map(({ alpha, rho }) => {
  const r = minageOptimal({ alpha, ...REGLAGES_PTO });
  return { ...ligneMO(r), publie: rho, accord: Number(r.revenu.toFixed(5)) === rho };
}));

// Incertitude affichée : le plus grand des écarts entre Lmax = 95 et 60, entre H = 1e6 et 1e5,
// et entre tol = 1e-5 et 1e-7. C'est une estimation, pas une borne démontrée.
const exploMO = [];
for (const gamma of [0, 0.5, 1]) for (const alpha of [0.1, 0.2, 0.3, 0.4]) {
  const base = { alpha, gamma, Lmax: 95, H: 1e6, tol: 1e-5 };
  const r = minageOptimal(base);
  const variantes = [{ Lmax: 60 }, { H: 1e5 }, { tol: 1e-7 }].map((c) => Math.abs(minageOptimal({ ...base, ...c }).revenu - r.revenu));
  exploMO.push({ ...ligneMO(r), incertitude: Math.max(...variantes), sm1_formule: formuleSM1(alpha, gamma) });
}
ecrire('mo_exploration.csv', exploMO);

const courbeMO = [];
for (const gamma of [0, 0.5, 1]) for (let i = 2; i <= 46; i += 2) courbeMO.push(ligneMO(minageOptimal({ alpha: i / 100, gamma, Lmax: 95 })));
ecrire('mo_courbe.csv', courbeMO);

// Nombre d'états visités (dans la partie commune) où l'action n'est pas celle de la référence.
function differences(r, ref) {
  const L = r.reglages.Lmax, Lr = ref.reglages.Lmax;
  const vu = etatsAtteints({ ...r.parametres, Lmax: L }, r.politique);
  const vuRef = etatsAtteints({ ...ref.parametres, Lmax: Lr }, ref.politique);
  let n = 0;
  for (let a = 0; a < Math.min(L, Lr); a++) for (let h = 0; h < Math.min(L, Lr); h++) for (let f = 0; f < 3; f++) {
    if (!etatValide(a, h, f, L)) continue;
    const i = indice(a, h, f, L), j = indice(a, h, f, Lr);
    if (vu[i] && vuRef[j] && r.politique[i] !== ref.politique[j]) n++;
  }
  return n;
}
const stabMO = [];
for (const [alpha, gamma] of [[0.4, 0], [0.4, 0.5]]) {
  const base = { alpha, gamma, Lmax: 95, H: 1e6, tol: 1e-5 };
  for (const [essai, cle, valeurs] of [['Lmax', 'Lmax', [10, 20, 40, 80, 120]], ['H', 'H', [1e2, 1e3, 1e4, 1e6, 1e8]], ['tol', 'tol', [1e-1, 1e-3, 1e-5, 1e-7]]]) {
    const rs = valeurs.map((v) => minageOptimal({ ...base, [cle]: v }));
    const ref = rs[rs.length - 1];
    for (const r of rs) stabMO.push({ essai, ...ligneMO(r), actions_differentes: differences(r, ref) });
  }
}
ecrire('mo_stabilite.csv', stabMO);

// Effet sur le revenu si on change l'action d'un seul état (alpha = 0,4 et gamma = 0,5)
{
  const modele = { alpha: 0.4, gamma: 0.5, Lmax: 95 };
  const r = minageOptimal(modele);
  ecrire('mo_changement_action.csv', [[1, 1, 1, 'wait'], [3, 4, 1, 'adopt'], [7, 6, 2, 'wait'], [10, 2, 1, 'match']].map(([a, h, f, action]) => {
    const i = indice(a, h, f, 95);
    const pol = r.politique.slice();
    pol[i] = ACTIONS.indexOf(action);
    return { ...modele, H: 1e6, tol: 1e-5, a, h, fork: ['irrelevant', 'relevant', 'active'][f], action_calculee: ACTIONS[r.politique[i]], action_testee: action, variation_revenu: revenuRelatif(modele, pol) - r.revenu };
  }));
}

for (const [alpha, gamma] of [[0.4, 0], [0.4, 0.5]]) {
  const nom = `mo_politique_a${alpha}_g${gamma}.csv`;
  writeFileSync(new URL(nom, dossier), politiqueCSV(minageOptimal({ alpha, gamma, Lmax: 95 })));
  console.log(nom);
}

writeFileSync(new URL('environnement.json', dossier), JSON.stringify({
  date: new Date().toISOString(), version: VERSION, commit, node: process.version, systeme: `${os.type()} ${os.arch()}`, processeur: os.cpus()[0]?.model,
}, null, 1) + '\n');
