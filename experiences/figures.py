"""Figures du rapport, à partir des CSV de resultats/. Usage : python3 experiences/figures.py"""
import csv
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.colors import ListedColormap
from matplotlib.patches import Patch

RACINE = Path(__file__).resolve().parent.parent
FIG = RACINE / "figures"
FIG.mkdir(exist_ok=True)
plt.rcParams.update({"font.size": 9, "axes.spines.top": False, "axes.spines.right": False,
                     "axes.grid": True, "grid.alpha": 0.3})
BLEU, OCRE, ROUGE = "#2a6f97", "#d18f12", "#c8553d"


def lire(nom):
    with open(RACINE / "resultats" / nom) as f:
        return list(csv.DictReader(l for l in f if not l.startswith("#")))


def colonnes(lignes, x, y):
    return [float(l[x]) for l in lignes], [float(l[y]) for l in lignes]


def sauver(fig, nom):
    fig.tight_layout()
    fig.savefig(FIG / f"{nom}.pdf", metadata={"CreationDate": None})
    fig.savefig(FIG / f"{nom}.png", dpi=160)
    plt.close(fig)


# 1. Cagnotte critique en fonction de q
courbe, points = lire("dd_courbe.csv"), lire("dd_exploration.csv")
fig, ax = plt.subplots(figsize=(5.4, 3.1))
for z, c, m in [("1", BLEU, "o"), ("3", OCRE, "s"), ("6", ROUGE, "^")]:
    ax.plot(*colonnes([l for l in courbe if l["z"] == z], "q", "v"), color=c, lw=1.3)
    ax.plot(*colonnes([l for l in points if l["z"] == z], "q", "v"), m, color=c, label=f"z = {z}")
ax.set(yscale="log", xlabel="q (part de puissance de l'attaquant)", ylabel="v* (récompenses de bloc)")
ax.legend()
sauver(fig, "dd_cagnotte")

# 2. Revenu relatif en fonction de alpha
courbe, points = lire("mo_courbe.csv"), lire("mo_exploration.csv")
fig, ax = plt.subplots(figsize=(5.4, 3.1))
ax.plot([0, 0.46], [0, 0.46], "k--", lw=1, label="minage honnête")
for g, c, m in [("0", BLEU, "o"), ("0.5", OCRE, "s"), ("1", ROUGE, "^")]:
    ax.plot(*colonnes([l for l in courbe if l["gamma"] == g], "alpha", "revenu"), color=c, lw=1.3)
    ax.plot(*colonnes([l for l in points if l["gamma"] == g], "alpha", "revenu"), m, color=c,
            label=f"γ = {g.replace('.', ',')}")
ax.set(xlabel="α (part de puissance du mineur)", ylabel="revenu relatif calculé")
ax.legend()
sauver(fig, "mo_revenu")

# 3. Cartes de politique (alpha = 0,4 et gamma = 0,5)
ACTIONS = ["adopt", "override", "match", "wait"]
COUL = [ROUGE, BLEU, "#e3a72f", "#b9c4cc"]
pol = lire("mo_politique_a0.4_g0.5.csv")
N = 11
fig, axes = plt.subplots(1, 3, figsize=(7.2, 3.2), sharey=True)
for ax, fork in zip(axes, ["irrelevant", "relevant", "active"]):
    grille = [[float("nan")] * N for _ in range(N)]
    for s in pol:
        a, h = int(s["a"]), int(s["h"])
        if s["fork"] == fork and a < N and h < N and s["atteint"] == "1":
            grille[a][h] = ACTIONS.index(s["action"])
            ax.text(h, a, s["action"][0], ha="center", va="center", fontsize=7,
                    color="white" if s["action"] in ("adopt", "override") else "black")
    ax.imshow(grille, cmap=ListedColormap(COUL), vmin=-0.5, vmax=3.5)
    ax.set(title=fork, xlabel="h", xticks=range(0, N, 2), yticks=range(0, N, 2))
    ax.grid(False)
axes[0].set_ylabel("a")
fig.legend(handles=[Patch(color=c, label=a) for a, c in zip(ACTIONS, COUL)], loc="lower center", ncol=4, frameon=False)
fig.tight_layout(rect=(0, 0.1, 1, 1))
fig.savefig(FIG / "mo_politique.pdf", metadata={"CreationDate": None})
fig.savefig(FIG / "mo_politique.png", dpi=160)
plt.close(fig)

# 4. Stabilité du revenu selon Lmax et H (écart au réglage le plus fin)
stab = lire("mo_stabilite.csv")
fig, axes = plt.subplots(1, 2, figsize=(6.6, 2.7), sharey=True)
for ax, essai in zip(axes, ["Lmax", "H"]):
    for g, c, m in [("0", BLEU, "o"), ("0.5", OCRE, "s")]:
        x, y = colonnes([l for l in stab if l["essai"] == essai and l["gamma"] == g], essai, "revenu")
        paires = [(u, abs(v - y[-1])) for u, v in zip(x[:-1], y[:-1]) if abs(v - y[-1]) > 1e-13]
        ax.plot(*zip(*paires), m + "-", color=c, label=f"γ = {g.replace('.', ',')}")
    ax.set(yscale="log", xlabel=essai)
axes[1].set_xscale("log")
axes[0].set_ylabel("écart sur le revenu")
axes[0].legend()
sauver(fig, "mo_stabilite")
print("figures écrites dans", FIG)
