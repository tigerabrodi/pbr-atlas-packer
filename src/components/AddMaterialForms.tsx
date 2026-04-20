import { useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { MAP_TYPES, type MapType } from '@/lib/pbr'
import {
  buildUploadFileMap,
  getSuggestedUploadAssignments,
  type UploadAssignment,
} from '@/lib/materials'

type AddMaterialFormsProps = {
  isBusy: boolean
  onAddFromFal: (name: string, jsonText: string) => Promise<void>
  onAddFromFiles: (name: string, files: Record<MapType, File>) => Promise<void>
  onAddFromUrls: (
    name: string,
    mapUrls: Record<MapType, string>
  ) => Promise<void>
}

const MAP_LABELS: Record<MapType, string> = {
  basecolor: 'Base color',
  normal: 'Normal',
  roughness: 'Roughness',
  metalness: 'Metalness',
  height: 'Height',
}

function createEmptyUrlState(): Record<MapType, string> {
  return {
    basecolor: '',
    normal: '',
    roughness: '',
    metalness: '',
    height: '',
  }
}

export function AddMaterialForms({
  isBusy,
  onAddFromFal,
  onAddFromFiles,
  onAddFromUrls,
}: AddMaterialFormsProps) {
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [falName, setFalName] = useState('')
  const [falJson, setFalJson] = useState('')
  const [urlName, setUrlName] = useState('')
  const [urlInputs, setUrlInputs] =
    useState<Record<MapType, string>>(createEmptyUrlState)
  const [uploadName, setUploadName] = useState('')
  const [uploadAssignments, setUploadAssignments] = useState<
    Array<UploadAssignment>
  >([])

  async function handleFalSubmit(
    event: FormEvent<HTMLFormElement>
  ): Promise<void> {
    event.preventDefault()

    try {
      await onAddFromFal(falName, falJson)
      setFalName('')
      setFalJson('')
    } catch {
      return
    }
  }

  async function handleUrlSubmit(
    event: FormEvent<HTMLFormElement>
  ): Promise<void> {
    event.preventDefault()

    try {
      await onAddFromUrls(urlName, urlInputs)
      setUrlName('')
      setUrlInputs(createEmptyUrlState())
    } catch {
      return
    }
  }

  function handleFileSelection(event: ChangeEvent<HTMLInputElement>): void {
    setUploadAssignments(
      getSuggestedUploadAssignments(Array.from(event.target.files ?? []))
    )
  }

  async function handleFileSubmit(
    event: FormEvent<HTMLFormElement>
  ): Promise<void> {
    event.preventDefault()

    try {
      await onAddFromFiles(uploadName, buildUploadFileMap(uploadAssignments))
      setUploadName('')
      setUploadAssignments([])
      if (fileInputRef.current) {
        fileInputRef.current.value = ''
      }
    } catch {
      return
    }
  }

  return (
    <div className="space-y-5">
      <section className="panel space-y-3">
        <div className="space-y-1">
          <p className="eyebrow">Add from fal JSON</p>
          <h2 className="panel-title">Paste the full Patina response.</h2>
        </div>

        <form className="space-y-3" onSubmit={handleFalSubmit}>
          <label className="field">
            <span>Material name</span>
            <input
              className="input"
              disabled={isBusy}
              onChange={(event) => setFalName(event.target.value)}
              placeholder="Stone"
              value={falName}
            />
          </label>

          <label className="field">
            <span>fal JSON</span>
            <textarea
              className="input min-h-36"
              disabled={isBusy}
              onChange={(event) => setFalJson(event.target.value)}
              placeholder='{"images":[...]}'
              value={falJson}
            />
          </label>

          <button className="action-button" disabled={isBusy} type="submit">
            Add from fal JSON
          </button>
        </form>
      </section>

      <section className="panel space-y-3">
        <div className="space-y-1">
          <p className="eyebrow">Add from URLs</p>
          <h2 className="panel-title">Paste one URL per map.</h2>
        </div>

        <form className="space-y-3" onSubmit={handleUrlSubmit}>
          <label className="field">
            <span>Material name</span>
            <input
              className="input"
              disabled={isBusy}
              onChange={(event) => setUrlName(event.target.value)}
              placeholder="Dirt"
              value={urlName}
            />
          </label>

          {MAP_TYPES.map((mapType) => (
            <label className="field" key={mapType}>
              <span>{MAP_LABELS[mapType]} URL</span>
              <input
                className="input"
                disabled={isBusy}
                onChange={(event) =>
                  setUrlInputs((current) => ({
                    ...current,
                    [mapType]: event.target.value,
                  }))
                }
                placeholder={`https://example.com/${mapType}.png`}
                value={urlInputs[mapType]}
              />
            </label>
          ))}

          <button className="action-button" disabled={isBusy} type="submit">
            Add from URLs
          </button>
        </form>
      </section>

      <section className="panel space-y-3">
        <div className="space-y-1">
          <p className="eyebrow">Add from files</p>
          <h2 className="panel-title">Drop in five texture files.</h2>
        </div>

        <form className="space-y-3" onSubmit={handleFileSubmit}>
          <label className="field">
            <span>Material name</span>
            <input
              className="input"
              disabled={isBusy}
              onChange={(event) => setUploadName(event.target.value)}
              placeholder="Grass"
              value={uploadName}
            />
          </label>

          <label className="field">
            <span>Texture files</span>
            <input
              className="input file:mr-3 file:rounded-full file:border-0 file:bg-slate-900 file:px-4 file:py-2 file:text-sm file:font-semibold file:text-white"
              disabled={isBusy}
              multiple
              onChange={handleFileSelection}
              ref={fileInputRef}
              type="file"
            />
          </label>

          <p className="text-sm text-slate-600">
            The uploader looks for `basecolor`, `normal`, `roughness`,
            `metalness`, and `height` in each filename.
          </p>

          {uploadAssignments.length > 0 ? (
            <ul className="space-y-2 text-sm text-slate-700">
              {uploadAssignments.map(({ file, mapType }) => (
                <li
                  className="space-y-2 rounded-2xl border border-slate-200 bg-white/70 px-3 py-2"
                  key={`${file.name}-${file.lastModified}`}
                >
                  <p>{file.name}</p>
                  <label className="field">
                    <span>Map type</span>
                    <select
                      className="input"
                      disabled={isBusy}
                      onChange={(event) =>
                        setUploadAssignments((current) =>
                          current.map((assignment) =>
                            assignment.file === file
                              ? {
                                  ...assignment,
                                  mapType: event.target.value as MapType | '',
                                }
                              : assignment
                          )
                        )
                      }
                      value={mapType}
                    >
                      <option value="">Choose one</option>
                      {MAP_TYPES.map((candidateMapType) => (
                        <option key={candidateMapType} value={candidateMapType}>
                          {MAP_LABELS[candidateMapType]}
                        </option>
                      ))}
                    </select>
                  </label>
                </li>
              ))}
            </ul>
          ) : null}

          <button className="action-button" disabled={isBusy} type="submit">
            Add from files
          </button>
        </form>
      </section>
    </div>
  )
}
