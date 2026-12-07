// Exemples :
//   node cli.js double-depense --q 0.3 --z 3 --delta 1e-6
//   node cli.js minage --alpha 0.4 --gamma 0.5 --Lmax 80 --H 1e6 --csv politique.csv
import { writeFileSync } from 'node:fs';
import { cagnotteCritique } from './src/double-depense.js';
import { minageAvecControle } from './src/minage-optimal.js';
import { versJSON, politiqueCSV, resumeCSV } from './src/export.js';

const MOTEURS = {
  'double-depense': { f: cagnotteCritique, options: ['q', 'z', 'delta', 'B', 'horizonMax', 'tempsMaxMs'] },
  minage: { f: minageAvecControle, options: ['alpha', 'gamma', 'Lmax', 'H', 'tol', 'tempsMaxMs'] },
};

const [nom, ...args] = process.argv.slice(2);
const moteur = MOTEURS[nom];
if (!moteur) {
  console.error('usage : node cli.js <double-depense|minage> --option valeur ... [--json fichier] [--csv fichier]');
  process.exit(1);
}

try {
  const params = {};
  const fichiers = {};
  for (let i = 0; i < args.length; i += 2) {
    const cle = args[i].replace(/^--/, '');
    if (args[i + 1] === undefined) throw new Error(`valeur manquante pour ${args[i]}`);
    if (cle === 'json' || cle === 'csv') fichiers[cle] = args[i + 1];
    else if (moteur.options.includes(cle)) params[cle] = Number(args[i + 1]);
    else throw new Error(`option inconnue : ${args[i]}`);
  }
  const r = moteur.f(params);
  const { politique, historique, ...resume } = r;
  console.log(resume);
  if (historique) console.table(historique);
  if (fichiers.json) writeFileSync(fichiers.json, versJSON(r));
  if (fichiers.csv) writeFileSync(fichiers.csv, politique ? politiqueCSV(r) : resumeCSV(r));
  if (r.statut !== 'complet') process.exitCode = 2;
} catch (e) {
  console.error('Erreur :', e.message);
  process.exit(1);
}
