// Moteur 2 : minage égoïste optimal par PTO (Probabilistic Termination Optimization).
// Bar-Zur, Eyal et Tamar, "Efficient MDP Analysis for Selfish-Mining in Blockchains", AFT 2020.
//
// Etat (a, h, f) : a = blocs secrets, h = blocs publics depuis la bifurcation, f = type de fork.
// A chaque transition on compte R (blocs du mineur acceptés) et D (blocs acceptés en tout).
// PTO : à chaque transition la partie continue avec probabilité (1 - 1/H)^D, puis on
// maximise l'espérance de la somme des R, divisée par H.

import { VERSION } from './version.js';

export const FORKS = ['irrelevant', 'relevant', 'active'];
export const ACTIONS = ['adopt', 'override', 'match', 'wait'];
const IRR = 0, REL = 1, ACT = 2;
export const ADOPT = 0, OVERRIDE = 1, MATCH = 2, WAIT = 3;
const AUCUNE = 255; // case qui ne correspond à aucun état du modèle

export function verifierEntrees({ alpha, gamma, Lmax, H, tol }) {
  if (!(alpha > 0 && alpha < 0.5)) throw new RangeError('alpha doit vérifier 0 < alpha < 1/2');
  if (!(gamma >= 0 && gamma <= 1)) throw new RangeError('gamma doit vérifier 0 <= gamma <= 1');
  if (!(Number.isInteger(Lmax) && Lmax >= 2 && Lmax <= 150)) throw new RangeError('Lmax doit être un entier entre 2 et 150');
  if (!(H > 1 && H <= 1e9)) throw new RangeError('H doit vérifier 1 < H <= 1e9');
  if (!(tol > 0 && tol < 1)) throw new RangeError('la tolérance doit être entre 0 et 1');
}

export function indice(a, h, f, Lmax) {
  return 3 * (a * (Lmax + 1) + h) + f;
}

// Les combinaisons qui n'ont pas de sens sont écartées :
// relevant suppose au moins un bloc honnête, active suppose un match (donc a >= h >= 1).
export function etatValide(a, h, f, Lmax) {
  if (a < 0 || h < 0 || a > Lmax || h > Lmax) return false;
  if (f === REL) return h >= 1;
  if (f === ACT) return h >= 1 && a >= h;
  return true;
}

export function actionsPossibles(a, h, f, Lmax) {
  const res = [];
  if (h > 0) res.push(ADOPT);
  if (a > h) res.push(OVERRIDE);
  if (f === REL && a >= h && a < Lmax) res.push(MATCH);
  // Frontière : on n'attend plus quand une des deux branches atteint Lmax.
  if (a < Lmax && h < Lmax) res.push(WAIT);
  return res;
}

// Liste des transitions : { a, h, f, proba, R, D }
export function transitions(a, h, f, action, alpha, gamma) {
  if (action === ADOPT) return [{ a: 0, h: 0, f: IRR, proba: 1, R: 0, D: h }];
  if (action === OVERRIDE) return [{ a: a - h - 1, h: 0, f: IRR, proba: 1, R: h + 1, D: h + 1 }];
  if (action === MATCH) return [{ a, h, f: ACT, proba: 1, R: 0, D: 0 }];
  if (f !== ACT) {
    return [
      { a: a + 1, h, f: IRR, proba: alpha, R: 0, D: 0 },
      { a, h: h + 1, f: REL, proba: 1 - alpha, R: 0, D: 0 },
    ];
  }
  // Deux branches publiques de même longueur : une part gamma des honnêtes mine sur la nôtre.
  return [
    { a: a + 1, h, f: ACT, proba: alpha, R: 0, D: 0 },
    { a: a - h, h: 1, f: REL, proba: gamma * (1 - alpha), R: h, D: h },
    { a, h: h + 1, f: REL, proba: (1 - gamma) * (1 - alpha), R: 0, D: 0 },
  ];
}

