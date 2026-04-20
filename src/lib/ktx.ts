import type { MapType } from './pbr'

type KtxTextureCreateInfo = {
  vkFormat: number
  baseWidth: number
  baseHeight: number
  baseDepth: number
  numDimensions: number
  numLevels: number
  numLayers: number
  numFaces: number
  isArray: boolean
  generateMipmaps: boolean
  delete?: () => void
}

type KtxBasisParams = {
  compressionLevel: number
  normalMap: boolean
  noSSE: boolean
  qualityLevel: number
  threadCount: number
  uastc: boolean
  uastcFlags: number
  uastcRDO: boolean
  uastcRDOQualityScalar: number
  verbose: boolean
  delete?: () => void
}

type KtxTexture = {
  OETF?: number
  primaries?: number
  compressBasis: (params: KtxBasisParams) => number
  delete?: () => void
  setImageFromMemory: (
    level: number,
    layer: number,
    faceSlice: number,
    imageData: ArrayBufferView
  ) => number
  writeToMemory: () => Uint8Array
}

type KtxModule = {
  basisParams: new () => KtxBasisParams
  ETC1S_DEFAULT_COMPRESSION_LEVEL: number
  error_code: {
    SUCCESS: number
  }
  GL?: {
    createContext: (
      canvas: HTMLCanvasElement,
      options: { majorVersion: number; minorVersion?: number }
    ) => number
    makeContextCurrent: (handle: number) => void
  }
  khr_df_primaries: {
    BT709: number
    SRGB: number
  }
  khr_df_transfer: {
    LINEAR: number
    SRGB: number
  }
  pack_uastc_flag_bits: {
    LEVEL_DEFAULT: number
  }
  texture: new (createInfo: KtxTextureCreateInfo, storage: number) => KtxTexture
  TextureCreateStorageEnum: {
    ALLOC_STORAGE: number
  }
  textureCreateInfo: new () => KtxTextureCreateInfo
  VkFormat: {
    R8G8B8A8_SRGB: number
    R8G8B8A8_UNORM: number
  }
}

declare global {
  interface Window {
    createKtxModule?: (options?: {
      locateFile?: (path: string, scriptDirectory: string) => string
      preinitializedWebGLContext?: WebGL2RenderingContext
    }) => Promise<KtxModule>
  }
}

const KTX_SCRIPT_ID = 'pbr-atlas-libktx'
const KTX_SCRIPT_URL = '/vendor/libktx/libktx.js'

let ktxModulePromise: Promise<KtxModule> | null = null

function createHiddenCanvas(): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = 1
  canvas.height = 1
  return canvas
}

function getThreadCount(): number {
  return Math.max(1, Math.min(4, navigator.hardwareConcurrency || 1))
}

function ensureKtxScript(): Promise<void> {
  if (window.createKtxModule) {
    return Promise.resolve()
  }

  return new Promise((resolve, reject) => {
    const existingScript = document.getElementById(
      KTX_SCRIPT_ID
    ) as HTMLScriptElement | null

    if (existingScript) {
      existingScript.addEventListener('load', () => resolve(), { once: true })
      existingScript.addEventListener(
        'error',
        () => reject(new Error('Could not load the libktx script.')),
        { once: true }
      )
      return
    }

    const script = document.createElement('script')
    script.id = KTX_SCRIPT_ID
    script.src = KTX_SCRIPT_URL
    script.async = true
    script.onload = () => resolve()
    script.onerror = () =>
      reject(new Error('Could not load the libktx browser wrapper.'))
    document.head.append(script)
  })
}

async function getKtxModule(): Promise<KtxModule> {
  if (ktxModulePromise) {
    return ktxModulePromise
  }

  ktxModulePromise = (async () => {
    await ensureKtxScript()

    if (!window.createKtxModule) {
      throw new Error(
        'The libktx browser wrapper did not expose createKtxModule.'
      )
    }

    const canvas = createHiddenCanvas()
    const gl = canvas.getContext('webgl2')
    if (!gl) {
      throw new Error('WebGL2 is required for KTX2 export in this browser.')
    }

    const module = await window.createKtxModule({
      preinitializedWebGLContext: gl,
    })

    if (module.GL) {
      const contextHandle = module.GL.createContext(canvas, { majorVersion: 2 })
      module.GL.makeContextCurrent(contextHandle)
    }

    return module
  })()

  return ktxModulePromise
}

function getVkFormat(module: KtxModule, mapType: MapType): number {
  return mapType === 'basecolor'
    ? module.VkFormat.R8G8B8A8_SRGB
    : module.VkFormat.R8G8B8A8_UNORM
}

