# Project plan

## Goal

A digital artwork for an MSDA application due **December 15, 2026**, experienced
asynchronously as a website and a film. One fixed sculpture, two lights, one word in
Swahili and one in English. Physical fabrication is out of scope.

## Hardware and software report

Inspected December 1, 2026.

| Item | Found |
|---|---|
| Machine | Alienware Aurora Ryzen Edition R14, managed, no administrator rights |
| OS | Windows 11 Enterprise 10.0.26200 |
| CPU | AMD Ryzen 9 5900, 12 cores / 24 threads |
| RAM | 31.9 GB (20.1 GB free when inspected) |
| GPU | NVIDIA GeForce RTX 3080 Ti, 12,288 MiB, driver 610.60 |
| Disk | C: about 257 GB free, D: about 931 GB free |
| Git | 2.56.1 installed, but not on the PowerShell PATH |
| Python | None usable (Store stub and vendor-embedded copies only) |
| Blender, Node.js LTS, FFmpeg | Not installed |

Portable copies were placed in the untracked `.tools/` folder after checking published
hashes: CPython 3.11.9 (NuGet, python.org build) and Blender 4.5.17 LTS.

### Cycles device verification

Synthetic cube scene, 1280 x 720, 1024 samples, no denoising or adaptive sampling,
second of two renders. Raw data: [device_check_2026-12-01.json](device_check_2026-12-01.json).

| Backend | Seconds | Mean / peak GPU load | Device used |
|---|---|---|---|
| OptiX | 11.52 | 79.7% / 95% | RTX 3080 Ti |
| CUDA | 12.78 | 80.6% / 96% | RTX 3080 Ti |
| CPU | 139.89 | 11.8% / 61% | Ryzen 9 5900 |

The CPU row shows background desktop load, not rendering. **Use OptiX.** This scene is
not representative of the final gallery, so it must not be used to estimate film time.

## Milestones

- [x] Phase 0: inspection, scaffold, documentation, scripts
- [x] Phase 1: masks, coordinate conventions, orientation tests
- [x] Proof of concept: hull, projections and metrics on synthetic shapes and words
- [ ] **Review checkpoint 1 (current)**
- [ ] Dec 2-3: sparse variant, exposed-face mesh export
- [ ] Dec 4-6: first sculpture, Blender shadow validation
- [ ] Dec 7-9: more artworks, scene development, render benchmarks
- [ ] Dec 10-12: web gallery, film renders, editing
- [ ] Dec 13-14: polish, technical report, deployment, final checks
- [ ] Dec 15: submission buffer only

Priority 0 is one verified sculpture, real shadows both ways, a reproducible engine, an
accessible website and a polished film. Stretch goals are cut before any of these.

## Risk register

| Risk | Effect | Response |
|---|---|---|
| Lab machine is wiped or reassigned; nothing is pushed | Total loss | Authorize pushing to the remote; keep a second copy |
| Maximal hull looks like a dense slab, not a sculpture | Weak artwork | Build the sparse variant next and art-direct it before Blender polish |
| Word pairs are wide and shallow (UHURU / FREEDOM is 3.7 x 5.0 x 0.66 m at 5 mm) | Awkward framing | Test tall framing and wall distances early; UPENDO / LOVE is the most balanced |
| Maximal hull has 22-38 million voxels | Heavy meshes for the web | Sparse variant, face merging, measured triangle budgets |
| Hairline M slits are 1-2 voxels wide | Slits blur shut in shadow | Check rendered shadows; choose another typeface if needed |
| Grid IoU is mistaken for shadow quality | Misleading claim | Mesh and rendered metrics stay separate, and null until measured |
| Node and FFmpeg are missing | Blocks the website and video | Portable copies before Dec 10 |
| Film render time is unknown | Missed deadline | Benchmark representative frames by Dec 9; shorter cut as fallback |
