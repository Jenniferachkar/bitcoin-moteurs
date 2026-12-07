import { versJSON, resumeCSV, politiqueCSV } from '../src/export.js';
import { listePolitique } from '../src/minage-optimal.js';

const $ = (s, el = document) => el.querySelector(s);
const COULEURS = { adopt: '#c8553d', override: '#2a6f97', match: '#e3a72f', wait: '#b9c4cc' };

// --- Onglets ---
const onglets = [...document.querySelectorAll('[role=tab]')];
function montrer(id) {
  for (const o of onglets) {
    const actif = o.getAttribute('aria-controls') === id;
    o.setAttribute('aria-selected', actif);
    document.getElementById(o.getAttribute('aria-controls')).hidden = !actif;
  }
}
for (const o of onglets) o.onclick = () => montrer(o.getAttribute('aria-controls'));
if (location.hash === '#mo') montrer('mo');

// --- Outils ---
const nombre = (x, n = 7) => Number(x).toPrecision(n).replace('.', ',');
const court = (x) => (x === 0 ? '0' : Number(x).toExponential(2).replace('.', ','));
const duree = (ms) => (ms < 1000 ? `${ms.toFixed(0)} ms` : `${(ms / 1000).toFixed(1).replace('.', ',')} s`);
const tableau = (lignes) => `<div class="defile"><table>${lignes.map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join('')}</table></div>`;

// On n'affiche que les chiffres que la borne de troncature permet (7 au maximum).
function chiffres(beta) {
  if (!(beta < 1)) return 2;
  return Math.max(2, Math.min(7, Math.floor(-Math.log10(beta))));
}

// Pareil pour le revenu, avec l'écart obtenu en réduisant Lmax (5 décimales au maximum).
function decimales(ecart) {
  if (ecart === null) return 2;
  if (ecart < 1e-5) return 5;
  return Math.max(1, Math.floor(-Math.log10(ecart)));
}

function telecharger(nom, contenu, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([contenu], { type }));
  a.download = nom;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// --- Branchement d'un formulaire sur un moteur ---
function brancher(id, afficher, csv) {
  const bloc = document.getElementById(id);
  const form = $('form', bloc);
  const etat = $('.etat', bloc);
  const sortie = $('.resultat', bloc);
  const bouton = (r) => $(`[data-role=${r}]`, bloc);
  let worker = null;
  let resultat = null;
  let chrono = null;

  const dire = (texte, classe = '') => { etat.textContent = texte; etat.className = `etat ${classe}`; };
  const occupe = (oui) => {
    $('[type=submit]', bloc).disabled = oui;
    bouton('stop').disabled = !oui;
    bouton('json').disabled = oui || !resultat;
    bouton('csv').disabled = oui || !resultat;
  };
  const fin = () => { clearInterval(chrono); worker?.terminate(); worker = null; };

  form.onsubmit = (ev) => {
    ev.preventDefault();
    const params = {};
    for (const [cle, val] of new FormData(form)) {
      const texte = val.trim().replace(',', '.');
      if (texte === '' && cle === 'B') continue;
      params[cle] = texte === '' ? NaN : Number(texte);
    }
    resultat = null;
    sortie.innerHTML = '';
    if (id === 'mo') $('#carte').hidden = true;
    occupe(true);
    const debut = performance.now();
    dire('Calcul en cours…');
    chrono = setInterval(() => dire(`Calcul en cours… ${duree(performance.now() - debut)}`), 500);

    worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    worker.onerror = (e) => { fin(); dire(`Le calcul a échoué : ${e.message || 'mémoire ou navigateur'}`, 'erreur'); occupe(false); };
    worker.onmessage = ({ data }) => {
      fin();
      if (data.erreur) {
        dire(`Entrée refusée ou calcul impossible : ${data.erreur}`, 'erreur');
      } else {
        resultat = data.resultat;
        if (resultat.statut === 'complet') dire(`Calcul terminé en ${duree(resultat.tempsMs)}.`);
        else dire(`Calcul incomplet : ${resultat.raison}. La précision demandée n'est pas atteinte.`, 'incomplet');
        sortie.innerHTML = afficher(resultat);
        if (id === 'mo') { politique = listePolitique(resultat); $('#carte').hidden = false; dessiner(); }
      }
      occupe(false);
    };
    worker.postMessage({ moteur: id, params });
  };
  bouton('stop').onclick = () => { fin(); dire('Calcul arrêté : aucun résultat.', 'incomplet'); occupe(false); };
  bouton('json').onclick = () => telecharger(`${resultat.moteur}.json`, versJSON(resultat), 'application/json');
  bouton('csv').onclick = () => telecharger(`${resultat.moteur}.csv`, csv(resultat), 'text/csv');
}

