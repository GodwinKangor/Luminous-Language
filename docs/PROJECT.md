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
- [x] Review checkpoint 1
- [x] Sparse variants, exposed-face mesh export, triangle validation
- [x] UPENDO / LOVE variant chosen: `scatter`
- [x] Blender shadow validation (planned Dec 4-6)
- [x] Crystal pieces (facets), shared room, three artworks shadow-verified, morph plans
- [x] TypeScript port, first website with real shadows, morphs and live playground
- [x] Gallery page: sections, traced rays, still-image fallback without WebGL
- [ ] **Film: cinematic scene, animation, render benchmarks (current)**
- [ ] Artist statement; full accessibility review; phone measurements; deployment
- [ ] Dec 7-9: more artworks, scene development, render benchmarks
- [ ] Dec 10-12: web gallery, film renders, editing
- [ ] Dec 13-14: polish, technical report, deployment, final checks
- [ ] Dec 15: submission buffer only

Priority 0 is one verified sculpture, real shadows both ways, a reproducible engine, an
accessible website and a polished film. Stretch goals are cut before any of these.

## Risk register

| Risk | Effect | Response |
|---|---|---|
| Lab machine is wiped or reassigned | Loss of unpushed work | The artist pushes regularly; keep a second copy |
| Live playground words are not Blender-verified | Unverified shadows shown | Port is checked against Python output; the page says what is verified |
| Morph shape blending looks poor | Weak transitions | Prototype early in the browser; fall back to dissolve |
| Soft light leaks between cubes | Visible seams | Resolved at 0.25 degrees or less with overlap; keep film lights within that |
| Word pairs are wide and shallow (UHURU / FREEDOM is 3.7 x 5.0 x 0.66 m at 5 mm) | Awkward framing | Test tall framing and wall distances early; UPENDO / LOVE is the most balanced |
| Mesh weight on the web | Slow loading | Resolved so far: 0.24-5.07 MB per variant, uncompressed |
| Hairline M slits are 1-2 voxels wide | Slits blur shut in shadow | Check rendered shadows; choose another typeface if needed |
| Grid IoU is mistaken for shadow quality | Misleading claim | Mesh and rendered metrics stay separate, and null until measured |
| FFmpeg is missing | Blocks the video | Portable copy before Dec 10 |
| 8192-pixel shadow maps on phones | Slow or failing pages | Measure on a phone; lower map size on small screens |
| 336 kB gzipped script | Slower first load | Split the bundle when the gallery is designed |
| Film render time is unknown | Missed deadline | Benchmark representative frames by Dec 9; shorter cut as fallback |
