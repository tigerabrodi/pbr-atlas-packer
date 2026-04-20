import { MAP_TYPES, detectMapTypeFromFilename, type MapType } from './pbr'

export type MaterialOrigin = 'fal-json' | 'url-set' | 'upload'

export type LoadedTexture = {
  image: HTMLImageElement
  objectUrl: string
  sourceLabel: string
}

export type MaterialRecord = {
  id: string
  name: string
  origin: MaterialOrigin
  maps: Record<MapType, LoadedTexture>
}

export type UploadAssignment = {
  file: File
  mapType: MapType | ''
}

type CreateMaterialFromUrlsInput = {
  name: string
  origin: Exclude<MaterialOrigin, 'upload'>
  mapUrls: Record<MapType, string>
}

function assertMaterialName(name: string): string {
  const trimmedName = name.trim()
  if (!trimmedName) {
    throw new Error('Material name is required.')
  }

  return trimmedName
}

async function decodeImage(objectUrl: string): Promise<HTMLImageElement> {
  const image = new Image()
  image.decoding = 'async'
  image.src = objectUrl
  await image.decode()
  return image
}

async function loadTextureFromBlob(
  blob: Blob,
  sourceLabel: string
): Promise<LoadedTexture> {
  const objectUrl = URL.createObjectURL(blob)

  try {
    const image = await decodeImage(objectUrl)
    return {
      image,
      objectUrl,
      sourceLabel,
    }
  } catch (error) {
    URL.revokeObjectURL(objectUrl)
    throw error
  }
}

async function loadTextureFromUrl(url: string): Promise<LoadedTexture> {
  const response = await fetch(url)
  if (!response.ok) {
    throw new Error(`Could not load ${url}.`)
  }

  const blob = await response.blob()
  return loadTextureFromBlob(blob, url)
}

async function loadTextureFromFile(file: File): Promise<LoadedTexture> {
  return loadTextureFromBlob(file, file.name)
}

function cleanupLoadedTextures(textures: Array<LoadedTexture>): void {
  textures.forEach((texture) => {
    URL.revokeObjectURL(texture.objectUrl)
  })
}

function buildTextureMap(
  textures: Array<readonly [MapType, LoadedTexture]>
): Record<MapType, LoadedTexture> {
  return Object.fromEntries(textures) as Record<MapType, LoadedTexture>
}

export async function createMaterialFromUrls({
  name,
  origin,
  mapUrls,
}: CreateMaterialFromUrlsInput): Promise<MaterialRecord> {
  const materialName = assertMaterialName(name)
  const results = await Promise.allSettled(
    MAP_TYPES.map(async (mapType) => {
      const texture = await loadTextureFromUrl(mapUrls[mapType])
      return [mapType, texture] as const
    })
  )

  const fulfilledResults = results.filter(
    (
      result
    ): result is PromiseFulfilledResult<readonly [MapType, LoadedTexture]> =>
      result.status === 'fulfilled'
  )

  const failedResult = results.find(
    (result): result is PromiseRejectedResult => result.status === 'rejected'
  )

  if (failedResult) {
    cleanupLoadedTextures(fulfilledResults.map((result) => result.value[1]))
    throw failedResult.reason instanceof Error
      ? failedResult.reason
      : new Error('Could not load one of the texture URLs.')
  }

  return {
    id: crypto.randomUUID(),
    name: materialName,
    origin,
    maps: buildTextureMap(fulfilledResults.map((result) => result.value)),
  }
}

function getDetectedFileAssignments(files: Array<File>): Record<MapType, File> {
  const assignments: Array<UploadAssignment> = files.map((file) => ({
    file,
    mapType: detectMapTypeFromFilename(file.name) ?? '',
  }))

  return buildUploadFileMap(assignments)
}

export function buildUploadFileMap(
  assignments: Array<UploadAssignment>
): Record<MapType, File> {
  const assignedFiles = {} as Partial<Record<MapType, File>>

  assignments.forEach(({ file, mapType }) => {
    if (!mapType) {
      throw new Error(`Choose a map type for ${file.name}.`)
    }

    if (assignedFiles[mapType]) {
      throw new Error(`More than one file is assigned to ${mapType}.`)
    }

    assignedFiles[mapType] = file
  })

  const missingMapType = MAP_TYPES.find((mapType) => !assignedFiles[mapType])
  if (missingMapType) {
    throw new Error(`Missing ${missingMapType} file.`)
  }

  return assignedFiles as Record<MapType, File>
}

export function getSuggestedUploadAssignments(
  files: Array<File>
): Array<UploadAssignment> {
  return files.map((file) => {
    const detectedMapType = detectMapTypeFromFilename(file.name)
    return {
      file,
      mapType: detectedMapType ?? '',
    }
  })
}

export async function createMaterialFromFiles(
  name: string,
  files: Array<File> | Record<MapType, File>
): Promise<MaterialRecord> {
  const materialName = assertMaterialName(name)
  const fileAssignments = Array.isArray(files)
    ? getDetectedFileAssignments(files)
    : files
  const results = await Promise.allSettled(
    MAP_TYPES.map(async (mapType) => {
      const texture = await loadTextureFromFile(fileAssignments[mapType])
      return [mapType, texture] as const
    })
  )

  const fulfilledResults = results.filter(
    (
      result
    ): result is PromiseFulfilledResult<readonly [MapType, LoadedTexture]> =>
      result.status === 'fulfilled'
  )

  const failedResult = results.find(
    (result): result is PromiseRejectedResult => result.status === 'rejected'
  )

  if (failedResult) {
    cleanupLoadedTextures(fulfilledResults.map((result) => result.value[1]))
    throw failedResult.reason instanceof Error
      ? failedResult.reason
      : new Error('Could not load one of the uploaded files.')
  }

  return {
    id: crypto.randomUUID(),
    name: materialName,
    origin: 'upload',
    maps: buildTextureMap(fulfilledResults.map((result) => result.value)),
  }
}

export function releaseMaterial(material: MaterialRecord): void {
  MAP_TYPES.forEach((mapType) => {
    URL.revokeObjectURL(material.maps[mapType].objectUrl)
  })
}
