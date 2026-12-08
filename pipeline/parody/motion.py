"""A ROBOT SHOT ON A FILM SHOT'S MOTION (spark parody-deviation, 2026-12-06): the film gives the performance, timing and camera; every
surface, figure and sound is ours. Four ways of handing that motion to local H3 are rendered side by side and judged.

  python pipeline/parody/motion.py prep  [--only id,id]     # src/<file>.mp4 -> <shot>/{grey,depth}.mp4 and plate.png, and queue.json
  npx tsx pipeline/scout-codex.mts --queue <out>/queue.json --out <out>/starts --workers 3      # the robot start frames, on the seat
  python pipeline/parody/motion.py jobs  [--only id,id] [--recipes R1,R2] [--seeds 1]           # job files for production-shots.py
  python pipeline/production-shots.py <job.json> ...
  python pipeline/parody/motion.py page                     # <out>/verdict.html: the takes on disk beside the film's motion, played in step

A SCENE is several shots of one place: --set <name> reads scene-<name>.json and writes foundry-out/parody-trailers/scene-<name>/.
Its rooms are drawn empty first, every start frame attaches the room of its own angle, and a shot with a "say" keeps H3's sound:
  python pipeline/parody/motion.py rooms --set what         # rooms.json for scout-codex.mts, --out <out>/rooms; then prep, jobs as above

THE SOURCE IS TRANSIENT. The clip itself is never a model input: H3 sees it grey and blurred past any face, or as depth. Its sound is
dropped at the cut. src/ and the plates are deleted after the verdicts; only motion-shots.json (which second of which clip) is tracked.

DEPTH IS STEADIED. MoGe scales every frame by itself, so a still wall pulses. Each frame is fitted (gain and offset, outliers dropped)
to the steadied frame before it, then the whole clip gets one range. The gain is a ratio of spreads, not a least-squares slope: a slope
is always a little under 1 on noisy pixels, and over 107 frames that faded the figures to half their brightness.

R0 start frame and words | R1 grey clip, soft reference | R2 depth, soft reference | R3 depth, hard control
"""
import importlib.util, json, os, shutil, subprocess, sys, time, uuid

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
PT = os.path.join(ROOT, "foundry-out", "parody-trailers")
SRC = os.path.join(PT, "motion-1", "src")
SET = sys.argv[sys.argv.index("--set") + 1] if "--set" in sys.argv else None
OUT = os.path.join(PT, f"scene-{SET}" if SET else "motion-1")
SHOTS = os.path.join(HERE, f"scene-{SET}.json" if SET else "motion-shots.json")
W, H = 1280, 704
RECIPES = {"R0": "No clip, words only", "R1": "Blurred clip, loose guide", "R2": "Depth, loose guide", "R3": "Depth, strict control"}
MOGE = "moge_2_vitl_normal_fp16.safetensors"

spec = importlib.util.spec_from_file_location("shots", os.path.join(HERE, "..", "production-shots.py"))
ps = importlib.util.module_from_spec(spec); spec.loader.exec_module(ps)


def load(p): return json.load(open(p, encoding="utf8"))


def save(p, v):
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, "w", encoding="utf8") as f: json.dump(v, f, indent=1)


def arg(name, fallback=None): return sys.argv[sys.argv.index("--" + name) + 1] if "--" + name in sys.argv else fallback


def ff(*a, **k): return subprocess.run(["ffmpeg", "-v", "error", "-y", *a], check=True, **k)


def count(p):
    return int(subprocess.run(["ffprobe", "-v", "error", "-count_frames", "-select_streams", "v", "-show_entries", "stream=nb_read_frames", "-of", "csv=p=0", p],
                              check=True, capture_output=True, text=True).stdout.strip().strip(","))


