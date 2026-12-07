// Les calculs tournent ici pour ne pas bloquer la page.
import { cagnotteCritique } from '../src/double-depense.js';
import { minageAvecControle } from '../src/minage-optimal.js';

const MOTEURS = { dd: cagnotteCritique, mo: minageAvecControle };

self.onmessage = ({ data }) => {
  try {
    self.postMessage({ resultat: MOTEURS[data.moteur](data.params) });
  } catch (e) {
    self.postMessage({ erreur: e.message });
  }
};
