# Progress

## December 1, 2026: deployment set-up (GitHub Pages)

| Command | Result |
|---|---|
| `npm run build` | 2.8 MB static site; scanned for user names, local paths and e-mail addresses: none |
| Production build served from `/Luminous-Language/` and driven in Chrome | No console errors or failed requests; 8 of 8 images; all three setups, a morph and an in-page shadow check (IoU 1.0000) work |

Added `.github/workflows/pages.yml` (Node 26.14.0; checkout v7, setup-node v7, configure-pages
v6, upload-pages-artifact v5, deploy-pages v5). `exhibition/public/data` is now committed
instead of ignored. Not yet live: it needs the artist's push and the one-time Pages setting,
and the live site has not been checked yet.

## December 1, 2026: mirror pieces

### Commands run and results

| Command | Result |
|---|---|
| Per-row light budget on four pairs | Word of light must be the one with less ink: UPENDO/LOVE and TUMAINI/HOPE light the English; UHURU/FREEDOM and MAJI/WATER the Swahili |
| `npm test` | 47 passed, including ray tests of both walls at four source angles and a bounce test |
| `scripts\web_validate.ps1 -Screens` | 34 of 34 wall measurements pass in Chrome, 10 with mirror pieces; controls rejected |
| UI test | Source held at +18°: both words break; released: rebuilt in 23 ms, 3 cells of light reported dark |
| `python -m pytest -q` | 178 passed |

### Found along the way

- Rendering cracks where mirror plates meet: 1.9% of lit pixels up to 20% dim. Fixed with a
  3 x 3 closing on the reflection picture; now at most 0.04%.
- A ray test sampled exactly on row boundaries and grazed flat faces; it now samples off the
  lattice. Another landed exactly on a cell corner; it now accepts either neighbour there.
- The black blockers stood in one slab and spelled "NDO" in mid-air. They are now spread
  between the reflected beams; a test checks they use many depths.

### Not verified

Mirror pieces are measured in the browser only, not rendered in Blender.


## December 1, 2026: one light and a mirror

### Commands run and results

| Command | Result |
|---|---|
| `npm test` | 38 passed: reflection, placement rules at five angle pairs, motorised turn search, rays from a mirror |
| `scripts\web_validate.ps1 -Screens` | 24 of 24 wall measurements pass in Chrome, 10 of them with one light and a mirror; controls rejected |
| UI test, one light | Source held at -20°: reflected beam at +20°, both words broken; released: rebuilt in 27 ms |
| Probe of the UHURU / FREEDOM case | The mirror turned itself to make room: built for a = 0°, b = 2° |

### What exists

- Setup choice: Two lights, or One light + mirror. With one light: flashlight angle, colour,
  brightness, and a mirror turn slider; the page shows the reflected beam's angle.
- The reflected beam lights only a band of the English wall; the mirror casts its own
  shadow on the Swahili wall beside the word; rays bounce off the mirror.

### Found along the way

- A sweep showed which angle and turn combinations leave room for the mirror in the corner;
  it led to the motorised mount.
- three.js uses the viewer's camera layers for a shadow pass unless the shadow camera has a
  non-zero layer of its own; the reflected light needed a private layer so the mirror did not
  shade its own reflection.

### Not verified

One-light results are measured in the browser only, not rendered in Blender.


## December 1, 2026: movable flashlights and materials

### Commands run and results

| Command | Result |
|---|---|
| `npm test` (via `scripts\web_validate.ps1`) | 26 passed, including the aimed-light ray test |
| `scripts\web_validate.ps1 -Screens` | 14 of 14 wall measurements pass, including three aimed cases; controls rejected |
| UI test in the same run | Slider held at +29°, words broken; released, rebuilt in 21 ms |
| `python -m pytest -q` | 178 passed |

### What exists

- Two large flashlights in the room. Drag one, or use its angle slider, to swing its beam
  up to ±35°; colour and brightness per light; Reset lights.
