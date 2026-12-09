# MV-CUTOUT-OUTLINES - the outlines a collage cover's pasted pieces are cut along, measured off the picture, for
# the compositor's cut-outs (lib/sound/mv/compositor.ts CutoutFx; the /music-video skill's cover round).
#
#   python -I pipeline/mv-cutout-outlines.py <cover.png> <spec.json> <out dir>
#
# The spec names each piece and where to look for it, in fractions of the picture (x0, y0, x1, y1):
#   { "margin": 26, "simplify": 3, "pieces": [ { "name": "violin", "seeds": [[0.44, 0.1, 0.56, 0.9]], "box": [0.37, 0, 0.61, 1] } ] }
# `seeds` are rectangles surely INSIDE the piece (they also claim a piece the colour of the paper, a blank strip);
# `box` is a rectangle the piece cannot leave, which keeps a neighbour's toner out of it.
#
# WHAT IT MEASURES. A pixel is not paper when it is toner-dark, red, or the white of a cut edge; those are closed
# into shapes, the shapes the seeds touch are the piece, and its holes are filled. Each piece is then grown by
# `margin` pixels of paper, split halfway where two pieces come closer than twice that, and simplified to 3 px.
# THE MARGIN IS THE POINT: the compositor moves a piece over the copy of itself left in the still, and the paper
# it carries is what covers that copy. A piece's swing has to stay inside it.
#
# TWO USES, TWO SPECS. Cut-outs that MOVE want the margin (26) and a coarse outline (simplify 3). A pulse that
# passes BEHIND the pieces wants the piece's own edge: margin 2, simplify 1.2 (more points, the torn edge kept).
#
# It writes outlines.json ({name: [[x, y], ...]}), outlines.txt (each outline as the flat x0, y0, x1, y1, ...
# list a look's data module takes) and overlay.jpg. LOOK AT THE OVERLAY: an outline that cuts a tape strip in two,
# or swallows a neighbour, is fixed in the spec, not in the numbers.

import json
import sys

import cv2
import numpy as np

if len(sys.argv) != 4:
    sys.exit("usage: python -I pipeline/mv-cutout-outlines.py <cover.png> <spec.json> <out dir>")
src, spec_path, out = sys.argv[1], sys.argv[2], sys.argv[3]
with open(spec_path, encoding="utf8") as fh:
    spec = json.load(fh)
margin = int(spec.get("margin", 26))
simplify = float(spec.get("simplify", 3.0))
pieces = spec["pieces"]

img = cv2.imread(src)
if img is None:
    sys.exit(f"mv-cutout-outlines: {src} is not a picture")
H, W = img.shape[:2]
lab = cv2.cvtColor(img, cv2.COLOR_BGR2LAB)
L, A = lab[..., 0].astype(int), lab[..., 1].astype(int)

ink = ((L < 135) | (A > 150) | (L > 238)).astype(np.uint8) * 255
ink = cv2.morphologyEx(ink, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3)))
closed = cv2.morphologyEx(ink, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (41, 41)))


def px(rect):
    x0, y0, x1, y1 = rect
    return int(x0 * W), int(y0 * H), int(x1 * W), int(y1 * H)


masks = []
for p in pieces:
    bx0, by0, bx1, by1 = px(p["box"])
    box = np.zeros((H, W), np.uint8)
    box[by0:by1, bx0:bx1] = 255
    m = cv2.bitwise_and(closed, box)
    for seed in p["seeds"]:
        x0, y0, x1, y1 = px(seed)
        m[y0:y1, x0:x1] = 255
    _, labels = cv2.connectedComponents(m)
    keep = np.zeros_like(m)
    for seed in p["seeds"]:
        x0, y0, x1, y1 = px(seed)
        for i in np.unique(labels[y0:y1, x0:x1]):
            if i != 0:
                keep[labels == i] = 255
    flood = keep.copy()
    cv2.floodFill(flood, np.zeros((H + 2, W + 2), np.uint8), (0, 0), 255)
    masks.append(cv2.bitwise_and(keep | cv2.bitwise_not(flood), box))

dist = [cv2.distanceTransform(cv2.bitwise_not(m), cv2.DIST_L2, 5) for m in masks]
outlines = {}
overlay = img.copy()
for i, p in enumerate(pieces):
    others = [d for j, d in enumerate(dist) if j != i]
    nearest = np.minimum.reduce(others) if others else np.full((H, W), np.inf, np.float32)
    halo = ((dist[i] <= margin) & (dist[i] <= nearest)).astype(np.uint8) * 255
    contours, _ = cv2.findContours(halo, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    if not contours:
        sys.exit(f"mv-cutout-outlines: nothing found for {p['name']}; check its seeds and box")
    c = cv2.approxPolyDP(max(contours, key=cv2.contourArea), simplify, True)
    outlines[p["name"]] = [[round(float(q[0][0]) / W, 4), round(float(q[0][1]) / H, 4)] for q in c]
    cv2.polylines(overlay, [c], True, (0, 220, 255), 3)
    inner, _ = cv2.findContours(masks[i], cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    cv2.polylines(overlay, inner, True, (255, 255, 255), 1)
    print(f"{p['name']}: {len(c)} points")

with open(f"{out}/outlines.json", "w", encoding="utf8") as fh:
    json.dump({"picture": [W, H], "margin": margin, "simplify": simplify, "outlines": outlines}, fh)
with open(f"{out}/outlines.txt", "w", encoding="utf8") as fh:
    for name, pts in outlines.items():
        flat = ", ".join(str(v) for q in pts for v in q)
        fh.write(f"// {name}\npoly: [{flat}],\n\n")
cv2.imwrite(f"{out}/overlay.jpg", cv2.resize(overlay, (1400, int(1400 * H / W))), [cv2.IMWRITE_JPEG_QUALITY, 85])
