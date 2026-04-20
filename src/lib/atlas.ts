import JSZip from 'jszip'
import type { MaterialRecord } from './materials'
import { encodeKtx2TextureArray } from './ktx'
import { resampleNormalMapPixels } from './normalMap'
import {
  MAP_TYPES,
  buildTextureArrayMetadata,
  getMipLevelSizes,
  type MapType,
  type Settings,
  type TextureArrayMetadata,
} from './pbr'

type DrawLayerPreviewInput = {
  canvas: HTMLCanvasElement
  cellSize: number
  layerCount: number
  mapType: MapType
  material: MaterialRecord | null
  selectedLayer: number | null
}

type ExportTextureArrayBundleInput = {
  materials: Array<MaterialRecord>
  onProgress?: (progress: ExportProgress) => void
  settings: Settings
}

type ExportedFileSummary = {
  name: string
  size: number
}

type ExportTextureArrayBundleResult = {
  blob: Blob
  fileNames: Array<string>
  fileSummaries: Array<ExportedFileSummary>
  metadata: TextureArrayMetadata
  zipBytes: number
}

export type ExportProgress = {
  completedMaps: number
  currentMapType: MapType | null
  label: string
  phase: 'preparing' | 'rendering' | 'encoding' | 'zipping' | 'done'
  totalMaps: number
}

function getCanvasContext(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const context = canvas.getContext('2d')
  if (!context) {
    throw new Error('Canvas 2D is not available in this browser.')
  }

  return context
}

function createCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas
}

function reportProgress(
  onProgress: ExportTextureArrayBundleInput['onProgress'],
  progress: ExportProgress
): void {
  onProgress?.(progress)
}

function drawEmptyPreview(canvas: HTMLCanvasElement): void {
  const context = getCanvasContext(canvas)
  canvas.width = 1024
  canvas.height = 1024
  context.clearRect(0, 0, canvas.width, canvas.height)
  context.fillStyle = '#f6efe2'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.fillStyle = '#45516f'
  context.font = '600 42px Avenir Next'
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.fillText(
    'Add materials to preview the texture array.',
    canvas.width / 2,
    canvas.height / 2
  )
}

function createResizedLayerCanvas(
  image: CanvasImageSource,
  cellSize: number
): HTMLCanvasElement {
  const canvas = createCanvas(cellSize, cellSize)
  const context = getCanvasContext(canvas)
  context.clearRect(0, 0, cellSize, cellSize)
  context.imageSmoothingEnabled = true
  context.imageSmoothingQuality = 'high'
  context.drawImage(image, 0, 0, cellSize, cellSize)
  return canvas
}

function createImageData(
  width: number,
  height: number,
  data: Uint8ClampedArray
): ImageData {
  return new ImageData(Uint8ClampedArray.from(data), width, height)
}

function readImagePixels(image: HTMLImageElement): ImageData {
  const width = image.naturalWidth || image.width
  const height = image.naturalHeight || image.height
  const canvas = createCanvas(width, height)
  const context = getCanvasContext(canvas)
  context.clearRect(0, 0, width, height)
  context.drawImage(image, 0, 0, width, height)
  return context.getImageData(0, 0, width, height)
}

function generateMipLevels(sourceCanvas: HTMLCanvasElement): Array<ImageData> {
  const mipSizes = getMipLevelSizes(sourceCanvas.width, sourceCanvas.height)
  const sourceContext = getCanvasContext(sourceCanvas)
  const mipLevels: Array<ImageData> = [
    sourceContext.getImageData(0, 0, sourceCanvas.width, sourceCanvas.height),
  ]

  let currentCanvas = sourceCanvas
  for (const size of mipSizes.slice(1)) {
    const nextCanvas = createCanvas(size.width, size.height)
    const nextContext = getCanvasContext(nextCanvas)
    nextContext.imageSmoothingEnabled = true
    nextContext.imageSmoothingQuality = 'high'
    nextContext.drawImage(currentCanvas, 0, 0, size.width, size.height)
    mipLevels.push(nextContext.getImageData(0, 0, size.width, size.height))
    currentCanvas = nextCanvas
  }

  return mipLevels
}

function generateNormalMipLevels(baseLevel: ImageData): Array<ImageData> {
  const mipSizes = getMipLevelSizes(baseLevel.width, baseLevel.height)
  const mipLevels = [baseLevel]

  let currentLevel = baseLevel
  for (const size of mipSizes.slice(1)) {
    const nextLevelPixels = resampleNormalMapPixels({
      source: currentLevel.data,
      sourceHeight: currentLevel.height,
      sourceWidth: currentLevel.width,
      targetHeight: size.height,
      targetWidth: size.width,
    })

    currentLevel = createImageData(size.width, size.height, nextLevelPixels)
    mipLevels.push(currentLevel)
  }

  return mipLevels
}

function createLayerMipChain(
  image: HTMLImageElement,
  mapType: MapType,
  cellSize: number,
  includeMipmaps: boolean
): Array<ImageData> {
  if (mapType === 'normal') {
    const sourceImage = readImagePixels(image)
    const baseLevelPixels = resampleNormalMapPixels({
      source: sourceImage.data,
      sourceHeight: sourceImage.height,
      sourceWidth: sourceImage.width,
      targetHeight: cellSize,
      targetWidth: cellSize,
    })
    const baseLevel = createImageData(cellSize, cellSize, baseLevelPixels)

    if (!includeMipmaps) {
      return [baseLevel]
    }

    return generateNormalMipLevels(baseLevel)
  }

  const layerCanvas = createResizedLayerCanvas(image, cellSize)
  if (!includeMipmaps) {
    const context = getCanvasContext(layerCanvas)
    return [context.getImageData(0, 0, cellSize, cellSize)]
  }

  return generateMipLevels(layerCanvas)
}