- While a light moves the sculpture stays still and the words break; 0.4 s after it is let
  go the sculpture is rebuilt in the browser for the new angles and the pieces morph there.
- Materials: matte, polished metal, frosted, glass, each with a note on what is approximated.

### Found along the way

- `<output>` inside a `<label>` took the label from the angle slider, leaving the slider
  without an accessible name; the browser test caught it.
- Float32 ray endpoints needed a 1e-5 tolerance in the ray test.
- Flashlights were drawn outside the default view; moved closer.


## December 1, 2026: light rays and the gallery page

### Commands run and results

| Command | Result |
|---|---|
| `scripts\variant_preview.ps1` for TUMAINI / HOPE and UHURU / FREEDOM | Clay views for the Process section |
| `python -m lula export-web` (3 builds) | Adds stills and process images; 1.6 MB in total |
| `scripts\web_validate.ps1 -Screens` | 17 TypeScript tests pass; 8 of 8 wall measurements pass; 8 of 8 images load |
| `python -m pytest -q` | see final line of this entry |

### What exists

- Rays: parallel lattice per light, cast against the real triangles; bright where a piece stops
  the ray, faint where it reaches the wall. The stopped rays spell the word in the air before
  the sculpture. Tests check stopping points and parallelism against a known cube.
- Page: sticky navigation; Exhibition (canvas with controls beside it, not over it);
  Collection (Blender stills); Process (masks, clay render, measured shadow, comparison);
  Research (Blender scores, controls, what is standard, limits); About (credits).
- No WebGL: a Blender still replaces the canvas (`?webgl=0` to test).
- Reduced motion: no ray pulse, instant morphs, no smooth scrolling.

### Found along the way

