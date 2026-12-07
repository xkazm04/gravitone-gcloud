"""A PRODUCTION'S SHOTS on MiniMax H3 reference mode (Ref2VA, 4-step turbo): the edit's unit is one short independent shot started from
its own keyframe, not a link of a chain (night quest 2026-11-21 on Unlatched; sibling of production-clips.py, same job-JSON shape).

One shot is one job file:
  {"take": "S03", "out": ".../S03.mp4",
   "refs": [{"file": "sheet.png", "words": "Use <Picture 1> ..."}, ...],          # 0-3 pictures, in picture order
   "refVideos": [{"file": "blockout.mp4", "words": "<Video 1> is a coarse 3D blockout ..."}],   # optional SOFT video reference (2-15 s)
   "guide": {"file": "S03-key.png"},                                               # the shot's own keyframe at frame 0 (optional)
   "guides": [{"file": "pose.png", "at": 60}],                                     # optional further anchors
   "refAudios": [{"file": "slice.wav"}],                                         # optional <Audio N> references (the track's slice; say its role in the prompt)
   "lora": "<another turbo LoRA>", "shift": [6, 3],                                # optional: LoRA choice and [video, audio] flow shift
   "loraStrength": 0.6, "sampler": "er_sde", "scheduler": "beta",                   # optional: the setting that removed the pasted second figure (docs/comfy-packs.md)
   "guideClip": {"file": "last22.mp4"},                                            # optional: a continuation's handover, the previous take's own last 5 / 22 / 39 frames (instead of "guide")
   "sound": true,                                                                  # optional: keep the sound H3 made with the picture (speech, effects); without it the file is silent
   "audio": "slice.wav",                                                           # optional: the track's slice for this shot, anchored at frame 0
   "control": "body-depth.mp4", "controlStrength": 1.0, "controlStart": 0.0, "controlEnd": 1.0,   # optional HARD control and its schedule
   "prompt": "...", "frames": 73, "width": 1280, "height": 704, "seed": 1, "steps": 4, "turbo": true}
Frames snap to H3's 17k+5 grid (73, 90, 107, 124 ...). Nothing here reads another take's pixels.

What the night measured (the log: foundry-out/production-fixture/quest-2026-11-21/LOG.md):
  - the soft video reference (a colour 3D blockout of the shot: room, camera, a mocap mannequin) gives smooth motion at the keyframe's own level;
  - the hard body-depth control at 1.0 gives smooth motion only when her body is large in frame, and always darker than the keyframe from
    frame 2 on (level it back to the take's own frame 0); below 1.0, or with no control and no video reference, H3 animates this look on twos;
  - a room plate among the picture references owns the view: give it only to the shot that IS the plate's angle;
  - round 3 (same log): written in MiniMax's structured full-reference format (subject_definitions / summary / retention_analysis /
    detailed_description / overall_soundscape / non_diegetic_music, refs given with empty "words"), with the track's slice as <Audio 1> and
    NO video reference, a take's camera stands still (background drift 0.01 px/frame) and about 60 % of takes are smooth; the rest hold
    frames whatever the sampler (4-step, 8-step, base 20 steps: same seed, same holds), so render seeds and keep the smooth ones;
  - round 4 (same log): a take CONTINUED from H3's own take (its frame at full tempo as "guide", or its last 22 frames as "guideClip") was smooth 9 times of 9;
    H3 returns a guide about 5.5 levels darker (at once after a single frame, over a second or two after a clip): grade the continuation to the kept take's room;
    a clip also hands over the previous take's camera move, so use it only after a locked-off take;
  - round 2 (same log): at a face of about 105 px the base model at 20 steps ("turbo": false) is no better than the 4-step turbo and
    costs 5.5x; takes of 192 frames came back with held frames where takes of 158 or fewer did not; a dancing face under about 85 px deforms.

Writes <out> (what H3 made, no grade) and one line to <out dir>/ledger.jsonl. Skips a shot whose file exists. Waits while ComfyUI's queue holds
another job. Holds the box out of standby while it runs.

usage: python pipeline/production-shots.py <job.json> [<job.json> ...]   (every job runs; a failure is logged and the next one starts: shots are independent)
"""
import ctypes, json, os, shutil, sys, time, urllib.request, uuid