// Dès que des blocs sont acceptés (D > 0), on retombe dans un état (k, 0, irr) ou (k, 1, rel).
// On les appelle états de retour. Entre deux retours, a + h ne fait qu'augmenter
// (ou bien on passe de relevant à active par match). Une politique s'évalue donc en
// remontant les antidiagonales, puis en résolvant un petit système de taille 2 (Lmax + 1).
function numeroRetour(a, h, Lmax) {
  return h === 0 ? a : Lmax + 1 + a;
}

// Parcourt les états dans l'ordre où toute transition avec D = 0 mène à un état déjà traité.
function parcourir(Lmax, visite) {
  for (let m = 2 * Lmax; m >= 0; m--) {
    for (let a = Math.max(0, m - Lmax); a <= Math.min(m, Lmax); a++) {
      const h = m - a;
      for (let f = ACT; f >= 0; f--) { // active avant relevant, à cause de match
        if (etatValide(a, h, f, Lmax)) visite(a, h, f);
      }
    }
  }
}

// Pour chaque état s : V(s) = cste(s) + somme_k coef(s, k) * V(retour k).
// recompense(R, D) donne le gain d'une transition, continuer(D) la proba de ne pas s'arrêter.
// On renvoie le système (I - M) x = c pour les états de retour.
function systemeRetour(modele, politique, recompense, continuer) {
  const { alpha, gamma, Lmax } = modele;
  const N = 2 * (Lmax + 1);
  const largeur = N + 1; // dernière colonne = constante
  // On ne garde que deux antidiagonales
  const tampon = [new Float64Array(3 * (Lmax + 1) * largeur), new Float64Array(3 * (Lmax + 1) * largeur)];
  const lignes = Array.from({ length: N }, () => new Float64Array(largeur));
  const pos = (a, f) => (3 * a + f) * largeur;

  parcourir(Lmax, (a, h, f) => {
    const ici = tampon[(a + h) & 1];
    const i0 = pos(a, f);
    ici.fill(0, i0, i0 + largeur);
    for (const t of transitions(a, h, f, politique[indice(a, h, f, Lmax)], alpha, gamma)) {
      if (t.proba === 0) continue;
      ici[i0 + N] += t.proba * recompense(t.R, t.D);
      if (t.D > 0) {
        ici[i0 + numeroRetour(t.a, t.h, Lmax)] += t.proba * continuer(t.D);
      } else {
        const la = tampon[(t.a + t.h) & 1];
        const j0 = pos(t.a, t.f);
        for (let k = 0; k < largeur; k++) ici[i0 + k] += t.proba * la[j0 + k];
      }
    }
    if ((h === 0 && f === IRR) || (h === 1 && f === REL)) {
      lignes[numeroRetour(a, h, Lmax)].set(ici.subarray(i0, i0 + largeur));
    }
  });
  return lignes;
}

// Pivot de Gauss partiel. A : tableau de lignes (modifiées), b : tableau de seconds membres.
export function resoudre(A, seconds) {
  const n = A.length;
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let i = c + 1; i < n; i++) if (Math.abs(A[i][c]) > Math.abs(A[piv][c])) piv = i;
    if (A[piv][c] === 0) throw new Error('système singulier');
    [A[c], A[piv]] = [A[piv], A[c]];
    for (const b of seconds) [b[c], b[piv]] = [b[piv], b[c]];
    for (let i = c + 1; i < n; i++) {
      const m = A[i][c] / A[c][c];
      if (m === 0) continue;
      for (let j = c; j < n; j++) A[i][j] -= m * A[c][j];
      for (const b of seconds) b[i] -= m * b[c];
    }
  }
  for (const b of seconds) {
    for (let i = n - 1; i >= 0; i--) {
      let s = b[i];
      for (let j = i + 1; j < n; j++) s -= A[i][j] * b[j];
      b[i] = s / A[i][i];
    }
  }
  return seconds;
}

function matriceIMoins(lignes) {
  const N = lignes.length;
  return lignes.map((l, i) => {
    const r = new Float64Array(N);
    for (let j = 0; j < N; j++) r[j] = (i === j ? 1 : 0) - l[j];
    return r;
  });
}

