// Valeurs publiées utilisées par les tests, les expériences et la page de vérification.

// [1] tableau 1 (delta = 1e-10, sept chiffres significatifs)
export const TABLEAU_DD = [
  { q: 0.1, z: 1, v: 4.263158 }, { q: 0.2, z: 1, v: 1.777778 },
  { q: 0.1, z: 3, v: 82.66615 }, { q: 0.2, z: 3, v: 14.25826 },
  { q: 0.3, z: 3, v: 4.980391 }, { q: 0.4, z: 3, v: 2.070459 },
  { q: 0.1, z: 6, v: 2705.759 }, { q: 0.2, z: 6, v: 102.5331 },
  { q: 0.3, z: 6, v: 19.22927 }, { q: 0.4, z: 6, v: 5.693999 },
];

// [3] tableau 1 : gamma = 0, Lmax = 95, H = 1e6, seuil 1e-5 (cinq décimales)
export const TABLEAU_PTO = [
  { alpha: 1 / 3, rho: 0.33705 }, { alpha: 0.35, rho: 0.37077 }, { alpha: 0.375, rho: 0.426 },
  { alpha: 0.4, rho: 0.48866 }, { alpha: 0.425, rho: 0.56809 }, { alpha: 0.45, rho: 0.66894 },
  { alpha: 0.475, rho: 0.80184 },
];
export const REGLAGES_PTO = { gamma: 0, Lmax: 95, H: 1e6, tol: 1e-5 };

// Revenu de SM1 (Eyal et Sirer 2014, équation 8), sans troncature
export function formuleSM1(a, g) {
  return (a * (1 - a) ** 2 * (4 * a + g * (1 - 2 * a)) - a ** 3) / (1 - a * (1 + (2 - a) * a));
}