BASE = os.environ.get("COMFY_URL", "http://127.0.0.1:8188")
OUTG = os.environ.get("COMFY_OUTPUT") or os.path.join(os.path.expanduser("~"), "ai", "ComfyUI", "ComfyUI", "output")
UNET = "minimax_h3_ref2va_pruned_int8_convrot.safetensors"
CLIP = "qwen3vl_32b_minimax_h3_int8_convrot.safetensors"
VAE = "minimax_h3_video_vae_int8_convrot.safetensors"
AVAE = "minimax_h3_audio_vae_fp32.safetensors"
LORA = "minimax_h3_ref2v_turbo_4step_v0.1_comfyui_bf16.safetensors"
CNET = "minimax_h3_fun_controlnet_union_2.0_pruned_int8_convrot.safetensors"


def keep_awake():
    if os.name != "nt": return
    k = ctypes.windll.kernel32; k.SetThreadExecutionState.restype = ctypes.c_uint; k.SetThreadExecutionState.argtypes = [ctypes.c_uint]
    k.SetThreadExecutionState(0x80000000 | 0x1 | 0x2)


def req(path, data=None, headers=None):
    with urllib.request.urlopen(urllib.request.Request(BASE + path, data=data, headers=headers or {}), timeout=120) as f: return f.read()


def upload(path, name):
    b = "----ps" + uuid.uuid4().hex
    body = (f"--{b}\r\nContent-Disposition: form-data; name=\"image\"; filename=\"{name}\"\r\nContent-Type: application/octet-stream\r\n\r\n").encode() + open(path, "rb").read() + f"\r\n--{b}\r\nContent-Disposition: form-data; name=\"overwrite\"\r\n\r\ntrue\r\n--{b}--\r\n".encode()
    return json.loads(req("/upload/image", body, {"content-type": f"multipart/form-data; boundary={b}"}))["name"]


def video(g, key, path, name):
    g[key + "v"] = {"class_type": "LoadVideo", "inputs": {"file": upload(path, name)}}
    g[key + "c"] = {"class_type": "GetVideoComponents", "inputs": {"video": [key + "v", 0]}}
    return [key + "c", 0]


def tag(j): return "ps-" + os.path.basename(os.path.dirname(j["out"])) + "-" + j["take"]


def ext(p): return os.path.splitext(p)[1]