def cut(s, to):
    """The film shot at 24 fps and H3's size, silent. A range that holds a cut is refused: H3 would copy the cut as a jump."""
    w, h, x, y = s["crop"]
    ff("-ss", str(s["start"]), "-i", os.path.join(SRC, s["src"] + ".mp4"), "-an", "-vf", f"crop={w}:{h}:{x}:{y},fps=24,scale={W}:{H}:flags=lanczos,setsar=1",
       "-frames:v", str(s["frames"]), "-c:v", "libx264", "-crf", "12", "-pix_fmt", "yuv420p", to)
    if count(to) != s["frames"]: raise RuntimeError(f"{s['id']}: {count(to)} frames, wanted {s['frames']}")
    cuts = subprocess.run(["ffmpeg", "-hide_banner", "-i", to, "-vf", "select='gt(scene,0.22)',showinfo", "-f", "null", "-"], capture_output=True, text=True, errors="replace").stderr.count("pts_time:")
    if cuts: raise RuntimeError(f"{s['id']}: {cuts} cut(s) inside the range")


def moge(clip, tag, to):
    """Raw per-frame depth from the running ComfyUI. Waits for an idle queue, as production-shots does."""
    g = {}
    img = ps.video(g, "in", clip, f"{tag}.mp4")
    g["m"] = {"class_type": "LoadMoGeModel", "inputs": {"model_name": MOGE}}
    g["i"] = {"class_type": "MoGeInference", "inputs": {"moge_model": ["m", 0], "image": img, "resolution_level": 7, "fov_x_degrees": 0.0, "batch_size": 4, "force_projection": True, "apply_mask": True, "refine_steps": 0}}
    g["r"] = {"class_type": "MoGeRender", "inputs": {"moge_geometry": ["i", 0], "output": "depth"}}
    g["cv"] = {"class_type": "CreateVideo", "inputs": {"images": ["r", 0], "fps": 24, "bit_depth": 8, "color_space": "sRGB", "codec": "none"}}
    g["save"] = {"class_type": "SaveVideo", "inputs": {"video": ["cv", 0], "filename_prefix": f"gravitone/{tag}-out", "format": "auto", "codec": "auto"}}
    while True:
        q = json.loads(ps.req("/queue"))
        if not q["queue_running"] and not q["queue_pending"]: break
        time.sleep(15)
    r = json.loads(ps.req("/prompt", json.dumps({"prompt": g, "client_id": uuid.uuid4().hex}).encode(), {"content-type": "application/json"}))
    while True:
        time.sleep(3); h = json.loads(ps.req(f"/history/{r['prompt_id']}")).get(r["prompt_id"])
        if h is None: continue
        if h["status"].get("status_str") == "error": raise RuntimeError(json.dumps(h["status"]["messages"])[-1200:])
        v = next(v for o in h["outputs"].values() for v in o.get("images", []) + o.get("videos", []) if v["filename"].endswith(".mp4") and v.get("type") == "output")
        shutil.copy(os.path.join(ps.OUTG, v.get("subfolder", ""), v["filename"]), to); return


def steady(raw, to):
    b = subprocess.run(["ffmpeg", "-v", "error", "-i", raw, "-f", "rawvideo", "-pix_fmt", "gray", "-"], check=True, capture_output=True).stdout
    a = np.frombuffer(b, np.uint8).reshape(-1, H, W).astype(np.float32)
    out, before = [a[0]], []
    for f in a[1:]:
        x, y = f[::8, ::8].ravel(), out[-1][::8, ::8].ravel(); keep = np.ones(x.size, bool); gain, off = 1.0, 0.0
        for _ in range(4):      # a moving figure is the outlier: the fit is on what stands still
            gain = y[keep].std() / max(x[keep].std(), 1e-3); off = y[keep].mean() - gain * x[keep].mean(); e = np.abs(x * gain + off - y); keep = e <= max(2.0, np.percentile(e, 70))
        before.append(float(np.median(np.abs(x - y)))); out.append(f * gain + off)
    o = np.stack(out); lo, hi = np.percentile(o[:, ::8, ::8], [0.5, 99.5]); o = np.clip((o - lo) / max(hi - lo, 1) * 255, 0, 255).astype(np.uint8)
    ff("-f", "rawvideo", "-pix_fmt", "gray", "-s", f"{W}x{H}", "-r", "24", "-i", "-", "-c:v", "libx264", "-crf", "10", "-pix_fmt", "yuv420p", to, input=o.tobytes())
    after = float(np.mean([np.median(np.abs(p[::8, ::8].astype(float) - q[::8, ::8])) for p, q in zip(o, o[1:])]))
    return {"pulseBefore": round(float(np.mean(before)), 2), "pulseAfter": round(after, 2)}


