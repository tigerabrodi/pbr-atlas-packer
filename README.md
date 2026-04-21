# pbr-atlas-packer

Client-side web tool that packs PBR material sets into GPU-ready **KTX2 texture arrays** for a voxel engine. Each of the 5 PBR map types (basecolor, normal, roughness, metalness, height) becomes one KTX2 array; each material occupies the same layer index across all 5 arrays.

Input: N materials × 5 PNGs each.
Output: 5 `.ktx2` files + `atlas.json` (name → layer index), zipped.

## Stack

Bun, Vite, React 19, TypeScript strict. Canvas 2D for mipmap generation, Khronos `libktx` WASM (`public/vendor/libktx/`) for KTX2 + Basis encoding. Everything runs in the browser — no backend, no API calls.

## UI flow

Three input modes (all in `src/components/AddMaterialForms.tsx`):
- **fal JSON** — paste a full `fal-ai/patina/material` response, auto-extracts 5 map URLs.
- **URLs** — paste 5 direct URLs.
- **Upload** — drop 5 PNGs; map type auto-detected from filename, overridable.

Add materials one by one, then **Export** produces a zipped bundle.

## Bulk flow (scripted, for N materials)

The UI is one-at-a-time. For bulk workflows there's a dev-only window hook in `src/lib/devBulkExport.ts`:

```js
await window.__PBR_BULK__.runFromManifest('/manifest.json', {
  settings: { cellSize: 512, generateMipmaps: true },
  download: true, // triggers browser download
})
```

The manifest shape (from the sibling `pbr-material-generator` repo):

```json
{
  "materials": [
    {
      "layer": 0,
      "name": "stone",
      "maps": {
        "basecolor": { "relativePath": "output/stone/basecolor.png" },
        "normal":    { "relativePath": "output/stone/normal.png" },
        "roughness": { "relativePath": "output/stone/roughness.png" },
        "metalness": { "relativePath": "output/stone/metalness.png" },
        "height":    { "relativePath": "output/stone/height.png" }
      }
    }
  ]
}
```

`relativePath` is resolved as `/materials/<rest>` on the dev server, so the source PNGs need to be reachable under `public/materials/`.

### Recreating the local dev setup

If you want to re-run the bulk export against the 40-material set from `pbr-material-generator`:

```bash
# From this repo root:
ln -s ~/Desktop/pbr-material-generator/output public/materials
cp  ~/Desktop/pbr-material-generator/manifest.json public/manifest.json
bun install
bun run dev
# Open http://localhost:5173, run the snippet above in devtools.
```

Both `public/materials` and `public/manifest.json` are gitignored — they're environment-local.

### Driving it from a headless agent

The dev server plus `agent-browser` works well:

```bash
bun run dev &                                      # start vite
agent-browser open http://localhost:5173
agent-browser wait --load networkidle

# Kick off async so eval doesn't block:
cat <<'EOF' | agent-browser eval --stdin
window.__PBR_RUN__ = { status: 'pending', result: null, error: null, startedAt: Date.now() };
window.__PBR_BULK__.runFromManifest('/manifest.json', {
  download: false,
  settings: { cellSize: 512, generateMipmaps: true },
}).then(r => { window.__PBR_RUN__.status='done'; window.__PBR_RUN__.result=r; })
  .catch(e => { window.__PBR_RUN__.status='error'; window.__PBR_RUN__.error=String(e); });
'ok'
EOF

# Poll window.__PBR_RUN__.status until it's 'done' or 'error'.
# Then read window.__PBR_RUN__.result.base64 and decode to disk,
# OR re-run with download: true to trigger a normal browser download.
```

## Known limitation: WASM heap at cellSize 1024

With 40 layers × 1024×1024 × full mip chain, libktx's Emscripten heap aborts mid-encode (`Aborted()` with no assertions). Peak raw-pixel footprint per map type is ~213 MB, which exceeds the default heap.

**Workarounds:**
- Use `cellSize: 512` — plenty for voxel at 1 m per block, typical view distances.
- Encode in chunks (split 40 layers into two 20-layer passes, then merge) — not implemented.
- Rebuild `public/vendor/libktx/` with larger `INITIAL_MEMORY` or `ALLOW_MEMORY_GROWTH` — also not implemented.

Mip chains go down to 1×1 (10 levels for 512, 11 for 1024). Normal maps use a re-normalizing resampler (`src/lib/normalMap.ts`) so distant voxels don't get wrong lighting.

## Per-map-type encoder settings

In `src/lib/ktx.ts`:
- **basecolor**: `VkFormat.R8G8B8A8_SRGB`, sRGB OETF/primaries, ETC1S quality 200.
- **normal**: `VkFormat.R8G8B8A8_UNORM`, linear OETF, UASTC with `normalMap: true`, UASTC RDO on at 1.25.
- **roughness / metalness / height**: UNORM linear, ETC1S quality 180.

If you add a map type or change one, update both `MAP_TYPES` in `src/lib/pbr.ts` and the encoder branch in `src/lib/ktx.ts`.

## Testing

```bash
bun run test   # vitest, covers pbr.ts / materials.ts / normalMap.ts
bun run tsc    # strict typecheck
bun run lint
```

## Related repos on this machine

- `~/Desktop/pbr-material-generator/` — Bun script that calls `fal-ai/patina/material` to produce the 40-material PNG set consumed by this packer. Has its own README.
- `~/Desktop/pbr-texture-arrays/` — the last produced KTX2 bundle + a `verify-ktx2.ts` header checker.

## Output bundle layout

```
basecolor.ktx2     # ETC1S, sRGB
normal.ktx2        # UASTC, linear
roughness.ktx2     # ETC1S, linear
metalness.ktx2     # ETC1S, linear
height.ktx2        # ETC1S, linear
atlas.json         # { version, format, cellSize, layerCount, mipmaps, materials: {name:{layer}} }
```

All 5 arrays share identical shape (width, height, layerCount, levelCount). `atlas.json.materials[name].layer` is consistent across every file — that's the one invariant the consumer relies on.
