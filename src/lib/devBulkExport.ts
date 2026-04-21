import { exportTextureArrayBundle } from './atlas'
import { createMaterialFromUrls, type MaterialRecord } from './materials'
import { MAP_TYPES, type MapType, type Settings } from './pbr'

type Manifest = {
  materials: Array<{
    name: string
    layer: number
    maps: Record<MapType, { relativePath: string }>
  }>
}

type RunOptions = {
  download?: boolean
  filename?: string
  settings?: Partial<Settings>
}

function resolveMapUrl(relativePath: string): string {
  const trimmed = relativePath.replace(/^output\//, '')
  return `/materials/${trimmed}`
}

async function loadMaterialsFromManifest(
  manifest: Manifest
): Promise<Array<MaterialRecord>> {
  const sorted = [...manifest.materials].sort((a, b) => a.layer - b.layer)
  const materials: Array<MaterialRecord> = []

  for (const entry of sorted) {
    const mapUrls = Object.fromEntries(
      MAP_TYPES.map((mapType) => [
        mapType,
        resolveMapUrl(entry.maps[mapType].relativePath),
      ])
    ) as Record<MapType, string>

    const record = await createMaterialFromUrls({
      name: entry.name,
      origin: 'url-set',
      mapUrls,
    })
    materials.push(record)
  }

  return materials
}

async function runFromManifest(
  manifestUrl: string = '/manifest.json',
  options: RunOptions = {}
): Promise<{
  blobSize: number
  metadata: unknown
  fileSummaries: Array<{ name: string; size: number }>
  base64?: string
}> {
  const settings: Settings = {
    cellSize: 1024,
    generateMipmaps: true,
    ...options.settings,
  }

  const manifestResponse = await fetch(manifestUrl)
  if (!manifestResponse.ok) {
    throw new Error(`Could not load manifest: ${manifestResponse.status}`)
  }
  const manifest = (await manifestResponse.json()) as Manifest
  console.log(`Loading ${manifest.materials.length} materials...`)
  const materials = await loadMaterialsFromManifest(manifest)
  console.log(`Loaded ${materials.length} materials. Starting export...`)

  const result = await exportTextureArrayBundle({
    materials,
    settings,
    onProgress: (progress) => {
      const line = `[${progress.phase}] ${progress.label} (${progress.completedMaps}/${progress.totalMaps})`
      console.log(line)
      const runState = (window as unknown as { __PBR_RUN__?: { lastProgress?: unknown } }).__PBR_RUN__
      if (runState) {
        runState.lastProgress = {
          phase: progress.phase,
          currentMapType: progress.currentMapType,
          completedMaps: progress.completedMaps,
          totalMaps: progress.totalMaps,
          at: Date.now(),
        }
      }
    },
  })

  if (options.download !== false) {
    const url = URL.createObjectURL(result.blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = options.filename ?? 'pbr-texture-arrays.zip'
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 5000)
  }

  const arrayBuffer = await result.blob.arrayBuffer()
  const bytes = new Uint8Array(arrayBuffer)
  let binary = ''
  for (let i = 0; i < bytes.byteLength; i += 1) {
    binary += String.fromCharCode(bytes[i]!)
  }
  const base64 = btoa(binary)

  return {
    blobSize: result.blob.size,
    metadata: result.metadata,
    fileSummaries: result.fileSummaries,
    base64,
  }
}

declare global {
  interface Window {
    __PBR_BULK__?: {
      runFromManifest: typeof runFromManifest
    }
  }
}

export function installBulkExport(): void {
  window.__PBR_BULK__ = {
    runFromManifest,
  }
  console.log('[PBR bulk] window.__PBR_BULK__.runFromManifest is ready.')
}
