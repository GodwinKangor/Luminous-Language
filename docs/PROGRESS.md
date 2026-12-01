# Progress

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
Nothing has been committed, pushed or deployed.

### Blockers

Commit identity: the machine's global Git user does not match the owner of the remote.
See DECISIONS.md, "Open".

### Next

1. Sparse row-wise edge cover with an aesthetic objective.
2. Exposed-face mesh export, with independent mesh silhouette validation.
3. Blender validation scene using the asymmetric fixture first, then the hero artwork.