def graph(j):
    t = tag(j); refs = j.get("refs", []); rv = j.get("refVideos", [])
    files = [r["file"] for r in refs + rv] + [x["file"] for x in ([j["guide"]] if j.get("guide") else []) + j.get("guides", [])] + ([j["control"]] if j.get("control") else []) + ([j["audio"]] if j.get("audio") else []) + [r["file"] for r in j.get("refAudios", [])] + ([j["guideClip"]["file"]] if j.get("guideClip") else [])
    for f in files:
        if not os.path.exists(f): raise RuntimeError(f"missing input {f}")
    g = {"unet": {"class_type": "UNETLoader", "inputs": {"unet_name": UNET, "weight_dtype": "default"}},
         "clip": {"class_type": "CLIPLoader", "inputs": {"clip_name": CLIP, "type": "minimax", "device": "default"}},
         "vae": {"class_type": "VAELoader", "inputs": {"vae_name": VAE}},
         "avae": {"class_type": "VAELoader", "inputs": {"vae_name": AVAE}},
         "lora": {"class_type": "LoraLoaderModelOnly", "inputs": {"model": ["unet", 0], "lora_name": j.get("lora", LORA), "strength_model": j.get("loraStrength", 1)}}}
    c = {"clip": ["clip", 0], "vae": ["vae", 0], "audio_vae": ["avae", 0], "prompt": "".join(r.get("words", "") for r in refs + rv) + j["prompt"],
         "width": j.get("width", 1280), "height": j.get("height", 704), "length": j["frames"], "ref_image_size": "match"}
    for k, r in enumerate(refs):
        g[f"r{k}"] = {"class_type": "LoadImage", "inputs": {"image": upload(r["file"], f"{t}-ref{k}{ext(r['file'])}")}}; c[f"ref_images.ref_image_{k}"] = [f"r{k}", 0]
    for k, r in enumerate(rv): c[f"ref_videos.ref_video_{k}"] = video(g, f"rv{k}", r["file"], f"{t}-rv{k}.mp4")
    for k, r in enumerate(j.get("refAudios", [])):       # <Audio N>: a standalone audio reference (the track's slice); its role is stated in the prompt
        g[f"ra{k}"] = {"class_type": "LoadAudio", "inputs": {"audio": upload(r["file"], f"{t}-ra{k}{ext(r['file'])}")}}; c[f"ref_audios.ref_audio_{k}"] = [f"ra{k}", 0]
    g["cond"] = {"class_type": "MiniMaxH3ReferenceToVideo", "inputs": c}
    pos = ["cond", 0]
    anchors = ([{"file": j["guide"]["file"], "at": 0}] if j.get("guide") else []) + j.get("guides", [])
    for k, a in enumerate(anchors):
        g[f"gi{k}"] = {"class_type": "LoadImage", "inputs": {"image": upload(a["file"], f"{t}-g{k}{ext(a['file'])}")}}
        g[f"g{k}"] = {"class_type": "MiniMaxH3AddGuide", "inputs": {"positive": pos, "latent": ["cond", 1], "frame_idx": a["at"], "vae": ["vae", 0], "image": [f"gi{k}", 0]}}
        pos = [f"g{k}", 0]
    if j.get("guideClip"):      # a continuation: the previous take's own last frames (5, 22, 39 ... of them) anchored as a clip from frame 0, so the new take inherits their velocity
        g["gc"] = {"class_type": "MiniMaxH3AddGuide", "inputs": {"positive": pos, "latent": ["cond", 1], "frame_idx": 0, "vae": ["vae", 0], "image": video(g, "gcl", j["guideClip"]["file"], f"{t}-gclip.mp4")}}
        pos = ["gc", 0]
    if j.get("audio"):      # the track's own slice anchored from frame 0: the beat is a typed input, not prose
        g["aud"] = {"class_type": "LoadAudio", "inputs": {"audio": upload(j["audio"], f"{t}-track{ext(j['audio'])}")}}
        if anchors and anchors[0]["at"] == 0: g["g0"]["inputs"].update(audio_vae=["avae", 0], audio=["aud", 0])      # one anchor: the keyframe with its soundtrack
        else:
            g["ga"] = {"class_type": "MiniMaxH3AddGuide", "inputs": {"positive": pos, "latent": ["cond", 1], "frame_idx": 0, "audio_vae": ["avae", 0], "audio": ["aud", 0]}}
            pos = ["ga", 0]
    model = ["lora", 0] if j.get("turbo", True) else ["unet", 0]      # "turbo": false = the base model without the 4-step LoRA (give it "steps": 20)
    if j.get("shift"):          # [video, audio] flow shift: 12/3 is the base model's, 6/3 the 8-step LoRA's
        g["shift"] = {"class_type": "MiniMaxH3SigmaShift", "inputs": {"model": model, "shift_video": j["shift"][0], "shift_audio": j["shift"][1]}}; model = ["shift", 0]
    if j.get("control"):
        g["mp"] = {"class_type": "ModelPatchLoader", "inputs": {"name": CNET}}
        g["cn"] = {"class_type": "MiniMaxH3FunControlNetApply", "inputs": {"model": model, "model_patch": ["mp", 0], "vae": ["vae", 0], "strength": j.get("controlStrength", 1.0),
                   "start_percent": j.get("controlStart", 0.0), "end_percent": j.get("controlEnd", 1.0), "control_video": video(g, "ctl", j["control"], f"{t}-ctrl.mp4")}}
        model = ["cn", 0]
    g["ks"] = {"class_type": "KSamplerSelect", "inputs": {"sampler_name": j.get("sampler", "res_multistep")}}
    g["sch"] = {"class_type": "BasicScheduler", "inputs": {"model": model, "scheduler": j.get("scheduler", "simple"), "steps": j.get("steps", 4), "denoise": 1}}
    g["noise"] = {"class_type": "RandomNoise", "inputs": {"noise_seed": j.get("seed", 7700)}}
    g["gd"] = {"class_type": "BasicGuider", "inputs": {"model": model, "conditioning": pos}}
    g["sam"] = {"class_type": "SamplerCustomAdvanced", "inputs": {"noise": ["noise", 0], "guider": ["gd", 0], "sampler": ["ks", 0], "sigmas": ["sch", 0], "latent_image": ["cond", 1]}}
    g["dec"] = {"class_type": "VAEDecode", "inputs": {"samples": ["sam", 0], "vae": ["vae", 0]}}
    g["cv"] = {"class_type": "CreateVideo", "inputs": {"images": ["dec", 0], "fps": 24, "bit_depth": 8, "color_space": "sRGB", "codec": "none"}}
    if j.get("sound"):
        g["adec"] = {"class_type": "VAEDecodeAudio", "inputs": {"samples": ["sam", 0], "vae": ["avae", 0]}}; g["cv"]["inputs"]["audio"] = ["adec", 0]
    g["save"] = {"class_type": "SaveVideo", "inputs": {"video": ["cv", 0], "filename_prefix": f"gravitone/{t}-out", "format": "auto", "codec": "auto"}}
    return g


