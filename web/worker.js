// Les calculs tournent ici pour ne pas bloquer la page.
import { cagnotteCritique } from '../src/double-depense.js';
import { minageOptimal } from '../src/minage-optimal.js';

const MOTEURS = { dd: cagnotteCritique, mo: minageOptimal };

self.onmessage = ({ data }) => {
  try {
    self.postMessage({ resultat: MOTEURS[data.moteur](data.params) });
  } catch (e) {
    self.postMessage({ erreur: e.message });
  }
};
