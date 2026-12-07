// Export des résultats, commun au site et à la ligne de commande.
import { listePolitique } from './minage-optimal.js';

export function versJSON(resultat) {
  if (resultat.moteur === 'minage-optimal') {
    return JSON.stringify({ ...resultat, politique: listePolitique(resultat) }, null, 1);
  }
  return JSON.stringify(resultat, null, 1);
}

// Une ligne par champ, en aplatissant parametres et reglages.
export function resumeCSV(resultat) {
  const plat = {};
  for (const [cle, val] of Object.entries(resultat)) {
    if (cle === 'politique' || cle === 'historique') continue;
    if (cle === 'parametres' || cle === 'reglages') Object.assign(plat, val);
    else plat[cle] = val;
  }
  return 'champ,valeur\n' + Object.entries(plat).map(([k, v]) => `${k},"${v ?? ''}"`).join('\n') + '\n';
}

// Les réglages sont rappelés en commentaire au début du fichier.
export function politiqueCSV(resultat) {
  const entete = resumeCSV(resultat).trim().split('\n').slice(1).map((l) => `# ${l}`).join('\n');
  const lignes = listePolitique(resultat).map((s) => `${s.a},${s.h},${s.fork},${s.action},${s.atteint ? 1 : 0}`);
  return `${entete}\na,h,fork,action,atteint\n${lignes.join('\n')}\n`;
}
