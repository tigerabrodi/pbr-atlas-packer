import { useEffect, useRef, useState } from 'react'
import { AddMaterialForms } from '@/components/AddMaterialForms'
import { AtlasWorkspace } from '@/components/AtlasWorkspace'
import { MaterialSidebar } from '@/components/MaterialSidebar'
import { exportTextureArrayBundle, type ExportProgress } from '@/lib/atlas'
import {
  createMaterialFromFiles,
  createMaterialFromUrls,
  releaseMaterial,
  type MaterialRecord,
} from '@/lib/materials'
import {
  buildTextureArrayMetadata,
  extractMapsFromFalResponse,
  type MapType,
  type Settings,
  type TextureArrayMetadata,
} from '@/lib/pbr'

type DebugState = {
  isKtx2ArrayReady: true
  lastExportMetadata: TextureArrayMetadata | null
  lastExportSummary: {
    fileNames: Array<string>
    fileSummaries: Array<{ name: string; size: number }>
    zipBytes: number
  } | null
  materialCount: number
  materialNames: Array<string>
  metadata: TextureArrayMetadata | null
  selectedMaterialName: string | null
  settings: Settings
  textureArray: {
    cellSize: number
    layerCount: number
    layers: Record<string, { layer: number }>
    selectedLayer: number | null
    selectedMapType: MapType
  }
}

declare global {
  interface Window {
    __PBR_ATLAS_PACKER__?: DebugState
    __PBR_ATLAS_PACKER_DEBUG__?: {
      exportBundle: () => Promise<{
        fileNames: Array<string>
        fileSummaries: Array<{ name: string; size: number }>
        metadata: TextureArrayMetadata
        zipBytes: number
      }>
    }
  }
}

const INITIAL_SETTINGS: Settings = {
  cellSize: 1024,
  generateMipmaps: true,
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong.'
}

function normalizeMaterialName(name: string): string {
  return name.trim().toLowerCase()
}

function downloadBlob(blob: Blob, filename: string): void {
  const downloadUrl = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = downloadUrl
  anchor.download = filename
  anchor.click()
  window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 0)
}

