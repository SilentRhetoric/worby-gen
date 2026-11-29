import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ArrowUpRight,
  Check,
  CircleHelp,
  Copy,
  Grid2X2,
  Layers3,
  ListRestart,
  Maximize2,
  Minus,
  Plus,
  Settings2,
  Shuffle,
  Undo2,
  X,
} from 'lucide-react'
import { WallPreview } from './components/WallPreview'
import { NumericInput } from './components/NumericInput'
import { DimensionStepper } from './components/DimensionStepper'
import { HelpDialog } from './components/HelpDialog'
import { ExportMenu } from './components/ExportMenu'
import { TransformControls } from './components/TransformControls'
import { NeighborPreference } from './components/NeighborPreference'
import { TextureSettings } from './components/TextureSettings'
import {
  transformDesign,
  transformSettings,
  type CanvasTransform,
} from './lib/transforms'
import {
  generateDesign,
  getColorAreas,
  getColorUnitBounds,
  isValidGrid,
  isValidColorRules,
  validateSettings,
} from './lib/generator'
import { exportDesignPng, exportDesignSvg } from './lib/export'
import { loadState, saveState } from './lib/storage'
import { newSeed } from './lib/seeds'
import { TextureSwatch } from './lib/textures'
import {
  getComponentLimits,
  MAX_COMPONENT_DIMENSION,
} from './lib/componentLimits'
import {
  appendHistory,
  getAppliedInputs,
  hasPendingChanges,
  restoreHistoryEntry,
  type HistoryEntry,
} from './lib/editorHistory'
import {
  COLORS,
  DEFAULT_SETTINGS,
  TEXTURES,
  type ColorId,
  type TextureId,
  type GeneratorSettings,
  type GenerationMode,
} from './lib/types'

const COMPACT_LAYOUT = '(max-width: 760px), (max-height: 860px)'
const percentFormatter = new Intl.NumberFormat(undefined, {
  maximumFractionDigits: 8,
})
const MODES: { id: GenerationMode; label: string; description: string }[] = [
  {
    id: 'balanced',
    label: 'Balanced',
    description: 'Spread colors across varied printable rectangles.',
  },
  {
    id: 'mondrian',
    label: 'Mondrian',
    description:
      'Asymmetric fields, strong black divisions, and focused color accents.',
  },
]

