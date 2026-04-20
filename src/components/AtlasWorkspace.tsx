import { useEffect, useRef } from 'react'
import { drawLayerPreviewToCanvas, type ExportProgress } from '@/lib/atlas'
import { MAP_TYPES, type MapType, type Settings } from '@/lib/pbr'
import type { MaterialRecord } from '@/lib/materials'

type AtlasWorkspaceProps = {
  exportProgress: ExportProgress | null
  isExporting: boolean
  materials: Array<MaterialRecord>
  onExport: () => Promise<void>
  onSelectMapType: (mapType: MapType) => void
  onSettingsChange: (settings: Settings) => void
  selectedLayer: number | null
  selectedMapType: MapType
  selectedMaterial: MaterialRecord | null
  settings: Settings
}

const MAP_LABELS: Record<MapType, string> = {
  basecolor: 'Base color',
  normal: 'Normal',
  roughness: 'Roughness',
  metalness: 'Metalness',
  height: 'Height',
}

export function AtlasWorkspace({
  exportProgress,
  isExporting,
  materials,
  onExport,
  onSelectMapType,
  onSettingsChange,
  selectedLayer,
  selectedMapType,
  selectedMaterial,
  settings,
}: AtlasWorkspaceProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const progressPercent = exportProgress
    ? Math.round(
        (exportProgress.completedMaps / Math.max(1, exportProgress.totalMaps)) *
          100
      )
    : 0

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) {
      return
    }

    drawLayerPreviewToCanvas({
      canvas,
      cellSize: settings.cellSize,
      layerCount: materials.length,
      mapType: selectedMapType,
      material: selectedMaterial,
      selectedLayer,
    })
  }, [
    materials.length,
    selectedLayer,
    selectedMapType,
    selectedMaterial,
    settings.cellSize,
  ])

  return (
    <div className="space-y-5">
      <section className="panel space-y-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-1">
            <p className="eyebrow">Texture array preview</p>
            <h2 className="panel-title">
              One image per layer. Same size across all materials.
            </h2>
          </div>

          <div className="flex flex-wrap gap-2">
            {MAP_TYPES.map((mapType) => {
              const isSelected = mapType === selectedMapType

              return (
                <button
                  className={`rounded-full px-4 py-2 text-sm font-semibold transition ${
                    isSelected
                      ? 'bg-slate-900 text-white shadow-[0_10px_24px_rgba(15,23,42,0.24)]'
                      : 'bg-white text-slate-700 hover:bg-slate-100'
                  }`}
                  key={mapType}
                  onClick={() => onSelectMapType(mapType)}
                  type="button"
                >
                  {MAP_LABELS[mapType]}
                </button>
              )
            })}
          </div>
        </div>

        <div className="rounded-[2rem] border border-slate-200 bg-[linear-gradient(135deg,rgba(255,255,255,0.96),rgba(242,236,221,0.72))] p-4 shadow-inner">
          <canvas
            aria-label="Texture array preview canvas"
            className="w-full rounded-[1.5rem] bg-[#f6efe2] shadow-[0_18px_40px_rgba(15,23,42,0.14)]"
            ref={canvasRef}
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <article className="metric-card">
            <p className="metric-label">Layers</p>
            <p className="metric-value">{materials.length}</p>
          </article>
          <article className="metric-card">
            <p className="metric-label">Selected layer</p>
            <p className="metric-value">
              {selectedLayer === null ? 'None' : selectedLayer}
            </p>
          </article>
          <article className="metric-card">
            <p className="metric-label">Texture size</p>
            <p className="metric-value">{settings.cellSize}px</p>
          </article>
        </div>
      </section>

      <section className="panel space-y-4">
        <div className="space-y-1">
          <p className="eyebrow">Export settings</p>
          <h2 className="panel-title">
            The tool writes five KTX2 texture arrays.
          </h2>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <label className="field">
            <span>Cell size</span>
            <select
              className="input"
              onChange={(event) =>
                onSettingsChange({
                  ...settings,
                  cellSize: Number(event.target.value) as Settings['cellSize'],
                })
              }
              value={settings.cellSize}
            >
              <option value={256}>256</option>
              <option value={512}>512</option>
              <option value={1024}>1024</option>
            </select>
          </label>

          <label className="field">
            <span>Mipmaps</span>
            <select
              className="input"
              onChange={(event) =>
                onSettingsChange({
                  ...settings,
                  generateMipmaps: event.target.value === 'true',
                })
              }
              value={String(settings.generateMipmaps)}
            >
              <option value="true">On</option>
              <option value="false">Off</option>
            </select>
          </label>
        </div>

        <div className="flex flex-col gap-3 rounded-[1.6rem] border border-amber-200 bg-amber-50 px-4 py-4 text-sm text-amber-950 lg:flex-row lg:items-center lg:justify-between">
          <p>
            The export includes `basecolor.ktx2`. `normal.ktx2`.
            `roughness.ktx2`. `metalness.ktx2`. `height.ktx2`. And `atlas.json`.
          </p>
          <button
            className="action-button min-w-52"
            disabled={isExporting}
            onClick={() => void onExport()}
            type="button"
          >
            {isExporting ? 'Exporting texture arrays' : 'Export texture arrays'}
          </button>
        </div>

        {exportProgress ? (
          <div className="rounded-[1.5rem] border border-slate-200 bg-white/75 px-4 py-4">
            <div className="flex items-center justify-between gap-4 text-sm font-semibold text-slate-700">
              <p>{exportProgress.label}</p>
              <p>{progressPercent}%</p>
            </div>
            <div className="mt-3 h-3 overflow-hidden rounded-full bg-slate-200">
              <div
                className="h-full rounded-full bg-[linear-gradient(90deg,#f59e0b,#0f172a)] transition-[width] duration-300"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </div>
        ) : null}
      </section>
    </div>
  )
}
