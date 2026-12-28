"""Calibrer quatre prototypes depuis une liste JSON de [famille, masque 20x24]."""
import json
import sys
from pathlib import Path
from statistics import median


def ajuster(exemples):
    groupes = {s: set() for s in "cdhs"}
    for famille, masque in exemples:
        if famille not in groupes or len(masque) != 480 or set(masque) - {"0", "1"}:
            raise ValueError("Échantillon invalide")
        groupes[famille].add(masque)
    if min(map(len, groupes.values())) < 12:
        raise ValueError("Il faut au moins douze masques différents par famille")
    # La médiane minimise la somme des distances absolues, qui est aussi
    # la métrique utilisée en production. Pas de pixels ou de noms exportés.
    return {f: [median([m[i:i+40].count("1") / 2 for m in g]) for i in range(0, 480, 40)]
            for f, g in groupes.items()}


if __name__ == "__main__":
    donnees = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    Path(sys.argv[2]).write_text(json.dumps(ajuster(donnees)) + "\n", encoding="utf-8")
