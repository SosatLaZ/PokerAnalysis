"""Segmentation des montants et contrôle des symboles sur masques binaires."""
import json
import sys
from pathlib import Path
from statistics import median


def segments(rows):
    if not rows or len(rows) > 160 or not 1 <= len(rows[0]) <= 512:
        raise ValueError()
    width = len(rows[0])
    if any(len(r) != width or set(r) - {"0", "1"} for r in rows):
        raise ValueError()
    rows = [r for r in rows if "1" in r]
    h = len(rows)
    if h < 7:
        raise ValueError()
    density = [col.count("1") for col in zip(*rows)]
    spans = []
    left = None
    for x, count in enumerate(density + [0]):
        if count and left is None:
            left = x
        if not count and left is not None:
            length = x - left
            # Lorsque deux chiffres se touchent, chercher la coupure de
            # moindre densité autour de chaque frontière typographique.
            n = 1 if length <= h*1.03 else max(2, round(length / (h*.76)))
            if n > 8:
                raise ValueError()
            edges = [left]
            for i in range(1, n):
                mid = left + i*length/n
                candidates = range(max(left+1, round(mid-h*.14)), min(x, round(mid+h*.14)+1))
                def cost(p):
                    bridges = sum(row[p-1:p+1] == "11" for row in rows)
                    return bridges*2 + min(density[p-1], density[p]) + abs(mid-p)
                edges.append(min(candidates, key=cost))
            edges.append(x)
            spans.extend(zip(edges, edges[1:]))
            left = None
    if not 1 <= len(spans) <= 8 or any(not h*.24 <= b-a <= h*1.04 for a,b in spans):
        raise ValueError()
    return spans


# Largeur moyenne sur douze bandes de haut en bas (masque 20 x 24).
# Les symboles sont déjà séparés et redressés par le lecteur de contours.
# Selon la police, les lobes du trèfle sont plus ou moins hauts et les
# bords du carreau sont droits ou incurvés. Comparer les familles et non
# deux variantes d'une même famille lors du contrôle de la marge.
PROFILS = {
    'c': [(5, 9, 10, 10, 9, 14, 18, 20, 19, 16, 10, 4),
          (6, 10, 10, 12, 18, 19, 19, 17, 9, 5, 8, 8)],
    's': [(3, 6, 9, 14, 16, 18, 19, 20, 17, 8, 5, 6),
          (2, 5, 8, 16, 18, 19, 20, 20, 18, 8, 7, 7)],
    'h': [(8, 16, 19, 20, 19, 18, 16, 13, 11, 8, 5, 2)],
    'd': [(2, 5, 8, 11, 14, 18, 18, 14, 11, 8, 5, 2),
          (4, 6, 8, 12, 17, 19, 19, 17, 13, 10, 6, 4)],
}


def charger_profils():
    chemin = Path(__file__).with_name('profils.json')
    if not chemin.is_file():
        return
    profils = json.loads(chemin.read_text(encoding='utf-8'))
    for signe, variante in profils.items():
        if signe in PROFILS and len(variante) == 12 and all(0 <= n <= 20 for n in variante):
            PROFILS[signe].append(variante)


charger_profils()


def famille(mask):
    if not isinstance(mask, str) or len(mask) != 480 or set(mask) - {'0', '1'}:
        return None
    lignes = [mask[i:i+40].count('1') / 2 for i in range(0, 480, 40)]
    # Un rectangle rogné ou un chiffre asymétrique ne constitue pas un signe.
    gauche = sum(mask[i:i+10].count('1') for i in range(0, 480, 20))
    if abs(2*gauche-mask.count('1')) > 58:
        return None
    def distance(profil):
        return sum(abs(a-b) for a, b in zip(lignes, profil))

    scores = sorted((min(map(distance, variantes)), nom) for nom, variantes in PROFILS.items())
    if scores[0][0] > 28 or scores[1][0] - scores[0][0] < 6:
        return None
    return scores[0][1]


def confirmer(groupe):
    if not isinstance(groupe, list) or not 1 <= len(groupe) <= 8:
        return None
    votes = [s for mask in groupe if (s := famille(mask))]
    return votes[0] if len(votes) >= 3 and len(set(votes)) == 1 else None


def analyse(request):
    masks = request["masks"]
    if request.get('type') == 'symboles':
        if not isinstance(masks, list) or not 1 <= len(masks) <= 7:
            raise ValueError()
        return {'id': request.get('id'), 'symboles': [confirmer(g) for g in masks]}
    if not 1 <= len(masks) <= 8:
        raise ValueError()
    cuts = []
    for mask in masks:
        try:
            cuts.append(segments(mask))
        except ValueError:
            cuts.append([])
    valid = [len(c) for c in cuts if c]
    return {"id": request.get("id"), "cuts": cuts, "count": int(median(valid)) if valid else 0}


if __name__ == "__main__":
    for line in sys.stdin:
        try:
            result = analyse(json.loads(line))
        except (ValueError, KeyError, TypeError, IndexError):
            result = {"cuts": [], "count": 0}
        print(json.dumps(result), flush=True)
