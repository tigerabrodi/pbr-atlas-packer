# PBR Atlas Packer

A client side web tool to pack PBR material sets into voxel friendly, GPU optimized texture atlases.

## Goal

Take many PBR material sets (each with base color, normal, roughness, metalness, height) and pack them into five combined atlas textures plus a JSON metadata file. Output is GPU compressed KTX2 files with mipmaps, ready to drop into a voxel engine using Three.js and `MeshStandardMaterial`.

The tool assumes the user already generated their materials elsewhere (fal Patina is recommended). The tool does not call any API. It just packs what the user gives it.

## Core idea

Input. A collection of PBR material sets, each with five maps.

Output. Five KTX2 atlases with mipmaps (one per map type) plus a JSON metadata file.

Rule. All five atlases share the exact same grid layout. If stone is in cell (0, 0) in the base color atlas, stone is in cell (0, 0) in every other atlas.

## Tech stack

- **Bun** as runtime and package manager.
- **Vite** as dev server and bundler.
- **React** as UI framework.
- **TypeScript** strict mode.
- **Tailwind CSS** for styling (optional).
- **Canvas 2D API** for image packing and mipmap generation.
- **Basis Universal encoder (Wasm)** for KTX2 encoding. Via `@khronosgroup/ktx-software` or `basis_encoder.js`.
- **JSZip** for downloading everything as one zip file.

Fully client side. No backend. No API calls. Everything runs in the browser.

## Features (minimum viable)

### 1. Adding a material

Two input modes.

**Mode A. Paste fal JSON response.**

User pastes the full JSON response from fal Patina. Tool parses it, extracts the five map URLs by `map_type`, fetches each image. User names the material.

**Mode B. Paste URLs.**

User pastes five URLs (one per map). Tool fetches each, loads as an image. User names the material.

**Mode C. Upload files.**

User drops files. Tool auto detects which file is which map by looking for keywords in the filename (`basecolor`, `normal`, `roughness`, `metalness`, `height`). User can override with dropdowns.

### 2. Material list view

Shows all added materials. Each row shows a preview of the base color map, the material name, and a delete button. Click a row to see all five maps previewed side by side.

### 3. Atlas preview

Live preview of the packed atlas. Default view is the base color atlas. Toggle buttons to switch between the five. Grid size auto picks (2x2, 4x4, 8x8, 16x16) based on material count.

Preview shows the level 0 mipmap only (the full resolution version). The compressed KTX2 version is not previewed. User trusts the settings.

### 4. Settings panel

- **Cell size**. 256, 512, or 1024 pixels. Default 1024.
- **Output format**. PNG or KTX2. Default KTX2.
- **Generate mipmaps**. Toggle. Default on.

Cell size is capped at 1024. Bigger wastes GPU memory for no visible gain in voxel use.

### 5. Export

Exports a zip file containing:

- `basecolor_atlas.ktx2` (or `.png` if PNG mode)
- `normal_atlas.ktx2`
- `roughness_atlas.ktx2`
- `metalness_atlas.ktx2`
- `height_atlas.ktx2`
- `atlas.json` with metadata

Metadata format:

```json
{
  "version": 1,
  "cellSize": 1024,
  "atlasSize": 4096,
  "gridSize": 4,
  "format": "ktx2",
  "mipmaps": true,
  "materials": {
    "stone": { "row": 0, "col": 0 },
    "dirt": { "row": 0, "col": 1 },
    "grass": { "row": 0, "col": 2 }
  }
}
```

## Technical notes

### Cell sizing logic

User picks a cell size (256, 512, or 1024). All input maps resize to that size using Canvas `drawImage`. Grid size is `ceil(sqrt(materialCount))` rounded up to the next power of two (2, 4, 8, 16). Atlas size is `cellSize * gridSize`.

Example. 10 materials at 1024 cell size. Grid is 4 (4x4 = 16 >= 10). Atlas is 4096 by 4096.

### Mipmap generation

Generate all mipmap levels down to 1x1. For a 4096 atlas that is 13 levels (4096, 2048, 1024, 512, 256, 128, 64, 32, 16, 8, 4, 2, 1).

Each level is produced by half sizing the previous level with Canvas `drawImage`. Enable image smoothing for linear downsampling.

```typescript
function generateMipmaps(source: HTMLCanvasElement): HTMLCanvasElement[] {
  const levels: HTMLCanvasElement[] = [source];
  let current = source;
  while (current.width > 1 || current.height > 1) {
    const next = document.createElement("canvas");
    next.width = Math.max(1, current.width >> 1);
    next.height = Math.max(1, current.height >> 1);
    const ctx = next.getContext("2d")!;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(current, 0, 0, next.width, next.height);
    levels.push(next);
    current = next;
  }
  return levels;
}
```

Note for v1. Normal maps technically should be re normalized at each mip level for correct lighting at distance. Skip this for v1. Accept the small error. Add proper normal map mipmapping as a stretch feature if it becomes a problem.

### KTX2 encoding

Use a Wasm Basis Universal encoder in the browser. Recommended library.

- `@khronosgroup/ktx-software` if it has up to date browser builds.
- Otherwise `basis_encoder.js` directly from the Basis Universal repo.

The encoder takes an array of mipmap levels (RGBA pixel data) plus settings and returns a KTX2 binary.

Pseudo code for the encoding step.