function valeurAction(modele, V, x, a, h, f, action, recompense, continuer) {
  const { alpha, gamma, Lmax } = modele;
  let s = 0;
  for (const t of transitions(a, h, f, action, alpha, gamma)) {
    if (t.proba === 0) continue;
    const suite = t.D > 0 ? x[numeroRetour(t.a, t.h, Lmax)] : V[indice(t.a, t.h, t.f, Lmax)];
    s += t.proba * (recompense(t.R, t.D) + continuer(t.D) * suite);
  }
  return s;
}

// Revenu relatif exact (aux arrondis près) d'une politique dans le modèle tronqué, sans PTO.
// Entre deux passages en (0, 0, irr), on calcule E[somme des R] et E[somme des D].
// Par renouvellement, le rapport des deux est la limite de somme(R) / somme(D).
export function revenuRelatif(modele, politique) {
  const un = () => 1;
  const lR = systemeRetour(modele, politique, (R) => R, un);
  const lD = systemeRetour(modele, politique, (_, D) => D, un);
  const N = lR.length;
  const bR = Array.from(lR, (l) => l[N]);
  const bD = Array.from(lD, (l) => l[N]);
  for (const l of lR) l[0] = 0; // le cycle s'arrête au retour en (0, 0)
  // Les états de retour jamais atteints depuis (0, 0) peuvent rendre le système singulier.
  const vus = [0];
  for (let i = 0; i < vus.length; i++) {
    for (let j = 1; j < N; j++) if (lR[vus[i]][j] > 0 && !vus.includes(j)) vus.push(j);
  }
  const A = vus.map((i, u) => Float64Array.from(vus, (j, w) => (u === w ? 1 : 0) - lR[i][j]));
  const [r, d] = resoudre(A, [vus.map((i) => bR[i]), vus.map((i) => bD[i])]);
  return r[0] / d[0];
}

export function politiqueHonnete(Lmax) {
  return construirePolitique(Lmax, (a, h) => (h > a ? ADOPT : a > h ? OVERRIDE : h > 0 ? ADOPT : WAIT));
}

// SM1 d'Eyal et Sirer, seulement pour comparer.
export function politiqueSM1(Lmax) {
  return construirePolitique(Lmax, (a, h, f) => {
    if (h > a) return ADOPT;
    if (a === Lmax) return a > h ? OVERRIDE : ADOPT;
    if (h === a - 1 && a >= 2 && h >= 1) return OVERRIDE;
    if (a === h && h === 1 && f === REL) return MATCH;
    if (a === 2 && h === 1 && f === ACT) return OVERRIDE;
    return WAIT;
  });
}

function construirePolitique(Lmax, regle) {
  const pol = new Uint8Array(3 * (Lmax + 1) ** 2).fill(AUCUNE);
  parcourir(Lmax, (a, h, f) => { pol[indice(a, h, f, Lmax)] = regle(a, h, f); });
  return pol;
}

