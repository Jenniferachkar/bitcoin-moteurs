// Moteur 1 : cagnotte critique d'une double dépense.
// Algorithme 1 de Grunspan et Pérez-Marco, Zenodo 24507474 (v2).
//
// Etat (a, h) : a = blocs de la branche secrète, h = blocs honnêtes depuis le paiement.
// Le paiement vaut 1 et un bloc abandonné coûte theta, donc v = 1/theta.

import { VERSION } from './version.js';

// Arrêt de la boucle interne proposé dans l'article (section 4) pour les flottants.
const TOL_INTERNE = 1e-15;
const MAX_ITER_INTERNE = 200;

export function verifierEntrees({ q, z, delta }) {
  if (!(q > 0 && q < 0.5)) throw new RangeError('q doit vérifier 0 < q < 1/2');
  if (!(Number.isInteger(z) && z >= 1)) throw new RangeError('z doit être un entier >= 1');
  if (!(delta > 0 && Number.isFinite(delta))) throw new RangeError('delta doit être > 0');
}

export function crushPossible(a, h, z) {
  return a > h && h >= z;
}

// Une induction rétrograde sur le triangle a + h <= n, au coût theta.
// On avance d'antidiagonale en antidiagonale : V[a] contient la valeur en (a, m - a).
// On n'a donc besoin que de trois tableaux de taille n + 1, pas de tout le triangle.
export function induction(q, z, n, theta, depasse = () => false) {
  const p = 1 - q;
  const V = new Float64Array(n + 1);
  const P = new Float64Array(n + 1); // proba de succès de la politique choisie
  const L = new Float64Array(n + 1); // espérance du nombre de blocs abandonnés

  // Horizon a + h = n : Crush si possible, sinon Abandon.
  for (let a = 0; a <= n; a++) {
    if (crushPossible(a, n - a, z)) {
      V[a] = 1; P[a] = 1; L[a] = 0;
    } else {
      V[a] = -theta * a; P[a] = 0; L[a] = a;
    }
  }

  for (let m = n - 1; m >= 1; m--) {
    if ((m & 255) === 0 && depasse()) return null;
    // a croissant : V[a] et V[a + 1] sont encore les valeurs de l'antidiagonale m + 1
    for (let a = 0; a <= m; a++) {
      if (crushPossible(a, m - a, z)) {
        // 1 est le gain maximal possible, donc Crush est toujours optimal ici
        V[a] = 1; P[a] = 1; L[a] = 0;
        continue;
      }
      const toss = q * V[a + 1] + p * V[a];
      const abandon = -theta * a;
      if (toss >= abandon) { // égalité : on choisit Toss, comme dans l'article
        V[a] = toss;
        P[a] = q * P[a + 1] + p * P[a];
        L[a] = q * L[a + 1] + p * L[a];
      } else {
        V[a] = abandon; P[a] = 0; L[a] = a;
      }
    }
  }

  // En (0, 0) la première action est imposée : Toss.
  return {
    F: q * V[1] + p * V[0],
    P: q * P[1] + p * P[0],
    L: q * L[1] + p * L[0],
  };
}

// Borne de la proposition 3.2 : v_n / (1 + beta) <= v* <= v_n en arithmétique exacte.
export function borneTroncature(q, n, theta) {
  const p = 1 - q;
  const eps = Math.sqrt(q / p) * Math.exp((n / 2) * Math.log(4 * p * q));
  return ((1 + n * theta) * eps) / (q * (p - q) * theta);
}

export function cagnotteCritique({
  q, z, delta = 1e-6, B = null,
  nInitial = 4 * z + 20, horizonMax = 60000, tempsMaxMs = 60000, tolInterne = TOL_INTERNE,
}) {
  verifierEntrees({ q, z, delta });
  if (B !== null && !(B > 0 && Number.isFinite(B))) throw new RangeError('B doit être > 0');
  if (!(Number.isInteger(nInitial) && nInitial >= 2 * z + 1)) {
    throw new RangeError("l'horizon initial doit être un entier >= 2z + 1");
  }

  const t0 = performance.now();
  const depasse = () => performance.now() - t0 > tempsMaxMs;
  let n = nInitial;
  let theta = 0;
  let inductions = 0;
  let statut = 'complet';
  let raison = null;
  let dernier = null; // dernier horizon terminé
  const historique = [];

  const arreter = (msg) => { statut = 'incomplet'; raison = msg; };

  while (statut === 'complet') {
    if (n > horizonMax) { arreter(`horizon ${n} supérieur à la limite ${horizonMax}`); break; }

    let iter = 0;
    let res;
    let ancien;
    do {
      ancien = theta;
      res = induction(q, z, n, ancien, depasse);
      if (res === null) { arreter(`limite de temps atteinte (${tempsMaxMs} ms)`); break; }
      inductions++; iter++;
      if (!(res.P > 0 && res.L > 0)) { arreter('probabilité de succès trop petite pour les flottants'); break; }
      theta = res.P / res.L;
      if (iter >= MAX_ITER_INTERNE) { arreter('la boucle interne ne converge pas'); break; }
    } while (theta > (1 + tolInterne) * ancien);
    if (statut !== 'complet') break;

    const beta = borneTroncature(q, n, theta);
    dernier = { n, v: 1 / theta, theta, beta, P: res.P, L: res.L };
    historique.push({ n, v: 1 / theta, beta, inductions: iter });
    if (beta <= delta) break;
    n *= 2;
  }

  return {
    moteur: 'double-depense',
    version: VERSION,
    parametres: { q, z, delta, B },
    reglages: { nInitial, horizonMax, tempsMaxMs, tolInterne },
    statut,
    raison,
    v: dernier ? dernier.v : null,
    vMin: dernier ? dernier.v / (1 + dernier.beta) : null,
    vBTC: dernier && B !== null ? B * dernier.v : null,
    theta: dernier ? dernier.theta : null,
    P: dernier ? dernier.P : null,
    L: dernier ? dernier.L : null,
    horizon: dernier ? dernier.n : null,
    beta: dernier ? dernier.beta : null,
    inductions,
    tempsMs: performance.now() - t0,
    historique,
  };
}