function applyTextureColorMetadata(
  module: KtxModule,
  texture: KtxTexture,
  mapType: MapType
): void {
  if (mapType === 'basecolor') {
    texture.OETF = module.khr_df_transfer.SRGB
    texture.primaries =
      module.khr_df_primaries.SRGB ?? module.khr_df_primaries.BT709
    return
  }

  texture.OETF = module.khr_df_transfer.LINEAR
}

function createBasisParams(
  module: KtxModule,
  mapType: MapType
): KtxBasisParams {
  const params = new module.basisParams()
  const isNormalMap = mapType === 'normal'

  params.verbose = false
  params.threadCount = getThreadCount()
  params.noSSE = true
  params.normalMap = isNormalMap
  params.uastc = isNormalMap

  if (isNormalMap) {
    params.uastcFlags = module.pack_uastc_flag_bits.LEVEL_DEFAULT
    params.uastcRDO = true
    params.uastcRDOQualityScalar = 1.25
    return params
  }

  params.compressionLevel = module.ETC1S_DEFAULT_COMPRESSION_LEVEL
  params.qualityLevel = mapType === 'basecolor' ? 200 : 180
  return params
}

function assertKtxSuccess(
  module: KtxModule,
  result: number,
  message: string
): void {
  if (result !== module.error_code.SUCCESS) {
    throw new Error(message)
  }
}

function assertLayerConsistency(layerMipChains: Array<Array<ImageData>>): void {
  if (layerMipChains.length === 0) {
    throw new Error('At least one layer is required for KTX2 array export.')
  }

  const expectedLevelCount = layerMipChains[0]?.length ?? 0
  const expectedWidth = layerMipChains[0]?.[0]?.width ?? 0
  const expectedHeight = layerMipChains[0]?.[0]?.height ?? 0

  if (expectedLevelCount === 0 || expectedWidth === 0 || expectedHeight === 0) {
    throw new Error('Each layer needs at least one valid image level.')
  }

  layerMipChains.forEach((mipChain, layerIndex) => {
    if (mipChain.length !== expectedLevelCount) {
      throw new Error(`Layer ${layerIndex} does not match the mip count.`)
    }

    mipChain.forEach((mipLevel, mipIndex) => {
      const expectedMip = layerMipChains[0]?.[mipIndex]
      if (
        !expectedMip ||
        mipLevel.width !== expectedMip.width ||
        mipLevel.height !== expectedMip.height
      ) {
        throw new Error(
          `Layer ${layerIndex} does not match the size of mip level ${mipIndex}.`
        )
      }
    })
  })
}

export async function encodeKtx2TextureArray(
  layerMipChains: Array<Array<ImageData>>,
  mapType: MapType
): Promise<ArrayBuffer> {
  assertLayerConsistency(layerMipChains)

  const module = await getKtxModule()
  const createInfo = new module.textureCreateInfo()
  const basisParams = createBasisParams(module, mapType)
  const firstMipLevel = layerMipChains[0]?.[0]

  if (!firstMipLevel) {
    throw new Error('Could not read the first layer image.')
  }

  createInfo.vkFormat = getVkFormat(module, mapType)
  createInfo.baseWidth = firstMipLevel.width
  createInfo.baseHeight = firstMipLevel.height
  createInfo.baseDepth = 1
  createInfo.numDimensions = 2
  createInfo.numLevels = layerMipChains[0].length
  createInfo.numLayers = layerMipChains.length
  createInfo.numFaces = 1
  createInfo.isArray = true
  createInfo.generateMipmaps = false

  const texture = new module.texture(
    createInfo,
    module.TextureCreateStorageEnum.ALLOC_STORAGE
  )

  try {
    applyTextureColorMetadata(module, texture, mapType)

    layerMipChains.forEach((mipChain, layerIndex) => {
      mipChain.forEach((mipLevel, mipIndex) => {
        const result = texture.setImageFromMemory(
          mipIndex,
          layerIndex,
          0,
          mipLevel.data
        )

        assertKtxSuccess(
          module,
          result,
          `Could not write mip ${mipIndex} for layer ${layerIndex}.`
        )
      })
    })

    const compressionResult = texture.compressBasis(basisParams)
    assertKtxSuccess(
      module,
      compressionResult,
      `Could not encode the ${mapType} texture array as KTX2.`
    )

    return Uint8Array.from(texture.writeToMemory()).buffer
  } finally {
    texture.delete?.()
    basisParams.delete?.()
    createInfo.delete?.()
  }
}