def run(j, g, out):
    t = tag(j)
    while True:
        q = json.loads(req("/queue"))
        if not q["queue_running"] and not q["queue_pending"]: break
        print(time.strftime("%H:%M:%S"), "queue busy; waiting before", j["take"], flush=True); time.sleep(30)
    t0 = time.time(); r = json.loads(req("/prompt", json.dumps({"prompt": g, "client_id": t + "-" + uuid.uuid4().hex}).encode(), {"content-type": "application/json"}))
    if "prompt_id" not in r: raise RuntimeError(f"refused: {json.dumps(r)[:1200]}")
    pid = r["prompt_id"]; print(time.strftime("%H:%M:%S"), j["take"], "queued", pid, flush=True); lost = 0
    while True:
        time.sleep(10)
        try: h = json.loads(req(f"/history/{pid}")); lost = 0
        except OSError as e:        # ComfyUI can stop answering while it loads models: the job itself runs on, so a missed poll is not its failure
            lost += 1
            if lost >= 10: raise RuntimeError(f"ComfyUI gone, prompt {pid}: {e}")
            continue
        if pid not in h: continue
        st = h[pid].get("status", {})
        if st.get("status_str") == "error": raise RuntimeError(f"error: {json.dumps(st.get('messages'))[-1200:]}")
        if not st.get("completed", True) and st.get("status_str") != "success": continue
        for o in h[pid]["outputs"].values():
            for v in o.get("images", []) + o.get("videos", []):
                if v["filename"].startswith(f"{t}-out") and v["filename"].endswith(".mp4") and v.get("type") == "output":
                    shutil.copy(os.path.join(OUTG, v.get("subfolder", ""), v["filename"]), out); return round(time.time() - t0), pid
        raise RuntimeError("finished with no mp4 of " + j["take"])


def main(files):
    keep_awake()
    for jf in files:
        j = json.load(open(jf, encoding="utf8")); out = j["out"]
        os.makedirs(os.path.dirname(out), exist_ok=True)
        if os.path.exists(out): print(j["take"], "exists"); continue
        rec = {"id": j["take"], "job": os.path.abspath(jf), "frames": j["frames"], "seed": j.get("seed", 7700), "control": j.get("control"),
               "controlStrength": j.get("controlStrength"), "controlEnd": j.get("controlEnd"), "size": [j.get("width", 1280), j.get("height", 704)]}
        try:
            wall, pid = run(j, graph(j), out); rec.update(wallS=wall, promptId=pid, out=out)
        except Exception as e:
            rec.update(error=str(e)[:1200])
        rec["at"] = time.strftime("%Y-%m-%dT%H:%M:%S")
        open(os.path.join(os.path.dirname(out), "ledger.jsonl"), "a", encoding="utf8").write(json.dumps(rec) + "\n"); print(json.dumps(rec), flush=True)


if __name__ == "__main__":
    if len(sys.argv) < 2: sys.exit(__doc__)
    main(sys.argv[1:])
