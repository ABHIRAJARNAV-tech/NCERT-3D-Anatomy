# NCERT 3D Anatomy Atlas

An interactive **NCERT Class 11** 3D human anatomy atlas with real medical-scan meshes (**2,827 structures** across 7 systems), built on top of [`nqwrc/3d-anatomy`](https://github.com/nqwrc/3d-anatomy) and the [Z-Anatomy](https://www.z-anatomy.com/) / BodyParts3D dataset using three.js.

Live (GitHub Pages): <https://abhirajarnav-tech.github.io/NCERT-3D-Anatomy/>

### NCERT Class 11 Additions
- **Color-Coded Skull** toggle (`src/viewer/skullColors.js`) with 18 distinct textbook-palette groups covering cranial, facial, ear ossicles, and hyoid bones.
- **Separate Skull Bones** explode slider (`0–100%`) and **Focus Head** camera shortcut.
- **NCERT Class 11 Atlas** drawer (`src/ui/ncertOverlay.js`, `src/data/ncert.js`) with Axial (80) + Appendicular (126) = 206 bone mappings, joint types, NEET high-yield notes, and quick-jump list.
- Per-bone **NCERT Class 11 card** inside the `INFORMATION` panel (`src/viewer/selection.js`).
- Light medical-poster default background (`#f7f5f0`) with light/dark theme toggle.

---

> Upstream project documentation from [`nqwrc/3d-anatomy`](https://github.com/nqwrc/3d-anatomy) (CC BY-NC-SA 4.0):

## Running it

Node 22.12 or newer (see `.nvmrc`).

```bash
npm ci        # postinstall copies the Draco decoder into public/draco/
npm run dev   # http://localhost:3000
npm test      # unit tests for the pure logic
npm run lint  # zero errors is the standard; console warnings are tolerated
npm run build # writes dist/, about 21 MB
```

`npm ci` is deliberate: `package.json` and the lockfile are kept in sync, and
the lockfile is the source of truth for the stack that has actually been tested.

## How the models work

The seven `.glb` files in `public/models/` are exported from the Z-Anatomy
Blender file, which is **not** in this repository — it is 630 MB and lives in
`assets-src/` (gitignored). Download it from the Z-Anatomy site if you need to
regenerate the models.

Three conventions matter:

**`za_name` carries identity.** The glTF exporter rewrites object names — spaces
become underscores, dots vanish — and paired structures share their mesh data,
so `Femur.l` and `Femur.r` would collapse onto the same name. Every exported
object therefore carries its exact Z-Anatomy name in a custom property, written
into the glTF as `extras.za_name`. The application registers structures by that
value; nothing else is a stable id.

**The graph is flattened at load.** 868 structures are children of another
structure in the source, and three.js propagates `visible` down the subtree, so
hiding a parent used to hide unrelated children. `loadModel.js` detaches nested
structures to the model root (preserving the world transform) and records the
containment relation separately, which is what the details panel shows.

**Materials are shared.** The seven GLBs ship 65 materials (47 unique names)
for thousands of meshes. The loader keeps that sharing and clones a material
only when a single mesh is modified, restoring the shared reference afterwards.

### Regenerating the models

Objects whose name ends in `.j` or `.g` are Z-Anatomy's text labels and are
skipped; so are meshes with one polygon or fewer, which are muscle insertion
markers. Select the collection for one system, then export GLB with
`export_extras=True` (for `za_name`), `export_apply=True` and Draco compression.
Deselect object by object rather than with `select_all(action='DESELECT')`:
the operator skips hidden objects, and a leftover selection silently ends up in
the next file.

Then run the optimiser, which also rewrites `systems.json` from what actually
survived, so the index can never list a structure the models do not contain:

```bash
node tools/optimise-models.mjs
```

### Regenerating the lexicon

Latin names and definitions ship inside the Blender file: a `Translations` text
block and one text block per structure, sourced from Wikipedia.

```bash
blender --background assets-src/Z-Anatomy/Startup.blend --python tools/export-lexicon.py
```

This writes `public/data/lexicon.json` (Latin names, non-official-terminology
flags) and `public/data/definitions.json` (definitions truncated to roughly 600
characters, with a link to the full article in the UI).

## What may live in public/

Only what should be served verbatim: the models, the upstream license notice
they ship with (`public/models/License.txt`, required by LICENSE/NOTICE), the
JSON data, the Draco decoder, the favicon. Anything Vite should process — the
stylesheet, the fonts —
belongs in `src/`, so it gets a content hash and cannot be served stale from a
browser cache. `public/` once held 900 MB of Blender sources and every build
copied them into `dist/`.

## Deployment

GitHub Actions builds and publishes to GitHub Pages on every push to `main`;
the workflow runs `npm ci`, `npm run lint` and `npm run build`, and the lint step
is blocking.

The site is served from a sub-path, so asset URLs are built from
`import.meta.env.BASE_URL` through `src/utils/paths.js`. Setting `base` in
`vite.config.js` alone would not rewrite string literals passed to `fetch()` or
to the loaders.

## Licence

The anatomical models are derived from BodyParts3D (CC BY-SA 2.1 Japan) and
Z-Anatomy (CC BY-SA 4.0), and definitions come from Wikipedia (CC BY-SA 3.0 /
GFDL). Two components are non-commercial — the inner ear (CC BY-NC-SA 4.0) and
the kidney (CC BY-NC 4.0) — so the work as distributed is **CC BY-NC-SA 4.0**:
attribution and share-alike are required and commercial use is not permitted.
Removing those two structures would allow the remainder to be redistributed
under CC BY-SA 4.0. See `LICENSE` and `NOTICE`.