export function App() {
  const materialsRef = useRef<Array<MaterialRecord>>([])
  const settingsRef = useRef<Settings>(INITIAL_SETTINGS)
  const [materials, setMaterials] = useState<Array<MaterialRecord>>([])
  const [selectedMaterialId, setSelectedMaterialId] = useState<string | null>(
    null
  )
  const [selectedMapType, setSelectedMapType] = useState<MapType>('basecolor')
  const [settings, setSettings] = useState<Settings>(INITIAL_SETTINGS)
  const [statusMessage, setStatusMessage] = useState(
    'Paste fal JSON. Paste direct URLs. Or upload local maps to start packing.'
  )
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [isBusy, setIsBusy] = useState(false)
  const [isExporting, setIsExporting] = useState(false)
  const [lastExportMetadata, setLastExportMetadata] =
    useState<TextureArrayMetadata | null>(null)
  const [lastExportSummary, setLastExportSummary] = useState<{
    fileNames: Array<string>
    fileSummaries: Array<{ name: string; size: number }>
    zipBytes: number
  } | null>(null)
  const [exportProgress, setExportProgress] = useState<ExportProgress | null>(
    null
  )

  const selectedMaterial =
    materials.find((material) => material.id === selectedMaterialId) ?? null
  const selectedLayer = selectedMaterialId
    ? materials.findIndex((material) => material.id === selectedMaterialId)
    : -1
  const selectedLayerOrNull = selectedLayer >= 0 ? selectedLayer : null
  const metadata =
    materials.length > 0
      ? buildTextureArrayMetadata({
          materialNames: materials.map((material) => material.name),
          settings,
        })
      : null

  useEffect(() => {
    materialsRef.current = materials
  }, [materials])

  useEffect(() => {
    settingsRef.current = settings
  }, [settings])

  useEffect(() => {
    return () => {
      materialsRef.current.forEach((material) => {
        releaseMaterial(material)
      })
    }
  }, [])

  useEffect(() => {
    window.__PBR_ATLAS_PACKER__ = {
      isKtx2ArrayReady: true,
      lastExportMetadata,
      lastExportSummary,
      materialCount: materials.length,
      materialNames: materials.map((material) => material.name),
      metadata,
      selectedMaterialName: selectedMaterial?.name ?? null,
      settings,
      textureArray: {
        cellSize: settings.cellSize,
        layerCount: materials.length,
        layers: metadata?.materials ?? {},
        selectedLayer: selectedLayerOrNull,
        selectedMapType,
      },
    }
    window.__PBR_ATLAS_PACKER_DEBUG__ = {
      exportBundle: async () => {
        const result = await exportTextureArrayBundle({
          materials: materialsRef.current,
          settings: settingsRef.current,
        })

        return {
          fileNames: result.fileNames,
          fileSummaries: result.fileSummaries,
          metadata: result.metadata,
          zipBytes: result.zipBytes,
        }
      },
    }
  }, [
    lastExportMetadata,
    lastExportSummary,
    materials,
    metadata,
    selectedLayerOrNull,
    selectedMapType,
    selectedMaterial,
    settings,
  ])

  function assertUniqueMaterialName(name: string): void {
    const normalizedName = normalizeMaterialName(name)
    const hasDuplicateName = materials.some(
      (material) => normalizeMaterialName(material.name) === normalizedName
    )

    if (hasDuplicateName) {
      throw new Error('Material names must be unique.')
    }
  }

  async function handleAddFromFal(
    name: string,
    jsonText: string
  ): Promise<void> {
    setIsBusy(true)
    setErrorMessage(null)

    try {
      assertUniqueMaterialName(name)
      const parsedJson = JSON.parse(jsonText) as unknown
      const mapUrls = extractMapsFromFalResponse(parsedJson)
      if (!mapUrls) {
        throw new Error('The fal JSON is missing one or more required maps.')
      }

      const material = await createMaterialFromUrls({
        name,
        origin: 'fal-json',
        mapUrls,
      })

      setMaterials((current) => [...current, material])
      setSelectedMaterialId(material.id)
      setStatusMessage(`Added ${material.name} from fal JSON.`)
    } catch (error) {
      setErrorMessage(getErrorMessage(error))
      throw error
    } finally {
      setIsBusy(false)
    }
  }

  async function handleAddFromUrls(
    name: string,
    mapUrls: Record<MapType, string>
  ): Promise<void> {
    setIsBusy(true)
    setErrorMessage(null)

    try {
      assertUniqueMaterialName(name)
      const hasBlankUrl = Object.values(mapUrls).some((url) => !url.trim())
      if (hasBlankUrl) {
        throw new Error('Every map URL is required.')
      }

      const material = await createMaterialFromUrls({
        name,
        origin: 'url-set',
        mapUrls,
      })

      setMaterials((current) => [...current, material])
      setSelectedMaterialId(material.id)
      setStatusMessage(`Added ${material.name} from direct URLs.`)
    } catch (error) {
      setErrorMessage(getErrorMessage(error))
      throw error
    } finally {
      setIsBusy(false)
    }
  }

  async function handleAddFromFiles(
    name: string,
    files: Record<MapType, File>
  ): Promise<void> {
    setIsBusy(true)
    setErrorMessage(null)

    try {
      assertUniqueMaterialName(name)
      const material = await createMaterialFromFiles(name, files)
      setMaterials((current) => [...current, material])
      setSelectedMaterialId(material.id)
      setStatusMessage(`Added ${material.name} from local files.`)
    } catch (error) {
      setErrorMessage(getErrorMessage(error))
      throw error
    } finally {
      setIsBusy(false)
    }
  }

  function handleDeleteMaterial(materialId: string): void {
    const materialToDelete = materials.find(
      (material) => material.id === materialId
    )
    if (!materialToDelete) {
      return
    }

    const remainingMaterials = materials.filter(
      (material) => material.id !== materialId
    )
    const nextSelectedMaterialId =
      selectedMaterialId === materialId
        ? (remainingMaterials[0]?.id ?? null)
        : selectedMaterialId

    setMaterials((current) =>
      current.filter((material) => material.id !== materialId)
    )
    setSelectedMaterialId(nextSelectedMaterialId)
    setStatusMessage(`Removed ${materialToDelete.name}.`)
    setErrorMessage(null)
    window.setTimeout(() => {
      releaseMaterial(materialToDelete)
    }, 0)
  }

  async function handleExport(): Promise<void> {
    setIsExporting(true)
    setErrorMessage(null)
    setExportProgress({
      completedMaps: 0,
      currentMapType: null,
      label: 'Preparing the texture array bundle.',
      phase: 'preparing',
      totalMaps: 5,
    })

    try {
      const result = await exportTextureArrayBundle({
        materials,
        onProgress: setExportProgress,
        settings,
      })

      downloadBlob(result.blob, 'pbr-texture-arrays.zip')
      setLastExportMetadata(result.metadata)
      setLastExportSummary({
        fileNames: result.fileNames,
        fileSummaries: result.fileSummaries,
        zipBytes: result.zipBytes,
      })
      setStatusMessage(
        `Exported ${result.fileNames.length - 1} texture arrays and atlas.json.`
      )
    } catch (error) {
      setErrorMessage(getErrorMessage(error))
    } finally {
      setExportProgress(null)
      setIsExporting(false)
    }
  }

  return (
    <div className="min-h-screen">
      <div className="mx-auto flex min-h-screen w-full max-w-[1700px] flex-col px-4 py-5 sm:px-6 lg:px-8">
        <header className="hero-shell mb-5">
          <div className="space-y-3">
            <p className="eyebrow">PBR Array Packer</p>
            <div className="max-w-4xl space-y-3">
              <h1 className="text-4xl font-semibold tracking-[-0.04em] text-slate-950 sm:text-5xl">
                Pack PBR materials into KTX2 texture arrays.
              </h1>
              <p className="max-w-3xl text-base leading-7 text-slate-700 sm:text-lg">
                Each map type becomes one KTX2 array file. Every material gets
                its own layer index. The export stays aligned across all five
                texture arrays.
              </p>
            </div>
          </div>

          <div className="hero-stats">
            <article className="hero-stat-card">
              <p className="metric-label">Materials</p>
              <p className="hero-stat-value">{materials.length}</p>
            </article>
            <article className="hero-stat-card">
              <p className="metric-label">Layers</p>
              <p className="hero-stat-value">{materials.length}</p>
            </article>
            <article className="hero-stat-card">
              <p className="metric-label">Texture size</p>
              <p className="hero-stat-value">{settings.cellSize}px</p>
            </article>
          </div>
        </header>

        <section className="mb-5 grid gap-4">
          <div className="rounded-[1.8rem] border border-white/70 bg-white/85 px-4 py-4 shadow-[0_20px_60px_rgba(15,23,42,0.08)] backdrop-blur">
            <p className="text-sm font-medium text-slate-700">
              {statusMessage}
            </p>
            {errorMessage ? (
              <p className="mt-2 rounded-2xl border border-rose-200 bg-rose-50 px-3 py-3 text-sm text-rose-800">
                {errorMessage}
              </p>
            ) : null}
          </div>
        </section>

        <main className="grid flex-1 gap-5 xl:grid-cols-[22rem_minmax(0,1fr)_26rem]">
          <AddMaterialForms
            isBusy={isBusy || isExporting}
            onAddFromFal={handleAddFromFal}
            onAddFromFiles={handleAddFromFiles}
            onAddFromUrls={handleAddFromUrls}
          />

          <AtlasWorkspace
            exportProgress={exportProgress}
            isExporting={isExporting}
            materials={materials}
            onExport={handleExport}
            onSelectMapType={setSelectedMapType}
            onSettingsChange={setSettings}
            selectedLayer={selectedLayerOrNull}
            selectedMapType={selectedMapType}
            selectedMaterial={selectedMaterial}
            settings={settings}
          />

          <MaterialSidebar
            materials={materials}
            onDelete={handleDeleteMaterial}
            onSelect={setSelectedMaterialId}
            selectedMaterialId={selectedMaterialId}
          />
        </main>
      </div>
    </div>
  )
}