function createLayerPreviewBackdrop(
  context: CanvasRenderingContext2D,
  width: number,
  height: number
): void {
  context.fillStyle = '#f6efe2'
  context.fillRect(0, 0, width, height)
  context.fillStyle = 'rgba(15, 23, 42, 0.09)'
  context.fillRect(92, 108, width - 184, height - 184)
  context.fillStyle = 'rgba(15, 23, 42, 0.06)'
  context.fillRect(64, 76, width - 184, height - 184)
}

export function drawLayerPreviewToCanvas({
  canvas,
  cellSize,
  layerCount,
  mapType,
  material,
  selectedLayer,
}: DrawLayerPreviewInput): void {
  if (!material || selectedLayer === null) {
    drawEmptyPreview(canvas)
    return
  }

  canvas.width = Math.max(cellSize, 512)
  canvas.height = Math.max(cellSize, 512)
  const context = getCanvasContext(canvas)
  context.clearRect(0, 0, canvas.width, canvas.height)
  createLayerPreviewBackdrop(context, canvas.width, canvas.height)

  const inset = Math.max(56, Math.floor(canvas.width * 0.1))
  const imageSize = Math.min(
    canvas.width - inset * 2,
    canvas.height - inset * 2
  )
  const x = Math.round((canvas.width - imageSize) / 2)
  const y = Math.round((canvas.height - imageSize) / 2)

  context.imageSmoothingEnabled = true
  context.imageSmoothingQuality = 'high'
  context.drawImage(material.maps[mapType].image, x, y, imageSize, imageSize)

  context.strokeStyle = 'rgba(15, 23, 42, 0.2)'
  context.lineWidth = Math.max(2, imageSize * 0.008)
  context.strokeRect(x, y, imageSize, imageSize)

  context.fillStyle = 'rgba(15, 23, 42, 0.82)'
  context.fillRect(x, y + imageSize - 88, imageSize, 88)

  context.fillStyle = '#ffffff'
  context.textAlign = 'left'
  context.textBaseline = 'top'
  context.font = '600 24px Avenir Next'
  context.fillText(material.name, x + 24, y + imageSize - 64)
  context.font = '500 18px Avenir Next'
  context.fillText(
    `Layer ${selectedLayer} of ${Math.max(0, layerCount - 1)}`,
    x + 24,
    y + imageSize - 34
  )
}

async function createTextureArrayPayload(
  mapType: MapType,
  materials: Array<MaterialRecord>,
  settings: Settings
): Promise<Blob> {
  const layerMipChains = materials.map((material) =>
    createLayerMipChain(
      material.maps[mapType].image,
      mapType,
      settings.cellSize,
      settings.generateMipmaps
    )
  )

  const encodedTexture = await encodeKtx2TextureArray(layerMipChains, mapType)
  return new Blob([encodedTexture], { type: 'image/ktx2' })
}

function createFilename(mapType: MapType): string {
  return `${mapType}.ktx2`
}

export async function exportTextureArrayBundle({
  materials,
  onProgress,
  settings,
}: ExportTextureArrayBundleInput): Promise<ExportTextureArrayBundleResult> {
  if (materials.length === 0) {
    throw new Error('Add at least one material before exporting.')
  }

  const zip = new JSZip()
  const metadata = buildTextureArrayMetadata({
    materialNames: materials.map((material) => material.name),
    settings,
  })
  const fileNames: Array<string> = []
  const fileSummaries: Array<ExportedFileSummary> = []

  reportProgress(onProgress, {
    completedMaps: 0,
    currentMapType: null,
    label: 'Preparing the texture array bundle.',
    phase: 'preparing',
    totalMaps: MAP_TYPES.length,
  })

  await MAP_TYPES.reduce<Promise<void>>(
    async (previousStep, mapType, index) => {
      await previousStep

      reportProgress(onProgress, {
        completedMaps: index,
        currentMapType: mapType,
        label: `Preparing ${mapType} layer data.`,
        phase: 'rendering',
        totalMaps: MAP_TYPES.length,
      })

      reportProgress(onProgress, {
        completedMaps: index,
        currentMapType: mapType,
        label: `Encoding ${mapType}.ktx2 with ${materials.length} layers.`,
        phase: 'encoding',
        totalMaps: MAP_TYPES.length,
      })

      await new Promise((resolve) => window.setTimeout(resolve, 0))
      const payload = await createTextureArrayPayload(
        mapType,
        materials,
        settings
      )
      const filename = createFilename(mapType)

      zip.file(filename, payload)
      fileNames.push(filename)
      fileSummaries.push({
        name: filename,
        size: payload.size,
      })
    },
    Promise.resolve()
  )

  const metadataText = JSON.stringify(metadata, null, 2)
  zip.file('atlas.json', metadataText)
  fileNames.push('atlas.json')
  fileSummaries.push({
    name: 'atlas.json',
    size: new Blob([metadataText], { type: 'application/json' }).size,
  })

  reportProgress(onProgress, {
    completedMaps: MAP_TYPES.length,
    currentMapType: null,
    label: 'Writing the texture array zip file.',
    phase: 'zipping',
    totalMaps: MAP_TYPES.length,
  })

  const bundleBlob = await zip.generateAsync({ type: 'blob' })

  reportProgress(onProgress, {
    completedMaps: MAP_TYPES.length,
    currentMapType: null,
    label: 'Texture array bundle ready.',
    phase: 'done',
    totalMaps: MAP_TYPES.length,
  })

  return {
    blob: bundleBlob,
    fileNames,
    fileSummaries,
    metadata,
    zipBytes: bundleBlob.size,
  }
}