def cast(s):
    """The operator's picked casting image of each robot in the shot."""
    films = load(os.path.join(HERE, "roster.json"))["films"]; picks = load(arg("verdicts", os.path.expanduser("~/Downloads/casting-verdicts.json")))["verdicts"]
    n = next(i for i, f in enumerate(films) if f["id"] == s["film"]); res = []
    for w in s["who"]:
        c = next(c for c in films[n]["characters"] if c["id"] == w); p = os.path.join(PT, "casting-1", f"t{n + 1}", f"{s['film']}-{w}", picks[f"{s['film']}-{w}"]["pick"] + ".png")
        if not os.path.exists(p): raise RuntimeError(f"no casting image {p}")
        res.append((c["role"], p))
    return res, films[n]


def room(s): return os.path.join(OUT, "rooms", "t1", "room", s["room"] + ".png") if s.get("room") else None


def rooms(_):
    """The empty set from each camera side. The first one comes from a kept picture; the others are chained to the first."""
    sh = load(SHOTS); frames = [{"name": n, "prompt": r["prompt"], "refs": [os.path.join(PT, p) for p in r.get("refs", [])], "chain": i > 0} for i, (n, r) in enumerate(sh["rooms"].items())]
    save(os.path.join(OUT, "rooms.json"), [{"id": "room", "tier": 1, "title": "room", "frames": frames}]); print(len(frames), "rooms")


def prep(shots):
    sh = load(os.path.join(HERE, "shots.json")); items = []
    for s in shots:
        d = os.path.join(OUT, s["id"]); os.makedirs(d, exist_ok=True); clip, grey, depth, plate = (os.path.join(d, n) for n in ("clip.mp4", "grey.mp4", "depth.mp4", "plate.png"))
        cut(s, clip)
        ff("-i", clip, "-vf", "format=gray,gblur=sigma=9,format=yuv420p", "-c:v", "libx264", "-crf", "12", grey)
        ff("-i", grey, "-frames:v", "1", plate)
        if not os.path.exists(depth):
            raw = os.path.join(d, "depth-raw.mp4"); moge(clip, f"pm-{s['id']}", raw); print(s["id"], "depth", steady(raw, depth), flush=True)
        who, film = cast(s); look = s.get("look") or next(f for f in sh["films"] if f["id"] == s["film"])["look"]
        lead = " ".join(f"Image {i + 1} is {r}: take only this character's build, materials, paint, costume and face design from it, never its pose, backdrop or framing." for i, (r, _) in enumerate(who))
        place = room(s)
        if place:
            if not os.path.exists(place): raise RuntimeError(f"{s['id']}: draw the rooms first, no {place}")
            lead += f" Image {len(who) + 1} is this film's set, empty, from this side: build the background from its walls, furniture, colours and light, so this frame cuts together with the others; its camera is not this frame's camera."
        items.append({"id": s["id"], "tier": 1, "title": s["id"], "frames": [{"name": v, "refs": [p for _, p in who] + ([place] if place else []) + [plate],
                      "prompt": f"{lead} {sh['plate']} {sh['frame'].replace('Keep the key figure and action inside the centre third of the frame, so a 9:16 vertical crop holds the shot. ', '')} This is {film['trailer']}. {look} {s['scene']} Every figure is a robot; no human skin, hair or faces."} for v in ("v1", "v2")]})
    save(os.path.join(OUT, "queue.json"), items); print(len(items), "shots prepared")