- `rays.ts` and `Rays.tsx` collide on Windows (case-insensitive files); renamed `rayTrace.ts`.
- Every Vitest suite failed when run from a `c:\` path; fixed by forcing `C:\` in the scripts.
- Full-page screenshots skipped lazy images; the script now scrolls and fails on broken images.
- Word masks were shown at different scales; now equal heights.

### Not done

Artist statement (needs the artist's words), film, phone measurements, full accessibility
review with a screen reader, deployment.


## December 1, 2026: website foundation and live playground

### Commands run and results

| Command | Result |
|---|---|
| Node.js 26.14.0 LTS download | SHA-256 matched nodejs.org SHASUMS256.txt; extracted to `.tools/` |
| `npm install` (now `npm ci` in setup.ps1) | 109 packages, 0 known vulnerabilities, install scripts disabled |
| `python -m lula morph` for the three missing directions | Plans written; all six directions exist |
| `python -m lula export-web` (3 builds) | 3 artworks, 6 morphs |
| `npm test` | 13 passed |
| `python -m pytest -q` | 174 passed, 41.2 s, including the TypeScript cross-check |
| `scripts\setup.ps1` | Passed, including `npm ci` |
| `scripts\web_validate.ps1 -Screens` | All 8 wall measurements pass in Chrome, controls rejected; screenshots written |

Build all three crystal artworks before the website commands:

```powershell
foreach ($a in 'upendo_love','tumaini_hope','uhuru_freedom') {
  .\scripts\build.ps1 artworks\$a\config.json --only crystals
  .\scripts\validate_shadow.ps1 $a
}
# then: .venv\Scripts\python.exe -m lula morph <from build dir> <to build dir>, for each ordered pair
```

### What exists

- `exhibition/`: one page with the gallery corner, both lights, Swahili-only and English-only
  light, the three curated sculptures, morphs between them, and a form that builds a sculpture
  from any two words of 1-12 letters A-Z in the browser (142 ms for MAJI / WATER).
- Curated sculptures say they are verified in Blender; live ones say they are not.
- `?validate=` mode measures the page's own shadows; `?morph=a,b&t=0.5` freezes a morph.

### Found along the way

- An ambiguous selector in the screenshot script, the playground status being cleared when
  the morph ended, and an absolute font path that would break hosting in a subfolder; fixed.

### Not done

Gallery sections (Exhibition, Collection, Process, Research, About), film embed, full
accessibility and reduced-motion review, mobile measurements, deployment, FFmpeg, film.

### Next

1. Artist review of the first website.
2. Gallery design and content sections.
3. Film: scene, animation, render benchmarks.


## December 1, 2026: crystal pieces, shared room, morph plans

### Commands run and results

| Command | Result |
|---|---|
| `scripts\build.ps1 <config> --only crystals crystals_blade crystals_solid`, three artworks | All accepted from the exported triangles |
| `python -m lula morph` for the three pairs, both directions where listed in README | Plans written |
| `scripts\validate_shadow.ps1` on all three artworks | All accepted, no seams, controls rejected |
| `scripts\variant_preview.ps1 upendo_love` | Facet, blade and solid GLBs import correctly |
| `scripts\corner_preview.ps1` on all three | Stills and .blend files |
| `python -m pytest -q` | 172 passed, 40.1 s |

### Checking the tests

13 deliberate defects in pieces and morph. 3 survived at first: the pairing loop stopping
once Swahili was covered, a reversed slant, and one extra voxel of growth. Tests were added
for each; all 13 are now caught.

### Found along the way

- My first "crystals" were mostly boxes: inside thick strokes, the hull in a box is a box.
- Voxel blades fixed the look but cost 177,614 triangles. Flat facets give the same look,
  exactly, with 15,264.
- `validate_shadow.ps1 -Cases` took only the first value; fixed (comma-separated now).
- Facet renders show small isolated bright points up to 5.5% light inside letters; the
  share of leaking interior pixels stays at 0.0% to four decimals, within the rule.

### Not done

TypeScript port and live playground, morph playback, website, film. `scatter` and the other
earlier variants were not rebuilt in the shared room.

### Next

1. Portable Node.js LTS (needs the artist's go-ahead, as with Python and Blender).
2. TypeScript port of masks, hull shadows, pairing and facets, checked against Python output.
3. First browser view: one artwork, both lights, then a morph.


## December 1, 2026: real shadows (first part of Phases 4 and 5)

### Commands run and results

| Command | Result |
|---|---|
| `scripts\validate_shadow.ps1 fixture_asymmetric` | Accepted, IoU 1.0000 / 1.0000; controls rejected |
| `scripts\validate_shadow.ps1 upendo_love` | Accepted, IoU 0.9989 / 0.9983, no seams; controls rejected |
| same with `-Variant scatter_overlap0` | **Not accepted**: 2.0% / 1.8% of the interior leaks light |
| same with `-Variant scatter_overlap2` | Same IoU to 0.0001 and no seams; not needed |
| `scripts\corner_preview.ps1 upendo_love` | Three 1080p stills and a .blend |
| `scripts\variant_preview.ps1 upendo_love` | All 8 variants import correctly |
| `python -m pytest -q` | 138 passed, 38.4 s |

Validation renders took about 50 s in total for one sculpture (28 images).

`scatter_overlap2` was rendered before the seam rule was added to acceptance; its measured
seam values satisfy the rule.

### Checking the tests

12 deliberate defects in the scoring code. 11 were caught at first; one that accepted a
single bad wall survived until a test was added. All 12 are now caught. In addition, the
renders themselves include three wrong-sculpture controls.

### Found along the way

- Light seams between cubes, invisible to IoU. Fixed with overlap; see MATH.md.
- A low camera hides the words behind the sculpture. The preview camera was raised.

### Changed files

New: `blender/lula_blender.py`, `shadow_validation.py`, `corner_preview.py`;
`engine/lula/shadow.py`; `scripts/validate_shadow.ps1`, `corner_preview.ps1`;
`tests/test_shadow.py`. Changed: `build.py`, `cli.py`, `pipeline.py`,
`blender/variant_preview.py`, two artwork configs, docs.

### Not done

Cinematic scene, animation, render-time benchmarks on final settings, film, website. GLB
shadows have not been rendered in Blender; the GLB matches the PLY by import check and by
triangle silhouette only.

### Next

1. Artist reviews the corner look.
2. Cinematic scene with materials, light animation and cameras; representative benchmarks.
3. Portable Node.js LTS for the web gallery and FFmpeg for the film.


## December 1, 2026: sparse variants and mesh export (Phase 2 and Phase 3)

### Commands run and results

| Command | Result |
|---|---|
| `scripts\setup.ps1` with the extended lockfile | Passed |
| `scripts\test.ps1 -q` | 119 passed, 37.8 s |
| `scripts\build.ps1` on UPENDO / LOVE and the asymmetric fixture | All 8 variants accepted; numbers in README |
| `scripts\variant_preview.ps1` on both | All 8 PLY and GLB pairs import correctly into Blender 4.5.17 (OptiX) |

### Checking the tests

22 deliberate defects were inserted in the new code. The suite first caught 21. The
survivor mirrored the GLB y axis: save and load share one matrix and the fixture is centred
on y = 0, so the round trip hid it. A test against literal file coordinates now catches it,
and the Blender import check was confirmed to catch it independently. All 22 are caught.

### Found along the way

- The `scatter` repair crashed at the top row of the grid; fixed.
- `ribbon` is the heaviest mesh (254,030 triangles) because its surfaces are stepped.
- Smoothing keeps IoU above 0.995 but does not fully remove the stair-steps on curves.

### Changed files

New: `engine/lula/sparse.py`, `mesh.py`, `build.py`; `blender/variant_preview.py`;
`scripts/build.ps1`, `variant_preview.ps1`; `tests/test_sparse.py`, `test_mesh.py`.
Changed: `cli.py`, `pipeline.py`, two artwork configs, `requirements.*`, `pyproject.toml`,
all docs.

### Not done

Rendered shadows, Blender scene, film, website. Clay previews have no walls or projection
lights and are not evidence about shadows. Word meshes were built only for UPENDO / LOVE.

### Next

1. The artist chooses a variant.
2. Blender optical validation scene: asymmetric fixture first, then the chosen variant.


## December 1, 2026: Phase 0, Phase 1, projection proof of concept

### Commands run and results

| Command | Result |
|---|---|
| `scripts\setup.ps1` | Passed |
| `scripts\setup.ps1 -FetchPython` in a clean copy whose path contains a space | Passed |
| `scripts\test.ps1 -q` | 66 passed, 34.7 s (clean copy: 66 passed, 35.6 s) |
| `scripts\reconstruct.ps1` | Passed; results in README |
| `scripts\blender_preview.ps1 -DeviceCheck` | Passed on OptiX, CUDA and CPU |
| `scripts\web_dev.ps1` | Stops with a message, as intended |
| `experiments/profile_resolution.py` | Results in DECISIONS.md |
| `experiments/overshoot_comparison.py` | Results in MATH.md |

`setup.ps1 -FetchBlender` has **not** been run. Blender was downloaded and checked by hand
against the same SHA-256.

### Checking the tests

14 deliberate defects were inserted one at a time (reversed cross product, missing flips,
half-pixel errors, OR instead of AND, wrong projection axis, broken metrics and others).
The suite failed for all 14, and the sources were restored.

### Found along the way

- My first hole counts were copied from engine output and were wrong. Counting from the
  letters exposed a spurious hole in M at 64 rows. Masks now carry a topology check and
  the artworks use 128 rows.
- Two word pairs are not perfectly coverable because the O overshoots the other word.

### Files

Everything in the repository is new; it was empty before this session.

### Not done

Sparse variant, meshes, Blender sculpture scene, rendered shadows, film and website.
Nothing had been committed, pushed or deployed at that point.

### Next

1. Sparse row-wise edge cover with an aesthetic objective.
2. Exposed-face mesh export, with independent mesh silhouette validation.
3. Blender validation scene using the asymmetric fixture first, then the hero artwork.
