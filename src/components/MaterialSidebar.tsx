import { MAP_TYPES, type MapType } from '@/lib/pbr'
import type { MaterialRecord } from '@/lib/materials'

type MaterialSidebarProps = {
  materials: Array<MaterialRecord>
  selectedMaterialId: string | null
  onDelete: (materialId: string) => void
  onSelect: (materialId: string) => void
}

const MAP_LABELS: Record<MapType, string> = {
  basecolor: 'Base color',
  normal: 'Normal',
  roughness: 'Roughness',
  metalness: 'Metalness',
  height: 'Height',
}

export function MaterialSidebar({
  materials,
  selectedMaterialId,
  onDelete,
  onSelect,
}: MaterialSidebarProps) {
  return (
    <div className="space-y-5">
      <section className="panel space-y-3">
        <div className="space-y-1">
          <p className="eyebrow">Materials</p>
          <h2 className="panel-title">Current layer stack.</h2>
        </div>

        {materials.length === 0 ? (
          <p className="rounded-3xl border border-dashed border-slate-300 px-4 py-8 text-center text-sm text-slate-600">
            No materials yet. Add one from fal JSON. URLs. Or local files.
          </p>
        ) : (
          <ul className="space-y-3">
            {materials.map((material, index) => {
              const isSelected = selectedMaterialId === material.id

              return (
                <li
                  className={`rounded-[1.4rem] border px-3 py-3 transition ${
                    isSelected
                      ? 'border-amber-400 bg-amber-50 shadow-[0_12px_30px_rgba(245,158,11,0.16)]'
                      : 'border-slate-200 bg-white/80 hover:border-slate-300'
                  }`}
                  key={material.id}
                >
                  <button
                    className="flex w-full items-center gap-3 text-left"
                    onClick={() => onSelect(material.id)}
                    type="button"
                  >
                    <img
                      alt={`${material.name} base color`}
                      className="h-16 w-16 rounded-2xl border border-slate-200 object-cover"
                      src={material.maps.basecolor.objectUrl}
                    />

                    <div className="min-w-0 flex-1">
                      <p className="truncate text-base font-semibold text-slate-900">
                        {material.name}
                      </p>
                      <p className="text-sm text-slate-500">
                        {material.origin}. Layer {index}
                      </p>
                    </div>
                  </button>

                  <div className="mt-3 flex items-center justify-between gap-3">
                    <p className="text-xs tracking-[0.2em] text-slate-500 uppercase">
                      {MAP_TYPES.length} maps ready
                    </p>
                    <button
                      className="rounded-full border border-slate-300 px-3 py-1 text-sm font-semibold text-slate-700 transition hover:border-slate-900 hover:text-slate-900"
                      onClick={() => onDelete(material.id)}
                      type="button"
                    >
                      Delete
                    </button>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </section>

      {materials.length > 0 && selectedMaterialId ? (
        <section className="panel space-y-3">
          <div className="space-y-1">
            <p className="eyebrow">Selected material</p>
            <h2 className="panel-title">
              {
                materials.find((material) => material.id === selectedMaterialId)
                  ?.name
              }
            </h2>
          </div>

          <div className="grid grid-cols-2 gap-3 xl:grid-cols-3">
            {MAP_TYPES.map((mapType) => {
              const selectedMaterial = materials.find(
                (material) => material.id === selectedMaterialId
              )
              if (!selectedMaterial) {
                return null
              }

              return (
                <article
                  className="rounded-[1.4rem] border border-slate-200 bg-white/80 p-3"
                  key={mapType}
                >
                  <p className="mb-2 text-sm font-semibold text-slate-700">
                    {MAP_LABELS[mapType]}
                  </p>
                  <img
                    alt={`${selectedMaterial.name} ${MAP_LABELS[mapType]}`}
                    className="aspect-square w-full rounded-2xl object-cover"
                    src={selectedMaterial.maps[mapType].objectUrl}
                  />
                </article>
              )
            })}
          </div>
        </section>
      ) : null}
    </div>
  )
}