def job(s, recipe, seed, start):
    d = os.path.join(OUT, s["id"]); who, _ = cast(s); look = s.get("look") or next(f for f in load(os.path.join(HERE, "shots.json"))["films"] if f["id"] == s["film"])["look"]
    j = {"take": f"{s['id']}-{recipe}-{seed}", "out": os.path.join(OUT, "takes", f"{s['id']}-{recipe}-{seed}.mp4"),
         "refs": [{"file": p, "words": f"<Picture {i + 1}> is {r}, a robot: keep its build, materials, paint and face design. "} for i, (r, p) in enumerate(who)],
         "guide": {"file": start}, "frames": s["frames"], "width": W, "height": H, "seed": seed, "steps": 4, "loraStrength": 0.6, "sampler": "er_sde", "scheduler": "beta",
         "prompt": f"{look} Photoreal practical animatronic robots on a real set. {s['scene']} {s['action']} One continuous shot. Every figure is a robot. {s.get('say', 'No music, no speech.')}"}
    if s.get("say"): j["sound"] = True
    src = {"R1": "grey", "R2": "depth"}.get(recipe)
    if src:
        kind = {"grey": "a blurred grey recording", "depth": "a depth map recording, near is bright,"}[src]
        j["refVideos"] = [{"file": os.path.join(d, src + ".mp4"), "words": f"<Video 1> is {kind} of this same shot: follow its body movement, timing and camera movement exactly, and take nothing of its look. "}]
    if recipe == "R3": j.update(control=os.path.join(d, "depth.mp4"), controlStrength=1.0)
    return j


def jobs(shots):
    for s in shots:
        src = os.path.join(OUT, "starts", "t1", s["id"], s.get("pick", arg("pick", "v1")) + ".png"); start = os.path.join(OUT, s["id"], "start.png")
        ff("-i", src, "-vf", f"scale={W}:{H}:force_original_aspect_ratio=increase:flags=lanczos,crop={W}:{H}", "-frames:v", "1", start)
        for r in arg("recipes", ",".join(RECIPES)).split(","):
            if r not in RECIPES: sys.exit(f"unknown recipe {r}")
            for k in arg("seeds", "1,2").split(","):
                p = os.path.join(OUT, "jobs", f"{s['id']}-{r}-{k}.json"); save(p, job(s, r, int(k), start)); print(p)


def page(shots):
    res = []
    for s in shots:
        takes = [{"id": f"{s['id']}-{r}-{k}", "name": n, "seed": k, "src": f"takes/{s['id']}-{r}-{k}.mp4"} for k in (1, 2, 3) for r, n in RECIPES.items()]
        takes = [t for t in takes if os.path.exists(os.path.join(OUT, t["src"]))]
        if takes: res.append({"id": s["id"], "title": next(f["real"] for f in load(os.path.join(HERE, "roster.json"))["films"] if f["id"] == s["film"]), "frames": s["frames"], "plate": f"{s['id']}/grey.mp4", "takes": takes})
    with open(os.path.join(HERE, "motion.template.html"), encoding="utf8") as f: html = f.read()
    to = os.path.join(OUT, "verdict.html")
    with open(to, "w", encoding="utf8") as f: f.write(html.replace("/*SHOTS*/[]", json.dumps(res).replace("<", "\\u003c")))
    print(to, sum(len(s["takes"]) for s in res), "takes")


if __name__ == "__main__":
    only = arg("only"); shots = [s for s in load(SHOTS)["shots"] if not only or s["id"] in only.split(",")]
    verb = {"rooms": rooms, "prep": prep, "jobs": jobs, "page": page}.get(sys.argv[1] if len(sys.argv) > 1 else "")
    if verb is None or not shots: sys.exit(__doc__)
    verb(shots)
