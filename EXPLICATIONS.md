# Comprendre le code

Ce document explique les deux moteurs sans supposer qu'on connaît déjà les MDP. Il a été rédigé avec Claude, comme le reste du projet (voir le README).

## 1. Double dépense (`src/double-depense.js`)

### L'idée

Un attaquant paie un marchand et mine en secret une branche où le paiement n'existe pas. Il gagne s'il a plus de blocs que les honnêtes (`a > h`) et si le marchand a déjà livré (`h >= z`). S'il abandonne, il perd ses `a` blocs.

À chaque état `(a, h)`, il a au plus trois choix :

- **Toss** : continuer. Le bloc suivant est pour lui avec probabilité `q`, sinon pour les honnêtes.
- **Crush** : publier et gagner 1 (le paiement sert d'unité).
- **Abandon** : arrêter et perdre `theta * a`.

`theta` est le prix d'un bloc perdu quand le paiement vaut 1. Si le paiement vaut `v` récompenses de bloc, alors `theta = 1/v`. Chercher le plus petit `v` rentable revient à chercher le plus grand `theta` supportable.

### `induction` : partir de la fin

On ne sait pas quoi faire au début sans connaître la suite, donc on commence par la fin. On décide que la partie s'arrête quand `a + h = n`. À cet endroit il n'y a plus de choix : Crush si c'est possible, sinon Abandon.

On remonte ensuite d'un bloc à la fois. La valeur de Toss est une moyenne de deux valeurs déjà connues :

```js
const toss = q * V[a + 1] + p * V[a];
```

On garde le meilleur choix entre Toss et Abandon. Si Crush est possible on le prend directement, car 1 est le gain maximal.

**Pourquoi un seul tableau `V` au lieu d'une grille ?** Pour calculer la diagonale `a + h = m`, on n'a besoin que de la diagonale `m + 1`. Au moment où on calcule la case `a`, les cases `a` et `a + 1` contiennent encore les valeurs de la diagonale `m + 1`. On peut donc écrire par-dessus, à condition de parcourir `a` dans l'ordre croissant.

`P` (probabilité de gagner) et `L` (nombre moyen de blocs perdus) suivent la même récurrence que `V`, avec les mêmes choix.

**Pourquoi Toss est imposé au départ ?** En `(0, 0)`, abandonner ne coûte rien. Sans cette règle, le résultat ne serait jamais négatif et on ne verrait pas quand l'attaque devient mauvaise.

### Un exemple à la main : `q = 0,3`, `z = 1`, `n = 3`

Avec trois blocs au maximum, on gagne seulement en `(2, 1)`.

| Étape | `theta` | `P` | `L` | Nouveau `theta = P/L` |
|---|---|---|---|---|
| 1 | 0 | 0,189 | 0,522 | 0,3621 |
| 2 | 0,3621 | 0,189 | 0,375 | 0,5040 |
| 3 | 0,5040 | 0,126 | 0,228 | 0,5526 |
| 4 | 0,5526 | 0,126 | 0,228 | 0,5526, on s'arrête |

- Étape 1 : perdre des blocs est gratuit, donc on ne s'arrête jamais avant la fin. `P = 3 × 0,3² × 0,7 = 0,189`.
- Étape 2 : perdre un bloc coûte quelque chose, donc on abandonne en `(0, 2)`, où on ne peut plus gagner. `P` ne change pas et `L` baisse.
- Étape 3 : on abandonne dès `(0, 1)`. On gagne moins souvent, mais le rapport `P/L` est meilleur.
- Étape 4 : plus rien ne change. On obtient `v = 1/0,5526 = 1,8095`.

La vraie valeur pour `q = 0,3` et `z = 1` est 0,9608. Un horizon de 3 est donc beaucoup trop court, d'où la suite.

### `cagnotteCritique` : les deux boucles

- **Boucle interne (Dinkelbach)** : c'est le tableau ci-dessus. On répète `theta = P/L` jusqu'à ce que `theta` ne bouge plus. Avec des nombres à virgule, on s'arrête quand il augmente de moins de 10⁻¹⁵ en relatif.
- **Boucle externe (horizon)** : on calcule `beta`, qui borne l'erreur due au fait de s'arrêter à `n`. Si `beta > delta`, on double `n` et on repart du `theta` déjà trouvé, qui est un bon point de départ.

`beta` ne dit rien sur les erreurs d'arrondi. C'est pour cela que le site affiche 7 chiffres au maximum.

## 2. Minage optimal (`src/minage-optimal.js`)

### L'idée

Ici il n'y a pas de marchand. Le mineur garde ses blocs secrets et les publie au bon moment pour faire perdre du travail aux honnêtes. On mesure la part des blocs acceptés qui lui revient :

```
revenu = (total de ses blocs acceptés R) / (total des blocs acceptés D)
```

Un mineur honnête avec une part `alpha` de la puissance obtient exactement `alpha`.

### États et actions

L'état est `(a, h, fork)`. `a` et `h` sont les longueurs des deux branches. `fork` dit si on peut publier à égalité :

- `irrelevant` : le dernier bloc est à nous, c'est trop tard pour égaliser ;
- `relevant` : les honnêtes viennent de trouver un bloc, on peut égaliser ;
- `active` : on a égalisé, le réseau est partagé entre deux branches.

| Action | En clair |
|---|---|
| `adopt` | on abandonne sa branche et on repart de la chaîne publique |
| `override` | on publie `h + 1` blocs et on dépasse les honnêtes |
| `match` | on publie `h` blocs pour créer une égalité |
| `wait` | on continue à miner sans rien publier |

`gamma` est la part des honnêtes qui mine sur notre branche pendant une égalité. La fonction `transitions` est la traduction directe de ces règles : pour un état et une action, elle donne la liste des états suivants avec leur probabilité, `R` et `D`.

### Le problème du rapport et l'astuce PTO

Un MDP classique sait maximiser une somme, pas un rapport de deux sommes. PTO fait comme si, à chaque bloc accepté, la partie avait une chance `1/H` de s'arrêter. En moyenne, elle dure donc environ `H` blocs, quelle que soit la stratégie. Le dénominateur est presque fixé, et il suffit de maximiser la somme des `R`.

Plus `H` est grand, plus l'approximation est bonne. L'erreur n'est pas égale à `1/H` pour autant : il faut la mesurer.

### `minageOptimal` : améliorer une stratégie petit à petit

1. On part du minage honnête.
2. On évalue la stratégie : combien rapporte chaque état si on la suit ?
3. Dans chaque état, on regarde si une autre action rapporte plus. Si le gain dépasse la tolérance, on change.
4. On recommence jusqu'à ce que plus rien ne change.

### `systemeRetour` : évaluer sans résoudre un énorme système

Avec `Lmax = 95`, il y a 22 896 états, donc autant d'équations. Mais chaque fois que des blocs sont acceptés, on retombe dans un petit nombre d'états : `(k, 0, irrelevant)` ou `(k, 1, relevant)`. Entre deux retours, les branches ne font que grandir. On peut donc exprimer tous les états en fonction de ces états de retour, en partant des branches les plus longues. Il ne reste que 192 équations, que `resoudre` traite par pivot de Gauss.

### `revenuRelatif` : le vrai revenu

Une fois la stratégie trouvée, on enlève l'arrêt aléatoire. On regarde ce qui se passe entre deux passages en `(0, 0)` : en moyenne, combien de blocs à nous, et combien en tout ? Le rapport des deux est le revenu à long terme.

Vérification avec le minage honnête : un cycle contient un seul bloc, qui est à nous avec probabilité `alpha`. Le rapport vaut donc `alpha / 1 = alpha`. C'est un des tests.

## 3. Questions pour se tester

**Pourquoi `v*` baisse quand `q` augmente ?** L'attaquant réussit plus souvent et perd moins de blocs par réussite, donc un paiement plus petit suffit.

**Pourquoi `theta` ne peut qu'augmenter dans la boucle de Dinkelbach ?** Chaque étape prend la meilleure stratégie pour le `theta` courant. Tant que son gain `P - theta L` est positif, `P/L` est plus grand que `theta`.

**Différence entre les deux moteurs ?** Le premier étudie une attaque qui se termine et donne un montant. Le second étudie une stratégie répétée sans fin et donne une proportion.

**À quoi sert `Lmax` ?** À avoir un nombre fini d'états. Quand une branche atteint `Lmax`, on n'a plus le droit d'attendre. Cela enlève des possibilités au mineur, donc le revenu optimal calculé ne peut qu'être plus bas.

**Pourquoi ne pas faire la moyenne des `R/D` ?** Parce que `D` vaut 0 à la plupart des étapes, et que la moyenne de rapports n'est pas le rapport des totaux.

**Comment sait-on que c'est juste ?** On retrouve les valeurs publiées dans les deux articles. Le second moteur retrouve aussi la formule de SM1, le cas `gamma = 1` et une simulation.

**Qu'est-ce qui n'est pas garanti ?** Les arrondis ne sont pas certifiés, et le second moteur n'a pas de borne d'erreur démontrée.
