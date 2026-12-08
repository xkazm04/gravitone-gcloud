# ComfyUI packs for local video: the catalogue

No pack solves every video idea. This file keeps track of the ComfyUI node packs and steering files
the local video work has installed or looked at: what each one controls, what it needs, what it
costs, and what happened when it was tried here. Add a row when a pack is installed or ruled out,
and fill `tried here` only with what was measured or judged by the operator, with the date.

A pack lives in the render box's ComfyUI `custom_nodes/` folder, never in this repository: the two
below are GPL-3.0 and AGPL-3.0, and none of their code is copied here. Installing or updating one
needs a ComfyUI restart, which a session does only with the operator's say.

## Installed

| pack | source | licence | pinned | installed | controls | needs |
| --- | --- | --- | --- | --- | --- | --- |
| ComfyUI core H3 nodes | Comfy-Org/ComfyUI 0.42.1 | GPL-3.0 | 0.42.1 | before 2026-11 | reference-to-video, first/last frame, guides, sigma shift | H3 model, turbo LoRAs (ref2v 4-step and 8-step, fl2v 8-step) |
| ComfyUI-Dials | github.com/matlowai/ComfyUI-Dials | AGPL-3.0 | a0a8a8f (2026-11-17) | 2026-11-25 | a signed strength slider for one quality (motion, mood, camera, look), computed from two opposite prompts in about a minute; strength can follow a curve over the clip's time | nothing extra; dial files in `models/loras/dials/`; de-rope needs ComfyUI-MAINodes (not installed) |
| Geiru Context Suite | github.com/roycho87/geiru_context_suite | GPL-3.0 | d7da1cd (2026-11-25) | 2026-11-25 | long chains without the look falling apart: latent handover between links, the first clean frame held in every link (keystone), attention bias on the lighting blocks, one long render in overlapping windows | a save/load latent pack (H3-Motion-Context or its MultiRef fork, one of the two); clip lengths that are multiples of 3 on the 17n+5 grid (141, 192, 243, 294, 345, 396) |
| ComfyUI-H3-Motion-Context | github.com/NikoDemon80/ComfyUI-H3-Motion-Context | GPL-3.0 | 518c083 (2026-10-17) | 2026-11-25 | saves and loads H3's video+audio latent between runs (core Save/Load Latent stores one tensor and cannot), motion context, seam probe, join match | nothing extra; chosen over seitanism's MultiRef fork, which rewrites core code at import (exec) and calls subprocess |
| JLC-Flux2-ControlNet | (installed earlier) | - | - | before 2026-11 | Flux 2 control; not used for video | - |
| Comfyui_Minimax_h3_latent_Upscaler | github.com/LBH-123-AI/Comfyui_Minimax_h3_latent_Upscaler | MIT | f34cadb (2026-11-10) | 2026-11-26 | upscales an H3 video latent (24 channels) in latent space, 2D (any scale, sharpness tiers 1-6) or 3D (trained 2x/2.25x/2.5x/4x), before a refine pass at the larger size | models in `models/latent_upscale_models/`: minimax_h3_latent_upscaler_2d_conv_v1_fp16 and _3d_conv_v1_fp16 (huggingface LBH-123-AI/Minimax_h3_latent_Upscaler, Apache-2.0); the refine uses the LoRA minimax_h3_open_regenerate_2k_refiner_rank_16_bf16 (huggingface Kijai/MiniMax-H3-experimental) |

## What each is for, by the fault it answers