// --- Moteur 1 ---
brancher('dd', (r) => {
  if (r.v === null) return '<p>Aucun horizon terminé.</p>';
  const c = chiffres(r.beta);
  return `<p class="valeur">v<sub>n</sub> = ${nombre(r.v, c)} récompenses de bloc</p>
  ${r.vBTC !== null ? `<p>Soit ${nombre(r.vBTC, c)} BTC avec B = ${String(r.parametres.B).replace('.', ',')} BTC par bloc.</p>` : ''}
  <p>Dans ce modèle, l'attaque peut être rentable si le montant dépasse v*.</p>
  <h3>Diagnostics</h3>
  ${tableau([
    ['Paramètres', `q = ${r.parametres.q}, z = ${r.parametres.z}, δ = ${r.parametres.delta}`],
    ['Horizon final n (borne sur a + h)', r.horizon],
    ['Borne de troncature β', court(r.beta)],
    ['Encadrement de v* en arithmétique exacte', `${nombre(r.vMin, 10)} à ${nombre(r.v, 10)}`],
    ['Probabilité de succès P', nombre(r.P, 6)],
    ['Blocs abandonnés en moyenne L', nombre(r.L, 6)],
    ["Nombre total d'inductions rétrogrades", r.inductions],
    ['Temps de calcul', duree(r.tempsMs)],
    ['Version du code', r.version],
  ])}
  <p class="note">β ne couvre que l'erreur due à l'horizon fini. Les arrondis et l'arrêt de la boucle interne
  (θ ≤ (1 + 10<sup>−15</sup>) θ′) ne sont pas certifiés, donc la valeur principale est limitée à 7 chiffres.</p>`;
}, resumeCSV);

// --- Moteur 2 ---
brancher('mo', (r) => {
  const d = decimales(r.ecartLmax);
  const f = (x) => x.toFixed(d).replace('.', ',');
  return `<p class="valeur">ρ̂ = ${f(r.revenu)}</p>
  <p>Part des blocs acceptés qui revient au mineur (sans unité).</p>
  ${tableau([
    ['Minage honnête α', r.honnete],
    ['Écart ρ̂ − α', Math.abs(r.ecart) < 1e-12 ? '0' : f(r.ecart)],
    ['Stratégie SM1, pour comparer', f(r.sm1)],
  ])}
  <h3>Diagnostics</h3>
  ${tableau([
    ['Méthode', r.methode],
    ['Réglages', `γ = ${r.parametres.gamma}, Lmax = ${r.reglages.Lmax}, H = ${r.reglages.H}, tolérance = ${r.reglages.tol}`],
    [`Écart sur ρ̂ avec Lmax = ${r.Lcontrole}`, r.ecartLmax === null ? 'non calculé' : court(r.ecartLmax)],
    ["Valeur du problème PTO (avec l'arrêt aléatoire)", r.valeurPTO.toFixed(7).replace('.', ',')],
    ["Nombre d'états", r.nbEtats],
    ['Itérations sur les politiques', r.iterations],
    ['Temps de calcul', duree(r.tempsMs)],
    ['Version du code', r.version],
  ])}
  <p class="note">ρ̂ est le revenu de la politique trouvée, recalculé sans l'arrêt aléatoire. Le nombre de décimales
  affichées dépend de l'écart obtenu avec un Lmax plus petit. C'est un indicateur, pas une borne. Pour tester H et la
  tolérance, relancez avec d'autres valeurs : 1/H n'est pas une borne d'erreur.</p>`;
}, politiqueCSV);

// --- Carte de la politique ---
let politique = [];
const canvas = $('#dessin');
const MARGE = 44;
$('#legende').innerHTML = Object.entries(COULEURS).map(([a, c]) => `<span><i style="background:${c}"></i>${a}</span>`).join('');

function grille() {
  const max = Math.max(...politique.map((s) => s.a));
  const n = Math.min(max, Math.max(3, Number($('#taille').value) || 12)) + 1;
  return { n, cote: (canvas.width - MARGE) / n };
}

function dessiner() {
  if (!politique.length) return;
  const ctx = canvas.getContext('2d');
  const { n, cote } = grille();
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const s of politique) {
    if (s.fork !== $('#fork').value || s.a >= n || s.h >= n) continue;
    const x = MARGE + s.h * cote, y = s.a * cote;
    ctx.globalAlpha = s.atteint ? 1 : 0.22;
    ctx.fillStyle = COULEURS[s.action];
    ctx.fillRect(x, y, cote - 1, cote - 1);
    if (cote > 22) {
      ctx.fillStyle = s.action === 'adopt' || s.action === 'override' ? '#fff' : '#1d2733';
      ctx.globalAlpha = s.atteint ? 1 : 0.5;
      ctx.font = '600 14px system-ui';
      ctx.fillText(s.action[0], x + cote / 2, y + cote / 2);
    }
  }
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#1d2733';
  ctx.font = '13px system-ui';
  const pas = Math.ceil(n / 14);
  for (let i = 0; i < n; i += pas) {
    ctx.fillText(i, MARGE + (i + 0.5) * cote, canvas.height - MARGE + 14);
    ctx.fillText(i, MARGE - 14, (i + 0.5) * cote);
  }
  ctx.fillText('h (blocs publics)', MARGE + (canvas.width - MARGE) / 2, canvas.height - 12);
  ctx.save();
  ctx.translate(10, (canvas.height - MARGE) / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.fillText('a (blocs secrets)', 0, 0);
  ctx.restore();
}
$('#fork').onchange = dessiner;
$('#taille').oninput = dessiner;
canvas.onmousemove = (ev) => {
  const r = canvas.getBoundingClientRect();
  const { cote } = grille();
  const h = Math.floor(((ev.clientX - r.left) * canvas.width / r.width - MARGE) / cote);
  const a = Math.floor(((ev.clientY - r.top) * canvas.height / r.height) / cote);
  const s = politique.find((e) => e.a === a && e.h === h && e.fork === $('#fork').value);
  if (s) $('#survol').textContent = `État (a = ${a}, h = ${h}, ${s.fork}) : ${s.action}${s.atteint ? '' : ', jamais atteint avec cette politique'}`;
};