export function minageOptimal({
  alpha, gamma, Lmax = 80, H = 1e6, tol = 1e-5, maxIter = 100, tempsMaxMs = 120000,
}) {
  verifierEntrees({ alpha, gamma, Lmax, H, tol });
  const t0 = performance.now();
  const modele = { alpha, gamma, Lmax };
  const survie = Float64Array.from({ length: Lmax + 2 }, (_, d) => Math.pow(1 - 1 / H, d));
  const recompense = (R) => R;
  const continuer = (D) => survie[D];

  const politique = politiqueHonnete(Lmax);
  const V = new Float64Array(politique.length);
  let statut = 'complet';
  let raison = null;
  let iterations = 0;
  let changements;
  let valeurPTO = null;
  let nbEtats = 0;
  parcourir(Lmax, () => { nbEtats++; });

  do {
    if (performance.now() - t0 > tempsMaxMs) { statut = 'incomplet'; raison = `limite de temps atteinte (${tempsMaxMs} ms)`; break; }
    if (iterations >= maxIter) { statut = 'incomplet'; raison = `pas de convergence en ${maxIter} itérations`; break; }
    iterations++;

    // 1. Evaluer la politique courante
    const lignes = systemeRetour(modele, politique, recompense, continuer);
    const N = lignes.length;
    const [x] = resoudre(matriceIMoins(lignes), [Array.from(lignes, (l) => l[N])]);
    parcourir(Lmax, (a, h, f) => {
      const i = indice(a, h, f, Lmax);
      V[i] = valeurAction(modele, V, x, a, h, f, politique[i], recompense, continuer);
    });
    valeurPTO = x[0] / H;

    // 2. Améliorer : on change d'action seulement si le gain dépasse tol (en blocs)
    changements = 0;
    parcourir(Lmax, (a, h, f) => {
      const i = indice(a, h, f, Lmax);
      let meilleure = politique[i];
      let val = V[i] + tol;
      for (const act of actionsPossibles(a, h, f, Lmax)) {
        if (act === politique[i]) continue;
        const v = valeurAction(modele, V, x, a, h, f, act, recompense, continuer);
        if (v > val) { val = v; meilleure = act; }
      }
      if (meilleure !== politique[i]) { politique[i] = meilleure; changements++; }
    });
  } while (changements > 0);

  const revenu = revenuRelatif(modele, politique);
  return {
    moteur: 'minage-optimal',
    version: VERSION,
    methode: 'PTO + itération sur les politiques',
    parametres: { alpha, gamma },
    reglages: { Lmax, H, tol, maxIter, tempsMaxMs },
    statut,
    raison,
    revenu,                  // revenu relatif de la politique trouvée, sans terminaison
    honnete: alpha,
    ecart: revenu - alpha,
    valeurPTO,               // valeur du problème avec terminaison, divisée par H
    sm1: revenuRelatif(modele, politiqueSM1(Lmax)),
    nbEtats,
    iterations,
    tempsMs: performance.now() - t0,
    politique,
  };
}

// Même calcul, puis un second avec un Lmax 25 % plus petit. L'écart entre les deux revenus
// indique combien de décimales ont un sens. C'est un indicateur, pas une borne.
export function minageAvecControle(params) {
  const r = minageOptimal(params);
  const Lcontrole = Math.max(2, Math.floor(0.75 * r.reglages.Lmax));
  const c = minageOptimal({ ...params, Lmax: Lcontrole });
  return { ...r, Lcontrole, ecartLmax: Lcontrole < r.reglages.Lmax ? Math.abs(r.revenu - c.revenu) : null, statutControle: c.statut, tempsControleMs: c.tempsMs };
}

// Etats réellement visités en partant de (0, 0, irr) avec cette politique.
export function etatsAtteints(modele, politique) {
  const { alpha, gamma, Lmax } = modele;
  const vu = new Uint8Array(politique.length);
  const pile = [[0, 0, IRR]];
  vu[0] = 1;
  while (pile.length) {
    const [a, h, f] = pile.pop();
    for (const t of transitions(a, h, f, politique[indice(a, h, f, Lmax)], alpha, gamma)) {
      const j = indice(t.a, t.h, t.f, Lmax);
      if (t.proba > 0 && !vu[j]) { vu[j] = 1; pile.push([t.a, t.h, t.f]); }
    }
  }
  return vu;
}

export function listePolitique(resultat) {
  const { politique, parametres, reglages: { Lmax } } = resultat;
  const vu = etatsAtteints({ ...parametres, Lmax }, politique);
  const liste = [];
  for (let a = 0; a <= Lmax; a++) {
    for (let h = 0; h <= Lmax; h++) {
      for (let f = 0; f < 3; f++) {
        const i = indice(a, h, f, Lmax);
        if (politique[i] === AUCUNE) continue;
        liste.push({ a, h, fork: FORKS[f], action: ACTIONS[politique[i]], atteint: vu[i] === 1 });
      }
    }
  }
  return liste;
}
