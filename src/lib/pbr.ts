export const MAP_TYPES = [
  'basecolor',
  'normal',
  'roughness',
  'metalness',
  'height',
] as const

export type MapType = (typeof MAP_TYPES)[number]

export type Settings = {
  cellSize: 256 | 512 | 1024
  generateMipmaps: boolean
}

export type MaterialLayer = {
  layer: number
}

export type ImageSize = {
  width: number
  height: number
}

export type TextureArrayMetadata = {
  version: 2
  format: 'ktx2_array'
  cellSize: number
  layerCount: number
  mipmaps: boolean
  materials: Record<string, MaterialLayer>
}

type BuildTextureArrayMetadataInput = {
  materialNames: Array<string>
  settings: Settings
}

const FILENAME_KEYWORDS: Record<MapType, Array<string>> = {
  basecolor: [
    'basecolor',
    'basecolour',
    'albedo',
    'diffuse',
    'color',
    'colour',
  ],
  normal: ['normal', 'normalgl', 'normaldx', 'nor'],
  roughness: ['roughness', 'rough', 'glossiness', 'gloss'],
  metalness: ['metalness', 'metallic', 'metal'],
  height: ['height', 'displacement', 'disp', 'bump'],
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

export function isMapType(value: string): value is MapType {
  return MAP_TYPES.some((mapType) => mapType === value)
}

export function extractMapsFromFalResponse(
  json: unknown
): Record<MapType, string> | null {
  if (!isRecord(json)) {
    return null
  }

  const images = json.images
  if (!Array.isArray(images)) {
    return null
  }

  const maps: Partial<Record<MapType, string>> = {}
  for (const entry of images) {
    if (!isRecord(entry)) {
      continue
    }

    const mapType = entry.map_type
    const url = entry.url
    if (typeof mapType !== 'string' || typeof url !== 'string') {
      continue
    }

    if (isMapType(mapType)) {
      maps[mapType] = url
    }
  }

  if (MAP_TYPES.every((mapType) => typeof maps[mapType] === 'string')) {
    return maps as Record<MapType, string>
  }

  return null
}

export function detectMapTypeFromFilename(filename: string): MapType | null {
  const normalized = filename.toLowerCase().replace(/[^a-z0-9]+/g, ' ')
  const tokens = normalized.split(/\s+/).filter(Boolean)

  const matches = MAP_TYPES.filter((mapType) =>
    FILENAME_KEYWORDS[mapType].some((keyword) => tokens.includes(keyword))
  )

  if (matches.length !== 1) {
    return null
  }

  return matches[0]
}

export function getMaterialLayer(index: number): MaterialLayer {
  return { layer: index }
}

export function getMipLevelSizes(
  width: number,
  height: number
): Array<ImageSize> {
  if (width < 1 || height < 1) {
    return []
  }

  const sizes: Array<ImageSize> = []
  let currentWidth = width
  let currentHeight = height

  while (true) {
    sizes.push({
      width: currentWidth,
      height: currentHeight,
    })

    if (currentWidth === 1 && currentHeight === 1) {
      return sizes
    }

    currentWidth = Math.max(1, currentWidth >> 1)
    currentHeight = Math.max(1, currentHeight >> 1)
  }
}

export function buildTextureArrayMetadata({
  materialNames,
  settings,
}: BuildTextureArrayMetadataInput): TextureArrayMetadata {
  const materials = Object.fromEntries(
    materialNames.map((materialName, index) => [
      materialName,
      getMaterialLayer(index),
    ])
  )

  return {
    version: 2,
    format: 'ktx2_array',
    cellSize: settings.cellSize,
    layerCount: materialNames.length,
    mipmaps: settings.generateMipmaps,
    materials,
  }
}
