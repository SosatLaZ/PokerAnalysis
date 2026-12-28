"""Contrôle des montants par segmentation géométrique de plusieurs masques."""
import json
import sys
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


def analyse(request):
    masks = request["masks"]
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
