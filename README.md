# Deux moteurs de calcul pour Bitcoin

Projet de la majeure FinTech. Deux calculateurs utilisables dans le navigateur :

1. **Double dépense** : à partir de quel montant une double dépense unique peut-elle rapporter plus que le minage honnête ? (Algorithme 1 de Grunspan et Pérez-Marco)
2. **Minage optimal** : quelle politique de minage égoïste maximise le revenu relatif à long terme ? (méthode PTO de Bar-Zur, Eyal et Tamar)

- Application : https://jenniferachkar.github.io/bitcoin-moteurs/
- Vérification dans le navigateur : https://jenniferachkar.github.io/bitcoin-moteurs/web/verification.html
- Rapport : [rapport/rapport.pdf](rapport/rapport.pdf)
- Explication du code pas à pas : [EXPLICATIONS.md](EXPLICATIONS.md)

Contributrice : Jennifer Achkar ([@Jenniferachkar](https://github.com/Jenniferachkar))

## Installation et lancement

Il faut Node.js 20 ou plus. Les moteurs, le site et les tests n'ont aucune dépendance. Python 3 et matplotlib servent seulement aux figures.

```bash
git clone https://github.com/Jenniferachkar/bitcoin-moteurs.git
cd bitcoin-moteurs
npm test

# moteur 1
node cli.js double-depense --q 0.3 --z 3 --delta 1e-6
# moteur 2
node cli.js minage --alpha 0.4 --gamma 0.5 --Lmax 80 --H 1e6 --tol 1e-5 --csv politique.csv
```

Le premier exemple doit donner `v: 4.980391...`, le second `revenu: 0.57250...`.
`--json fichier` et `--csv fichier` exportent le résultat avec tous ses paramètres.

Site en local : `npm run site`, puis http://localhost:8000. Ouvrir `index.html` directement ne marche pas, car les modules JavaScript ont besoin d'un serveur.

## Refaire les expériences

```bash
npm run experiences               # CSV dans resultats/, environ une minute
pip install -r requirements.txt   # matplotlib 3.11.2
npm run figures                   # figures/
cd rapport && pdflatex rapport.tex && pdflatex rapport.tex
```

Chaque CSV contient les paramètres, les réglages, le temps de calcul, la version et le commit du code.
Les fichiers fournis viennent du commit `48c9081`. La version rendue porte l'étiquette `v1.1.0`.

## Organisation

| Dossier | Contenu |
|---|---|
| `src/` | calcul scientifique, partagé par le site et la ligne de commande |
| `index.html`, `web/` | interface et page de vérification |
| `tests/` | tests automatiques (`node --test`) |
| `experiences/`, `resultats/`, `figures/` | scripts, données et figures |
| `rapport/` | rapport en LaTeX et PDF |

## Déploiement

Tout est statique. Dans GitHub : Settings > Pages > Deploy from a branch, branche `main`, dossier `/ (root)`.

## Limites connues

- Moteur 1 : le calcul s'arrête à un horizon de 60 000 ou après 60 s, et il est alors signalé incomplet. Avec δ = 1e-6 et z = 6, cela arrive à q = 0,49.
- Moteur 1 : pour un petit q et un grand z (par exemple 0,01 et 250), la probabilité de succès est trop petite pour les flottants. Le calcul est signalé incomplet.
- Moteur 1 : la borne β ne couvre que la troncature, pas les arrondis.
- Moteur 2 : Lmax va de 2 à 150. La précision se juge en faisant varier Lmax, H et la tolérance. L'écart affiché pour un Lmax plus petit est un indicateur, pas une borne démontrée.
- Moteur 2 : une tolérance de 1e-12 avec H = 1e9 passe sous les erreurs d'arrondi et ne converge pas (signalé incomplet).
- Les deux modèles ignorent les frais de transaction et les délais de propagation.

## Usage d'IA et code réutilisé

L'assistant Claude (Anthropic) a été utilisé pour l'ensemble du projet : code, tests, site, expériences et rédaction. Le détail est à la fin du rapport.
Le modèle Bitcoin du moteur 2 suit celui de [pto-selfish-mining](https://github.com/roibarzur/pto-selfish-mining) (licence MIT), qui a servi de référence. Le solveur est différent.

## Références

1. C. Grunspan, R. Pérez-Marco, *Computing the critical payment of a double spend in a few backward inductions*, Zenodo v2, 2026, [10.5281/zenodo.24507474](https://doi.org/10.5281/zenodo.24507474)
2. A. Sapirshtein, Y. Sompolinsky, A. Zohar, *Optimal Selfish Mining Strategies in Bitcoin*, FC 2016, [arXiv:1507.06183](https://arxiv.org/abs/1507.06183)
3. R. Bar-Zur, I. Eyal, A. Tamar, *Efficient MDP Analysis for Selfish-Mining in Blockchains*, AFT 2020, [arXiv:2007.05614](https://arxiv.org/abs/2007.05614)
4. GitHub, *What is GitHub Pages?*, https://docs.github.com/en/pages