```typescript
async function encodeKtx2(
  mipLevels: ImageData[],
  isNormalMap: boolean
): Promise<Uint8Array> {
  const encoder = await loadBasisEncoder();
  encoder.setCreateKTX2File(true);
  encoder.setNormalMap(isNormalMap);
  encoder.setMipSRGB(!isNormalMap);

  for (let i = 0; i < mipLevels.length; i++) {
    encoder.setSliceSourceImage(i, mipLevels[i].data, mipLevels[i].width, mipLevels[i].height, false);
  }

  const result = encoder.encode();
  return result;
}
```

Exact API depends on which encoder you pick. Read the docs for the chosen library.

Settings to set per map type.

- **Base color**. sRGB on. Normal map off.
- **Normal**. sRGB off. Normal map on (enables special encoding).
- **Roughness, metalness, height**. sRGB off. Normal map off. These are data textures.

Encoding is slow. Expect 5 to 30 seconds per atlas on a modern machine. Show a progress bar per atlas.

### Fetching URLs (CORS note)

When user pastes URLs, fetch each, blob it, load as image.

```typescript
async function loadImageFromUrl(url: string): Promise<HTMLImageElement> {
  const res = await fetch(url);
  const blob = await res.blob();
  const img = new Image();
  img.src = URL.createObjectURL(blob);
  await img.decode();
  return img;
}
```

fal URLs allow CORS. If a user pastes from a blocked host, show a clear error suggesting download then upload (Mode C).

### Pasting fal response JSON

```typescript
function extractMapsFromFalResponse(json: any): Record<MapType, string> | null {
  const maps: Partial<Record<MapType, string>> = {};
  for (const img of json.images ?? []) {
    if (img.map_type) {
      maps[img.map_type as MapType] = img.url;
    }
  }
  const required: MapType[] = ["basecolor", "normal", "roughness", "metalness", "height"];
  if (required.every(k => maps[k])) {
    return maps as Record<MapType, string>;
  }
  return null;
}
```

The first image in a fal response has no `map_type` (it is the preview). Ignore it. Only use ones with `map_type`.

### State management

Plain React `useState`.

```typescript
type MapType = "basecolor" | "normal" | "roughness" | "metalness" | "height";

type Material = {
  id: string;
  name: string;
  maps: Record<MapType, HTMLImageElement>;
};

type Settings = {
  cellSize: 256 | 512 | 1024;
  outputFormat: "png" | "ktx2";
  generateMipmaps: boolean;
};

type AppState = {
  materials: Material[];
  settings: Settings;
};
```

### Atlas building pipeline

On export, run this per map type.

1. Create a big canvas at `atlasSize x atlasSize`.
2. Draw every material into its grid cell at `cellSize x cellSize`.
3. Generate mipmaps by repeated half sizing.
4. If format is PNG, save level 0 as PNG.
5. If format is KTX2, encode all levels together as a KTX2 file with correct flags per map type.
6. Add to the zip.

Run five times. Zip all outputs plus JSON. Download.

## UI layout rough sketch

```
+------------------------------------------+
| PBR Atlas Packer                         |
+--------------+---------------------------+
| Materials    |  Atlas Preview            |
|              |                           |
| [+ fal JSON] |  [base] [norm] [rough]    |
| [+ URLs]     |  [metal] [height]         |
| [+ Upload]   |                           |
|              |  +-----------------+      |
| - stone    X |  |  big canvas     |      |
| - dirt     X |  |  preview        |      |
| - grass    X |  +-----------------+      |
|              |                           |
|              |  Cell: [1024 v]           |
|              |  Format: [KTX2 v]         |
|              |  Mipmaps: [x]             |
|              |                           |
|              |  [Export Atlas]           |
|              |  (progress bar)           |
+--------------+---------------------------+
```

## Stretch features (do after v1 works)

- **Proper normal map mipmap generation** with re normalization per level.
- **Drag to reorder materials**. User controls which cell each material lands in.
- **Edge padding** for atlases to prevent bleeding.
- **Preview in 3D**. Small Three.js scene showing a sphere or cube with the current atlas applied.
- **Load existing atlas**. Import a previously exported atlas plus JSON to add more materials.
- **Save and restore sessions**. Keep the material list in IndexedDB so refresh does not lose work.
- **Channel packing**. Combine roughness and metalness into one RGBA atlas to save a texture slot. Update metadata to describe the channel layout.

## Build order

1. Set up Bun plus Vite plus React plus TypeScript skeleton.
2. Build the material upload flow. Easiest to test without network.
3. Build material list UI and per material preview.
4. Build atlas preview with canvas rendering (PNG output only, no mipmaps yet).
5. Build export zip flow for PNG.
6. Add mipmap generation.
7. Integrate Basis Universal encoder for KTX2 output.
8. Add URL paste and fal JSON paste input modes.
9. Polish UI with Tailwind. Add progress bars for encoding.

## Out of scope

- No API calls.
- No user accounts, cloud storage, or sharing.
- No edit mode.
- No texture authoring.
- No baked ambient occlusion or lighting.
- No pre computed noise textures.
- No biome color tables.

Keep it small. One job done well.

## Success criteria

The tool is done when.

- A user can paste a fal JSON response for three materials and export a working KTX2 atlas with mipmaps.
- A user can upload five local files per material for three materials and export a working atlas.
- The exported KTX2 atlas loads correctly in a test Three.js scene with `MeshStandardMaterial` and `KTX2Loader`.
- Encoded atlas set is under 10 MB total for 16 materials at 1024 cell size.
- Total bundle size under 2 MB gzipped (Wasm encoders make this harder than pure JS tools, so the cap is higher).