export default function App() {
  const [initial] = useState(loadState)
  const [settings, setSettings] = useState(initial.settings)
  const [design, setDesign] = useState(initial.design)
  const [seedInput, setSeedInput] = useState(initial.seedInput)
  const [showGrid, setShowGrid] = useState(initial.showGrid)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [history, setHistory] = useState<HistoryEntry[]>([])
  const [errors, setErrors] = useState<string[]>([])
  const [warnings, setWarnings] = useState<string[]>([])
  const [isGenerating, setIsGenerating] = useState(false)
  const [isExporting, setIsExporting] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const [rulesView, setRulesView] = useState<
    'canvas' | 'components' | 'colors' | 'textures'
  >('canvas')
  const [compactLayout, setCompactLayout] = useState(
    () => window.matchMedia(COMPACT_LAYOUT).matches,
  )
  const [zoom, setZoom] = useState(100)
  const [appliedInputs, setAppliedInputs] = useState(() =>
    getAppliedInputs(initial),
  )
  const dirty = hasPendingChanges(appliedInputs, settings, seedInput)
  const [edited, setEdited] = useState(initial.edited)
  const [notice, setNotice] = useState('')
  const controlsRef = useRef<HTMLElement>(null)
  const generationTimer = useRef<number | null>(null)
  const settingsRevision = useRef(0)
  const areas = getColorAreas(design)
  const totalArea = design.width * design.height
  const selected = design.components.find((c) => c.id === selectedId)
  const componentLimits = getComponentLimits(settings)
  const minTotal = COLORS.reduce(
    (sum, color) => sum + settings.colorRules[color.id].min,
    0,
  )
  const maxTotal = COLORS.reduce(
    (sum, color) => sum + settings.colorRules[color.id].max,
    0,
  )
  const validGrid = isValidGrid(settings.width, settings.height)
  const validColorRules = isValidColorRules(settings.colorRules)
  const cellBounds =
    validGrid && validColorRules ? getColorUnitBounds(settings) : null
  const roundedTotals = cellBounds
    ? COLORS.reduce(
        (totals, { id }) => [
          totals[0] + cellBounds[id][0],
          totals[1] + cellBounds[id][1],
        ],
        [0, 0],
      )
    : null
  const roundedTotalsValid =
    roundedTotals &&
    roundedTotals[0] <= settings.width * settings.height &&
    roundedTotals[1] >= settings.width * settings.height
  const totalsValid = Boolean(roundedTotalsValid)
  const designBounds = validColorRules
    ? getColorUnitBounds({
        ...settings,
        width: design.width,
        height: design.height,
      })
    : null
  const currentRulesMet =
    designBounds &&
    COLORS.every((c) => {
      const [minimum, maximum] = designBounds[c.id]
      return areas[c.id] >= minimum && areas[c.id] <= maximum
    })

  useEffect(() => {
    saveState({ settings, design, seedInput, showGrid, dirty, edited })
  }, [settings, design, seedInput, showGrid, dirty, edited])

  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => setNotice(''), 3000)
    return () => window.clearTimeout(timer)
  }, [notice])

  useEffect(() => {
    const media = window.matchMedia(COMPACT_LAYOUT)
    const updateLayout = () => setCompactLayout(media.matches)
    updateLayout()
    media.addEventListener('change', updateLayout)
    return () => media.removeEventListener('change', updateLayout)
  }, [])

  const deselectComponent = useCallback(() => {
    document
      .querySelector<SVGGElement>('.wall-component[aria-pressed="true"]')
      ?.focus({ preventScroll: true })
    setSelectedId(null)
  }, [])

  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (
        event.target instanceof HTMLElement &&
        (event.target.matches('input, textarea, select') ||
          event.target.isContentEditable)
      )
        return
      if (
        event.key === 'Escape' &&
        !event.defaultPrevented &&
        !helpOpen &&
        !controlsRef.current?.matches(':popover-open')
      ) {
        deselectComponent()
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [helpOpen, deselectComponent])

  useEffect(
    () => () => {
      if (generationTimer.current !== null)
        window.clearTimeout(generationTimer.current)
    },
    [],
  )

  function rememberDesign(settingsAfter?: GeneratorSettings) {
    setHistory((previous) =>
      appendHistory(previous, {
        design,
        edited,
        dirty,
        settings,
        seedInput,
        appliedInputs,
        settingsAfter,
      }),
    )
  }

  function updateSettings(update: Partial<GeneratorSettings>) {
    if (update.texturesEnabled === false && design.texturesEnabled) {
      rememberDesign({ ...settings, ...update })
      setDesign((current) => ({
        ...current,
        texturesEnabled: false,
        components: current.components.map((component) => ({
          ...component,
          texture: 'smooth',
        })),
      }))
      setEdited(true)
      setNotice('All components are smooth. Undo restores their textures.')
    }
    settingsRevision.current++
    setSettings((current) => ({ ...current, ...update }))
    setErrors([])
  }

  function generate() {
    if (generationTimer.current !== null) return
    const revision = settingsRevision.current
    const nextSettings = { ...settings, seed: seedInput.trim() || newSeed() }
    if (controlsRef.current?.matches(':popover-open')) {
      controlsRef.current.hidePopover()
    }
    const validation = validateSettings(nextSettings)
    if (validation.length) {
      setErrors(validation)
      return
    }
    setErrors([])
    setWarnings([])
    setIsGenerating(true)
    generationTimer.current = window.setTimeout(() => {
      try {
        const result = generateDesign(nextSettings)
        if (result.design) {
          rememberDesign()
          setDesign(result.design)
          if (revision === settingsRevision.current) setSettings(nextSettings)
          setSelectedId(null)
          setErrors([])
          setWarnings(result.warnings)
          setAppliedInputs({ settings: nextSettings, seedInput })
          setEdited(false)
          setZoom(100)
        } else
          setErrors([
            result.error ||
              'This combination could not be generated. Try widening the color ranges.',
          ])
      } catch {
        setErrors([
          'The design could not be generated. Check the rules and try again.',
        ])
      } finally {
        generationTimer.current = null
        setIsGenerating(false)
      }
    }, 40)
  }

  function recolor(color: ColorId) {
    if (
      generationTimer.current !== null ||
      !selected ||
      selected.color === color
    )
      return
    rememberDesign()
    setDesign((current) => ({
      ...current,
      components: current.components.map((c) =>
        c.id === selectedId ? { ...c, color } : c,
      ),
    }))
    setEdited(true)
  }

  function retexture(texture: TextureId) {
    if (
      generationTimer.current !== null ||
      !design.texturesEnabled ||
      !selected ||
      (selected.texture ?? 'smooth') === texture
    )
      return
    rememberDesign()
    setDesign((current) => ({
      ...current,
      components: current.components.map((component) =>
        component.id === selectedId ? { ...component, texture } : component,
      ),
    }))
    setEdited(true)
  }

  function transformCanvas(action: CanvasTransform) {
    if (generationTimer.current !== null) return
    const rotates =
      action === 'rotate-clockwise' || action === 'rotate-counterclockwise'
    const nextSettings = transformSettings(settings, action)
    rememberDesign(rotates ? nextSettings : undefined)
    setDesign(transformDesign(design, action))
    if (rotates) {
      settingsRevision.current++
      setSettings(nextSettings)
      setAppliedInputs((current) =>
        current
          ? {
              ...current,
              settings: transformSettings(current.settings, action),
            }
          : null,
      )
    }
    setEdited(true)
    setErrors([])
    setWarnings([])
    const announcements: Record<CanvasTransform, string> = {
      'flip-horizontal': 'Canvas flipped horizontally',
      'flip-vertical': 'Canvas flipped vertically',
      'rotate-clockwise': 'Canvas rotated 90° clockwise',
      'rotate-counterclockwise': 'Canvas rotated 90° counterclockwise',
    }
    setNotice(announcements[action])
  }

  function undo() {
    const previous = history.at(-1)
    if (!previous) return
    const restored = restoreHistoryEntry(previous, settings, seedInput)
    settingsRevision.current++
    setSettings(restored.settings)
    setDesign(restored.design)
    setHistory((current) => current.slice(0, -1))
    setSelectedId(null)
    setEdited(restored.edited)
    setWarnings([])
    setErrors([])
    setAppliedInputs(restored.appliedInputs)
  }

  async function download(format: 'png' | 'svg') {
    setIsExporting(true)
    try {
      if (format === 'png') await exportDesignPng(design, showGrid)
      else await exportDesignSvg(design, showGrid)
      setNotice(`${format.toUpperCase()} image downloaded`)
    } catch {
      setErrors([
        'The image could not be exported. Try the SVG option or try again.',
      ])
    } finally {
      setIsExporting(false)
    }
  }

  async function copySeed() {
    settingsRevision.current++
    setSeedInput(design.seed)
    try {
      await navigator.clipboard.writeText(design.seed)
      setNotice('Seed copied and ready to reuse')
    } catch {
      setNotice('Seed added to the generator')
    }
  }

  return (
    <>
      <a className="skip-link" href="#main-content">
        Skip to design workspace
      </a>
      <header className="site-header">
        <a className="brand" href="#" aria-label="Worby Generator home">
          <span className="brand-mark" aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
            <i />
          </span>
          <span className="brand-word">
            worby<span className="brand-divider">/</span>
            <span className="brand-sub">generator</span>
          </span>
        </a>
        <div className="header-right">
          <button
            className="generate-button mobile-generate"
            aria-label="Generate a design"
            onClick={generate}
            aria-disabled={isGenerating}
          >
            <Shuffle size={14} className={isGenerating ? 'spinning' : ''} />
            <span>{isGenerating ? 'Generating…' : 'Generate'}</span>
          </button>
          <button
            className="text-button help-button"
            aria-label="How it works"
            onClick={() => setHelpOpen(true)}
          >
            <CircleHelp size={16} /> How it works
          </button>
          <a
            className="reference-link"
            href="https://makerworld.com/en/models/2659800-worby-wall-organizer-with-red-blue-and-yellow#profileId-2943677"
            target="_blank"
            rel="noopener noreferrer"
          >
            Meet WORBY <ArrowUpRight size={15} />
          </a>
        </div>
      </header>

      <main id="main-content" tabIndex={-1}>
        <h1 className="sr-only">WORBY wall generator</h1>
        <div className="workspace">
          <aside
            id="generation-settings"
            ref={controlsRef}
            className="controls"
            data-rules-view={rulesView}
            aria-label="Generation settings"
            popover={compactLayout ? 'auto' : undefined}
          >
            <div className="controls-heading">
              <h2>Design rules</h2>
              <div
                className="limited-controls-views"
                role="group"
                aria-label="Rule categories"
              >
                <button
                  type="button"
                  aria-pressed={rulesView === 'canvas'}
                  aria-controls="mode-settings canvas-settings seed-settings"
                  onClick={() => setRulesView('canvas')}
                >
                  Canvas
                </button>
                <button
                  type="button"
                  aria-label="Tiles: component sizes"
                  aria-pressed={rulesView === 'components'}
                  aria-controls="component-settings"
                  onClick={() => setRulesView('components')}
                >
                  Tiles
                </button>
                <button
                  type="button"
                  aria-pressed={rulesView === 'colors'}
                  aria-controls="color-settings"
                  onClick={() => setRulesView('colors')}
                >
                  Colors
                </button>
                <button
                  type="button"
                  aria-pressed={rulesView === 'textures'}
                  aria-controls="texture-settings"
                  onClick={() => setRulesView('textures')}
                >
                  Textures
                </button>
              </div>
              <button
                className="reset-button"
                title="Reset all generation rules"
                aria-label="Reset all generation rules"
                disabled={isGenerating}
                onClick={() => {
                  updateSettings(structuredClone(DEFAULT_SETTINGS))
                  setSeedInput('')
                }}
              >
                <ListRestart size={15} aria-hidden="true" />
              </button>
              <button
                className="icon-button close-settings"
                aria-label="Close rules"
                popoverTarget="generation-settings"
                popoverTargetAction="hide"
              >
                <X size={16} />
              </button>
            </div>

            <section
              id="mode-settings"
              className="control-section mode-section"
              aria-label="Generation mode"
            >
              <div
                className="mode-options"
                role="group"
                aria-label="Generation mode"
              >
                {MODES.map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    aria-pressed={(settings.mode ?? 'balanced') === mode.id}
                    title={mode.description}
                    onClick={() => updateSettings({ mode: mode.id })}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>
            </section>

            <section
              id="canvas-settings"
              className="control-section grid-section"
            >
              <div className="section-heading">
                <h3>Canvas</h3>
                <span className="section-meta">Up to 20 × 20</span>
              </div>
              <div className="dimensions">
                <DimensionStepper
                  id="grid-width"
                  label="Width"
                  value={settings.width}
                  onChange={(width) => updateSettings({ width })}
                />
                <span className="dimension-times">×</span>
                <DimensionStepper
                  id="grid-height"
                  label="Height"
                  value={settings.height}
                  onChange={(height) => updateSettings({ height })}
                />
              </div>
              <div className="section-footnote">
                <Grid2X2 size={13} />
                <span>{settings.width * settings.height} grid units</span>
              </div>
            </section>

            <section
              id="component-settings"
              className="control-section component-size-section"
              aria-labelledby="component-settings-heading"
            >
              <div className="section-heading">
                <h3 id="component-settings-heading">Component size</h3>
                <span className="section-meta">Maximum</span>
              </div>
              <div className="dimensions">
                <DimensionStepper
                  id="component-max-width"
                  label="Max width"
                  max={MAX_COMPONENT_DIMENSION}
                  value={componentLimits.maxWidth}
                  onChange={(maxComponentWidth) =>
                    updateSettings({ maxComponentWidth })
                  }
                />
                <span className="dimension-times">×</span>
                <DimensionStepper
                  id="component-max-height"
                  label="Max height"
                  max={MAX_COMPONENT_DIMENSION}
                  value={componentLimits.maxHeight}
                  onChange={(maxComponentHeight) =>
                    updateSettings({ maxComponentHeight })
                  }
                />
              </div>
              <p className="section-footnote">
                1–{MAX_COMPONENT_DIMENSION} grid units per component axis
              </p>
            </section>

            <section
              id="color-settings"
              className="control-section color-section"
              aria-labelledby="color-settings-heading"
            >
              <div className="section-heading">
                <h3 id="color-settings-heading">Colors</h3>
              </div>
              <NeighborPreference
                kind="color"
                checked={settings.avoidAdjacentColors ?? true}
                disabled={isGenerating}
                onChange={(avoidAdjacentColors) =>
                  updateSettings({ avoidAdjacentColors })
                }
              />
              <details className="area-limits">
                <summary>Color area limits</summary>
                <div className="area-table">
                  <div className="area-table-head">
                    <span>COLOR</span>
                    <span>MIN %</span>
                    <span>MAX %</span>
                  </div>
                  {COLORS.map((color) => (
                    <div className="area-rule" key={color.id}>
                      <label htmlFor={`${color.id}-min`}>
                        <span
                          className={`color-dot ${color.id}`}
                          style={{ background: color.hex }}
                        />
                        {color.name}
                      </label>
                      {(['min', 'max'] as const).map((bound) => (
                        <div className="area-bound" key={bound}>
                          <NumericInput
                            id={`${color.id}-${bound}`}
                            aria-label={`${color.name} ${bound === 'min' ? 'minimum' : 'maximum'} percentage`}
                            aria-describedby={`${color.id}-${bound}-units`}
                            min={0}
                            max={100}
                            value={settings.colorRules[color.id][bound]}
                            onValueChange={(value) =>
                              updateSettings({
                                colorRules: {
                                  ...settings.colorRules,
                                  [color.id]: {
                                    ...settings.colorRules[color.id],
                                    [bound]: value,
                                  },
                                },
                              })
                            }
                          />
                          <span
                            id={`${color.id}-${bound}-units`}
                            className="unit-hint"
                          >
                            {cellBounds?.[color.id][bound === 'min' ? 0 : 1] ??
                              '—'}{' '}
                            {cellBounds?.[color.id][bound === 'min' ? 0 : 1] ===
                            1
                              ? 'unit'
                              : 'units'}
                          </span>
                        </div>
                      ))}
                    </div>
                  ))}
                  <div className={`area-total ${totalsValid ? '' : 'invalid'}`}>
                    <span>Range totals</span>
                    <span>{percentFormatter.format(minTotal)}%</span>
                    <span>{percentFormatter.format(maxTotal)}%</span>
                  </div>
                  <div
                    className={`area-total unit-total ${roundedTotalsValid ? '' : 'invalid'}`}
                  >
                    <span>Adjusted units</span>
                    <span>{roundedTotals?.[0] ?? '—'}</span>
                    <span>{roundedTotals?.[1] ?? '—'}</span>
                  </div>
                </div>
                <p className="input-hint">
                  Round up, then reduce the largest counts to fit the canvas. 0%
                  stays 0.
                </p>
              </details>
            </section>

            <TextureSettings
              settings={settings}
              busy={isGenerating}
              onChange={updateSettings}
            />

            <section id="seed-settings" className="seed-section">
              <label htmlFor="seed">
                Seed <span>optional</span>
              </label>
              <input
                id="seed"
                value={seedInput}
                placeholder="New random name"
                aria-describedby="seed-hint"
                maxLength={80}
                onChange={(e) => {
                  settingsRevision.current++
                  setSeedInput(e.target.value)
                }}
              />
              <p id="seed-hint" className="section-footnote">
                Leave blank for a new name. Paste a seed to reuse it.
              </p>
            </section>
          </aside>

          <section
            id="design-preview"
            className="studio"
            aria-label="Design preview"
          >
            <div className="studio-tools">
              <div className="studio-toolbar">
                <div className="composition-name">
                  <h2>
                    {design.width} × {design.height}
                  </h2>
                  <span className="applied-mode">
                    {design.mode === 'mondrian' ? 'Mondrian' : 'Balanced'}
                  </span>
                  <span className="design-tag">
                    {dirty ? 'Rules updated' : edited ? 'Edited' : ''}
                  </span>
                </div>
                <button
                  className="mobile-rules-link"
                  popoverTarget="generation-settings"
                  aria-label="Edit rules"
                  title="Edit rules"
                >
                  <Settings2 size={14} /> Rules
                </button>
                <div className="toolbar-actions">
                  <div
                    className="toolbar-control-group"
                    role="group"
                    aria-label="Canvas view"
                  >
                    <div className="toolbar-group-buttons">
                      <button
                        className={`grid-toggle ${showGrid ? 'active' : ''}`}
                        aria-label="Unit grid"
                        title="Toggle unit grid"
                        aria-pressed={showGrid}
                        onClick={() => setShowGrid(!showGrid)}
                      >
                        <Grid2X2 size={14} /> Grid
                      </button>
                      <div className="zoom-controls">
                        <button
                          aria-label="Zoom out"
                          disabled={zoom <= 1}
                          onClick={() => setZoom(Math.max(1, zoom - 25))}
                        >
                          <Minus size={13} />
                        </button>
                        <button
                          className="zoom-reset"
                          aria-label={`Reset canvas zoom, currently ${zoom}%`}
                          title="Reset zoom to fit"
                          onClick={() => setZoom(100)}
                        >
                          {zoom}%
                        </button>
                        <button
                          aria-label="Zoom in"
                          disabled={zoom >= 400}
                          onClick={() => setZoom(Math.min(400, zoom + 25))}
                        >
                          <Plus size={13} />
                        </button>
                        <button
                          className="fit-button"
                          aria-label="Fit design to canvas"
                          title="Fit to canvas"
                          onClick={() => setZoom(100)}
                        >
                          <Maximize2 size={13} />
                        </button>
                      </div>
                    </div>
                  </div>
                  <TransformControls
                    busy={isGenerating}
                    onTransform={transformCanvas}
                  />
                  <div
                    className="toolbar-control-group toolbar-design-group"
                    role="group"
                    aria-label="Design actions"
                  >
                    <div className="toolbar-group-buttons">
                      <button
                        className="generate-button toolbar-generate"
                        aria-label="Generate a design"
                        onClick={generate}
                        aria-disabled={isGenerating}
                      >
                        <Shuffle
                          size={14}
                          className={isGenerating ? 'spinning' : ''}
                        />
                        <span>{isGenerating ? 'Generating…' : 'Generate'}</span>
                      </button>
                      <button
                        className="icon-button"
                        aria-label="Undo last change"
                        title="Undo last change"
                        disabled={!history.length || isGenerating}
                        onClick={undo}
                      >
                        <Undo2 size={16} />
                      </button>
                      <ExportMenu busy={isExporting} onExport={download} />
                    </div>
                  </div>
                </div>
              </div>

              {selected && (
                <div className="component-editor">
                  <div className="selected-info">
                    <div>
                      <strong>
                        {selected.width} × {selected.height} component
                      </strong>
                      <span>
                        Column {selected.x + 1}, row {selected.y + 1} ·{' '}
                        {selected.width * selected.height} units
                      </span>
                    </div>
                  </div>
                  <div
                    className="edit-palette"
                    role="group"
                    aria-label="Selected component color"
                  >
                    {COLORS.map((color) => (
                      <button
                        key={color.id}
                        style={{ background: color.hex }}
                        className={`edit-swatch ${color.id} ${selected.color === color.id ? 'chosen' : ''}`}
                        aria-label={`Change selected component to ${color.name.toLowerCase()}`}
                        aria-pressed={selected.color === color.id}
                        title={color.name}
                        onClick={() => recolor(color.id)}
                        disabled={isGenerating}
                      >
                        {selected.color === color.id && (
                          <Check
                            size={17}
                            color={
                              color.id === 'black' ||
                              color.id === 'blue' ||
                              color.id === 'red'
                                ? '#fff'
                                : '#272725'
                            }
                          />
                        )}
                      </button>
                    ))}
                  </div>
                  {design.texturesEnabled && (
                    <label
                      className="texture-picker"
                      htmlFor="component-texture"
                    >
                      Texture
                      <TextureSwatch texture={selected.texture ?? 'smooth'} />
                      <select
                        id="component-texture"
                        value={selected.texture ?? 'smooth'}
                        disabled={isGenerating}
                        onChange={(event) =>
                          retexture(event.target.value as TextureId)
                        }
                        onKeyDown={(event) => {
                          if (event.key === 'Escape') {
                            event.preventDefault()
                            deselectComponent()
                          }
                        }}
                      >
                        {TEXTURES.map((texture) => (
                          <option key={texture.id} value={texture.id}>
                            {texture.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  <button
                    className="icon-button close-selection"
                    aria-label="Deselect component"
                    onClick={deselectComponent}
                  >
                    <X size={16} />
                  </button>
                </div>
              )}
              {(errors.length > 0 || warnings.length > 0) && (
                <div
                  className={`message ${errors.length ? 'error-message' : 'info-message'}`}
                  role={errors.length ? 'alert' : 'status'}
                >
                  <CircleHelp size={17} />
                  <div>
                    {(errors.length ? errors : warnings).map((error, i) => (
                      <p key={i}>{error}</p>
                    ))}
                  </div>
                  <button
                    aria-label="Dismiss message"
                    onClick={() => {
                      setErrors([])
                      setWarnings([])
                    }}
                  >
                    <X size={15} />
                  </button>
                </div>
              )}
            </div>
            <div className="canvas-area">
              <div
                aria-busy={isGenerating}
                className={`wall-scroll ${isGenerating ? 'generating' : ''}`}
              >
                <WallPreview
                  design={design}
                  showGrid={showGrid}
                  selectedId={selectedId}
                  onSelect={setSelectedId}
                  onEdit={() =>
                    requestAnimationFrame(() => {
                      document
                        .querySelector<HTMLButtonElement>('.edit-swatch.chosen')
                        ?.focus({ preventScroll: true })
                    })
                  }
                  zoom={zoom}
                />
              </div>
            </div>

            <section
              className="composition-details"
              aria-label="Composition statistics"
            >
              <div className="details-title">
                <span
                  className={`rule-status ${edited && !currentRulesMet && !dirty ? 'overridden' : ''}`}
                >
                  {dirty ? (
                    <>
                      <span className="pending-dot" /> Generate to apply rules
                    </>
                  ) : edited && !currentRulesMet ? (
                    <>
                      <span className="pending-dot" /> Manually adjusted
                    </>
                  ) : (
                    <>
                      <Check size={12} /> Color rules satisfied
                    </>
                  )}
                </span>
              </div>
              <div className="balance-bar" aria-hidden="true">
                {COLORS.map(
                  (color) =>
                    areas[color.id] > 0 && (
                      <span
                        key={color.id}
                        style={{
                          width: `${(areas[color.id] / totalArea) * 100}%`,
                          background: color.hex,
                        }}
                        title={`${color.name}: ${((areas[color.id] / totalArea) * 100).toFixed(1)}%`}
                      />
                    ),
                )}
              </div>
              <div className="color-statistics">
                {COLORS.map((color) => (
                  <div key={color.id}>
                    <span className="stat-label">
                      <i style={{ background: color.hex }} />
                      {color.name}
                    </span>
                    <strong>
                      {Number(((areas[color.id] / totalArea) * 100).toFixed(1))}
                      <span>%</span>
                    </strong>
                    <span className="area-count">{areas[color.id]}u</span>
                  </div>
                ))}
              </div>
            </section>

            <div className="studio-footer">
              <div>
                <span>
                  <Layers3 size={13} />
                  {design.components.length} components
                </span>
                <span className="filled-count">
                  {totalArea} units filled <Check size={12} />
                </span>
              </div>
              <button
                className="seed-copy"
                onClick={copySeed}
                aria-label={`Copy and reuse design seed ${design.seed}`}
                title={`Copy and reuse seed: ${design.seed}`}
              >
                <span>{design.seed}</span>
                <Copy size={12} />
              </button>
            </div>
          </section>
        </div>
      </main>

      <HelpDialog open={helpOpen} onClose={() => setHelpOpen(false)} />
      {notice && (
        <div className="toast" role="status">
          <Check size={16} />
          {notice}
        </div>
      )}
      <div className="sr-only" aria-live="polite">
        {isGenerating
          ? 'Generating composition'
          : `${design.width} by ${design.height} wall, ${design.components.length} components.`}
      </div>
    </>
  )
}
