import { useId, useState, type KeyboardEvent, type Ref } from 'react'
import { COLORS, type Design, type WallComponent } from '../lib/types'
import {
  getComponentTexture,
  getTextureName,
  TextureDefinitions,
  TextureOverlay,
} from '../lib/textures'
import { COMPONENT_INSET } from '../lib/textureMaps'

export interface WallPreviewProps {
  design: Design
  showGrid: boolean
  selectedId: string | null
  onSelect: (id: string) => void
  onEdit?: (id: string) => void
  svgRef?: Ref<SVGSVGElement>
  zoom: number
}

const palette = Object.fromEntries(COLORS.map((color) => [color.id, color.hex]))
const inset = COMPONENT_INSET

function nextComponent(
  component: WallComponent,
  components: WallComponent[],
  direction: string,
): WallComponent | undefined {
  const centerX = component.x + component.width / 2
  const centerY = component.y + component.height / 2
  const horizontal = direction === 'ArrowLeft' || direction === 'ArrowRight'
  const positive = direction === 'ArrowRight' || direction === 'ArrowDown'
  let nearest: WallComponent | undefined
  let nearestDistance = Infinity
  for (const candidate of components) {
    const dx = candidate.x + candidate.width / 2 - centerX
    const dy = candidate.y + candidate.height / 2 - centerY
    const offset = horizontal ? dx : dy
    if (positive ? offset <= 0 : offset >= 0) continue
    const distance = Math.abs(offset) + 3 * Math.abs(horizontal ? dy : dx)
    if (distance < nearestDistance) {
      nearestDistance = distance
      nearest = candidate
    }
  }
  return nearest
}

export function WallPreview({
  design,
  showGrid,
  selectedId,
  onSelect,
  onEdit,
  svgRef,
  zoom,
}: WallPreviewProps) {
  const titleId = useId()
  const descriptionId = useId()
  const gradientId = useId().replaceAll(':', '')
  const texturePrefix = `wall-texture-${useId().replaceAll(':', '')}`
  const [focusedId, setFocusedId] = useState<string | null>(null)
  const tabStopId = design.components.some(({ id }) => id === focusedId)
    ? focusedId
    : (selectedId ?? design.components[0]?.id)

  function handleKey(
    event: KeyboardEvent<SVGGElement>,
    component: WallComponent,
  ) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      const activate = onEdit ?? onSelect
      activate(component.id)
    } else if (
      ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)
    ) {
      event.preventDefault()
      const next = nextComponent(component, design.components, event.key)
      if (next) {
        const target = event.currentTarget.ownerSVGElement?.getElementById(
          `${titleId}-component-${next.id}`,
        )
        if (target instanceof SVGElement) target.focus()
      }
    }
  }

  return (
    <div
      className="wall-preview"
      style={{
        width: `min(${zoom}cqw, ${(zoom * design.width) / design.height}cqh)`,
        height: `min(${(zoom * design.height) / design.width}cqw, ${zoom}cqh)`,
      }}
    >
      <svg
        ref={svgRef}
        className="wall-svg"
        xmlns="http://www.w3.org/2000/svg"
        viewBox={`0 0 ${design.width} ${design.height}`}
        width="100%"
        height="100%"
        role="group"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
      >
        <title id={titleId}>
          WORBY wall design, {design.width} by {design.height} units
        </title>
        <desc id={descriptionId}>
          Use the arrow keys to move between components. Press Enter or Space to
          edit a component’s color or texture.
        </desc>
        <defs>
          <TextureDefinitions
            idPrefix={texturePrefix}
            uses={design.components.map((component) => ({
              ...component,
              texture: getComponentTexture(design, component),
            }))}
          />
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#fff" stopOpacity="0.065" />
            <stop offset="75%" stopColor="#fff" stopOpacity="0" />
            <stop offset="100%" stopColor="#000" stopOpacity="0.035" />
          </linearGradient>
        </defs>
        <g>
          <rect
            className="wall-base"
            x="0"
            y="0"
            width={design.width}
            height={design.height}
            fill="#000000"
          />
          {design.components.map((component, index) => {
            const selected = selectedId === component.id
            const texture = getComponentTexture(design, component)
            return (
              <g
                id={`${titleId}-component-${component.id}`}
                key={component.id}
                className={`wall-component${selected ? ' is-selected' : ''}`}
                role="button"
                tabIndex={tabStopId === component.id ? 0 : -1}
                aria-pressed={selected}
                aria-label={`Component ${index + 1}: ${component.color}, ${getTextureName(texture)} texture, ${component.width} by ${component.height} units, column ${component.x + 1}, row ${component.y + 1}`}
                onClick={(event) => {
                  event.currentTarget.focus({ preventScroll: true })
                  onSelect(component.id)
                }}
                onFocus={() => setFocusedId(component.id)}
                onKeyDown={(event) => handleKey(event, component)}
              >
                <rect
                  x={component.x + inset}
                  y={component.y + inset}
                  width={component.width - inset * 2}
                  height={component.height - inset * 2}
                  fill={palette[component.color]}
                />
                {component.color !== 'white' && (
                  <rect
                    x={component.x + inset}
                    y={component.y + inset}
                    width={component.width - inset * 2}
                    height={component.height - inset * 2}
                    fill={`url(#${gradientId})`}
                    pointerEvents="none"
                  />
                )}
                <TextureOverlay
                  idPrefix={texturePrefix}
                  texture={texture}
                  component={component}
                />
                <path
                  d={`M${component.x + inset} ${component.y + component.height - inset}V${component.y + inset}H${component.x + component.width - inset}`}
                  fill="none"
                  stroke="#fff"
                  strokeOpacity={component.color === 'black' ? 0.16 : 0.3}
                  strokeWidth="0.015"
                  pointerEvents="none"
                />
                <rect
                  className="wall-focus-ring"
                  x={component.x + 0.075}
                  y={component.y + 0.075}
                  width={component.width - 0.15}
                  height={component.height - 0.15}
                  fill="none"
                  stroke={
                    component.color === 'black' || component.color === 'blue'
                      ? '#fff'
                      : '#252722'
                  }
                  strokeWidth="2"
                  strokeDasharray="4 3"
                  vectorEffect="non-scaling-stroke"
                  opacity={selected ? 1 : 0}
                  pointerEvents="none"
                />
              </g>
            )
          })}
          {showGrid && (
            <g
              className="wall-unit-grid"
              stroke="#181915"
              strokeOpacity="0.2"
              strokeWidth="0.012"
              strokeDasharray="0.035 0.05"
              pointerEvents="none"
              aria-hidden="true"
            >
              {Array.from({ length: design.width - 1 }, (_, index) => (
                <line
                  key={`vertical-${index}`}
                  x1={index + 1}
                  y1="0"
                  x2={index + 1}
                  y2={design.height}
                />
              ))}
              {Array.from({ length: design.height - 1 }, (_, index) => (
                <line
                  key={`horizontal-${index}`}
                  x1="0"
                  y1={index + 1}
                  x2={design.width}
                  y2={index + 1}
                />
              ))}
            </g>
          )}
        </g>
      </svg>
    </div>
  )
}

export default WallPreview