| fault seen in our renders | pack and control | tried here |
| --- | --- | --- |
| movement does not follow the song's sections (dance in calm parts, rise misses the refrain) | Dials: `h3_motion` with a clip-time curve | 2026-11-25, numbers only, one seed: words alone started the dance 2.5 s early (after/before x1.2); words + motion -0.5 before the refrain and +1.0 after gave x3.6 with the jump in the refrain's half-second, room held. Constant -1 calms her to a third with the room intact. Positive strength alone also moves the camera (+0.5 a push-in and back; strength 1 swings into an invented room). A rack row at 0 renders pixel-identical to no rack. Curves under reference pictures need all steps (about 1.7x render time). 2026-11-26, operator-judged: rejected. The curve: "After is too active and deforms the character"; constant -1: "No dial is better variant"; +0.5 and strength 1: "both too buggy, more motion more buggs we do". Not used for this film. |
| the camera pushes in on a seated figure; she mouths the vocal | Dials: a custom dial per fault (prompt pair) | 2026-11-25, numbers only, one seed: a distance dial from three pairs over six subjects (agreement 0.82) at -1 removed the push-in on a backward camera move (face 29-38 px against 36-124 px); +1 tripled it (429 px). At -0.5 beside motion +0.5 it kept the camera as without dials while the dance stayed larger. Holding it (rack hold row) stopped the push-in but not a pan. The mouthing fault is untried. 2026-11-26, operator-judged: rejected. Camera dial at -1 on the entrance: "L01 take 1 is better"; motion +0.5 with the camera dial at -0.5: "motion deforms too much the character". Not used for this film. |
| the look hardens and darkens along a chain | Geiru Keystone + Keystone Attention (balance 20, lighting blocks) | 2026-11-25, numbers only, one six-link chain each way: with keystone and attention, level 35-39 and no ghosting; sharpness rose 91 -> 119-143 by the end. Our handover on the same seeds ghosted the character sheet over the picture in link 4 and fell to sharpness 35-53. 2026-11-26, operator-judged: rejected. "Our handover is better" (and the test itself was wrong for the song: "in both scenes the character should not dance as it is time between refrains"). Not used for this film. |
| joins lag and need re-timing | Geiru Context: head_frames 39, drop_last 17; cut inside the 22 identical frames | 2026-11-25, numbers only: held head frames match the previous link's at 44-47 dB PSNR (re-decoded latents, not bit-exact); the room held at 0 px at all six link ends. Joins not yet judged at speed. Needs the H3-Motion-Context pack for latents between runs. 2026-11-26, operator-judged: rejected with the chain above ("Our handover is better"). |
| many joins in one passage | Geiru Hybrid Windows + Window Director: one render, window by window | not yet |
| her face deforms and loses precision in a wide frame (face 39-45 px at 1280x704) | core H3 + SAM-free tracked crop: her box found by a face detector, scaled so her face is about 90-130 px, re-sampled from sigma 0.5 with the refiner LoRA and her reference sheet, pasted back under a BiRefNet mask (core RemoveBackground), levels matched | 2026-11-26, numbers only, two passages: face-recognition similarity to her sheet 0.32 -> 0.45 and 0.44 -> 0.49, face steadier frame to frame (0.89-0.99), room outside her unchanged (2 of 255), face smoother; 16.5 min per 8 s. 2026-11-29, operator-judged: on a dance (chorus 2) kept at face 101 px, at face 130 px (larger crop) and at strength 0.35; on a walk (verse 2) the close view rejected at 0.5 and at 0.35 ("low quality character, blurry"), the same at real size kept. Refined film sections: the opening and chorus 1 kept; the others rejected for faults in the renders underneath (a vibrating bed, a self-moving chair, a lighter room, her far at the door), not for the refine. |
| the same, whole frame | Comfyui_Minimax_h3_latent_Upscaler 2D at 2x (2560x1408) + the refiner LoRA, sigmas 0.7, 0.494, 0 | 2026-11-26: stopped; on this box (64 GB unified) the first of two steps did not finish in 30 min for 8 s. Too slow for a full film at 2x; 1.5x queued. |
| plain video super-resolution | RelayVSR (huggingface Comfy-Org/RelayVSR) | 2026-11-26: not tried; needs core nodes (RelayVSRConditioning, VSRDecode) newer than ComfyUI 0.42.1. |
| a second figure pasted from the character sheet (the ghost) | core only: the 4-step turbo ref2v LoRA at strength 0.6, 6 steps, sampler er_sde, scheduler beta | 2026-11-27/28, lab `foundry-out/production-fixture/lab-2026-11-27`, stills and face counts only: no ghost in any take on this setting (about 90 takes), against 2-3 of 6 seeds of one shot on the 4-step default. 82-87 s GPU per second of footage at 1280x704 (default about 60). Scheduler beta alone, the 8-step LoRA and 960x544 did not remove it. |
| a new framing (hands, a close-up, a medium shot) invents a room or pastes a giant object over the wide room picture | core only: a frame of a kept take, or a 2x-4x crop of one scaled back to 1280x704, as the shot's first frame (`guide`) and as Picture 2 | 2026-11-28, same lab, stills only: 12 of 13 such shots held room and framing (typing, reading, hands, cup, eyes, monitor, two medium shots cut from wides, one chained from a take's last frame); an 8x crop held but stayed dark and soft; one 5.3x lamp crop opened on an invented room. The same shots from the sheet plus a wide room picture failed 4 of 4. |
| her face deforms in a wide frame, second recipe | core H3 + the tracked crop above, but: turbo LoRA 0.6, er_sde, sigmas 0.7, 0.6532, 0.5936, 0.5153, 0.4078, 0.2507, 0, the sheet as the only picture, face scaled to about 100 px | 2026-11-27/28, same lab, numbers and stills: SFace median 0.31-0.42 before, 0.48-0.59 after on five upright faces of 33-45 px; no gain at 30 px or less or lying down (0.12 -> 0.06, 0.21 -> 0.22). The refiner-LoRA recipe above moved identity by 0.01 on the same takes. Sharpness inside the crop falls 30-50 %. 111-119 s GPU per second. Not judged at speed. |
| walking looks wrong on the turbo LoRA (a reference video's advice: base model, 20 steps) | core only: `turbo` off, 20 steps | 2026-11-28, one pair, same seed and first frame, stills only: the same shot, identity 0.24 against 0.30 on the 0.6/6-step setting, 1707 s against 562 s. Motion at speed not judged. |
| shots are static: nothing happens but a zoom | core only: drop the 'slow and of small amplitude' sentence, write the action per shot with 'loose, clear and rhythmic, every move landing on a beat'; 4 steps, LoRA 0.6 | 2026-11-28/29: the written action in 5 of 5, then a usable take in 27 of 28 film slots within two seeds; operator: activity adopt, gestures to be toned down in places |
| the camera should live without a zoom | core only: handheld wording on a medium framing; never an arc, pan or pull-back from a single start frame | 2026-11-28/29: handheld held 10 of 12 on medium, drifted into an invented room 5 of 8 on close-ups (locked retakes held 4 of 4); arc, pan and pull-back invented the room 3 of 3; operator: handheld adopt, the moves drop |
| she should sing | core only: own-frame close-up, the song slice as `<Audio 1>`, 'she sings the words of <Audio 1>'; slice cut 0.25 s before the slot when the cut drops six head frames | 2026-11-27 to 29: the mouth works in 16 of 16 sung takes on frames; operator: chorus 'synced and well done', sung film preferred; place sung shots only on lyric times |

## Known, not installed

| pack | source | why it is on the list |
| --- | --- | --- |
| ComfyUI-MAINodes | github.com/matlowai/ComfyUI-MAINodes | de-rope (cleans smear at high motion); Dials' examples use it |
| ComfyUI-H3-Motion-Context-MultiRef | github.com/seitanism | the same node names as NikoDemon80's pack (install one, not both); not installed: patches core code with exec |
| ComfyUI-H3-Prompt-IDE | github.com/ethanfel/ComfyUI-H3-Prompt-IDE | prompt node the Geiru example workflows use; our graphs are built by script and do not need it |
| ComfyUI-KJNodes | github.com/kijai/ComfyUI-KJNodes | memory and attention helpers the example workflows use |

## Combining packs

Dials stack with LoRAs and with each other. Geiru's nodes sit on the model line in this order:
Context, Context Noise, (Anchoring), Keystone, (Late Lock), sampler, with Keystone Attention last
before the guider. Record here any combination that was rendered and what it did; a combination
that was only read about does not go in the `tried here` column.

## Where the leads came from

- The two tutorials the operator pointed to on 2026-11-25 (channel AI Ninja: "ComfyUI Dial" and
  "Fix Video Degradation & Darkness in Long Minimax H3 Chains"), and the two repositories' own
  READMEs. Same channel, not yet read: multi-keyframes and video extension, the context loop, the
  attention and memory nodes, the Pi-H3 turbo.
