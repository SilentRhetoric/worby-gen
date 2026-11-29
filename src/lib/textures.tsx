import { useId } from 'react'
import { isValidGrid } from './gridLimits'
import {
  TEXTURES,
  type Design,
  type TextureId,
  type TextureRotation,
  type WallComponent,
} from './types'
import {
  COMPONENT_INSET,
  GRID_PITCH_MM,
  componentFaceExtent,
  getTextureMap,
  loadEmbeddedTextureMaps,
  type TextureMap,
} from './textureMaps'
import { getTextureOrientation } from './textureOrientation'

type OrientationMetadata = Pick<
  WallComponent,
  'textureRotation' | 'textureMirrored'
>

export interface TextureUse extends OrientationMetadata {
  texture: TextureId
  width: number
  height: number
}

export interface TextureOverlaySpec {
  key: string
  texture: Exclude<TextureId, 'smooth'>
  map: TextureMap
  kind: 'exact' | 'repeat'
  rotation: TextureRotation
  mirrored: boolean
  faceWidth: number
  faceHeight: number
  patternWidth: number
  patternHeight: number
  cropInset: number
}

const REPEAT_CROP_MM = 5

export function getTextureName(texture: TextureId | undefined): string {
  return TEXTURES.find(({ id }) => id === texture)?.name ?? 'Smooth'
}

/** Disabled and legacy designs always render smooth, even with stray metadata. */
export function getComponentTexture(
  design: Pick<Design, 'texturesEnabled'>,
  component: Pick<WallComponent, 'texture'>,
): TextureId {
  return design.texturesEnabled === true &&
    TEXTURES.some(({ id }) => id === component.texture)
    ? component.texture!
    : 'smooth'
}

/**
 * Use each supplied size's own STL-derived face. Portrait strips rotate the
 * corresponding landscape source. Other sizes extend the 2×2 interior at its
 * measured physical scale, reflecting alternate repeats to avoid hard seams.
 */
export function getTextureOverlaySpec(
  texture: TextureId,
  width: number,
  height: number,
  orientation: OrientationMetadata = {},
): TextureOverlaySpec | null {
  if (
    texture === 'smooth' ||
    !TEXTURES.some(({ id }) => id === texture) ||
    !isValidGrid(width, height)
  )
    return null
  const faceWidth = componentFaceExtent(width)
  const faceHeight = componentFaceExtent(height)
  const { rotation, mirrored } = getTextureOrientation({
    ...orientation,
    width,
    height,
  })
  const swaps = rotation === 90 || rotation === 270
  const exact = getTextureMap(
    texture,
    swaps ? height : width,
    swaps ? width : height,
  )
  const suffix = `r${rotation}-m${mirrored ? 1 : 0}`
  if (exact) {
    return {
      key: `${texture}-${width}x${height}-${suffix}`,
      texture,
      map: exact,
      kind: 'exact',
      rotation,
      mirrored,
      faceWidth,
      faceHeight,
      patternWidth: componentFaceExtent(exact.widthUnits),
      patternHeight: componentFaceExtent(exact.heightUnits),
      cropInset: 0,
    }
  }
  const map = getTextureMap(texture, 2, 2)
  if (!map) return null
  const cropInset = REPEAT_CROP_MM / GRID_PITCH_MM
  return {
    key: `${texture}-${width}x${height}-repeat-2x2-${suffix}`,
    texture,
    map,
    kind: 'repeat',
    rotation,
    mirrored,
    faceWidth,
    faceHeight,
    patternWidth: 2 * (componentFaceExtent(map.widthUnits) - cropInset * 2),
    patternHeight: 2 * (componentFaceExtent(map.heightUnits) - cropInset * 2),
    cropInset,
  }
}

function collectSpecs(uses: readonly TextureUse[]) {
  const specs = new Map<string, TextureOverlaySpec>()
  for (const use of uses) {
    const spec = getTextureOverlaySpec(use.texture, use.width, use.height, use)
    if (spec) specs.set(spec.key, spec)
  }
  return [...specs.values()]
}

function imageId(idPrefix: string, map: TextureMap) {
  return `${idPrefix}-map-${map.key}`
}

function patternId(idPrefix: string, spec: TextureOverlaySpec) {
  return `${idPrefix}-${spec.key}`
}

function repeatPlacements(spec: TextureOverlaySpec) {
  const width = spec.patternWidth / 2
  const height = spec.patternHeight / 2
  return [
    '',
    `translate(${width * 2} 0) scale(-1 1)`,
    `translate(0 ${height * 2}) scale(1 -1)`,
    `translate(${width * 2} ${height * 2}) scale(-1 -1)`,
  ]
}

function orientationTransform(spec: TextureOverlaySpec): string | undefined {
  const swaps = spec.rotation === 90 || spec.rotation === 270
  const width = swaps ? spec.faceHeight : spec.faceWidth
  const height = swaps ? spec.faceWidth : spec.faceHeight
  const rotation = {
    0: '',
    90: `translate(${height} 0) rotate(90)`,
    180: `translate(${width} ${height}) rotate(180)`,
    270: `translate(0 ${width}) rotate(270)`,
  }[spec.rotation]
  return (
    [rotation, spec.mirrored ? `translate(${width} 0) scale(-1 1)` : '']
      .filter(Boolean)
      .join(' ') || undefined
  )
}

export function TextureDefinitions({
  idPrefix,
  uses,
}: {
  idPrefix: string
  uses: readonly TextureUse[]
}) {
  const specs = collectSpecs(uses)
  const maps = [...new Map(specs.map(({ map }) => [map.key, map])).values()]
  return (
    <>
      {maps.map((map) => (
        <image
          key={map.key}
          id={imageId(idPrefix, map)}
          href={map.href}
          width={componentFaceExtent(map.widthUnits)}
          height={componentFaceExtent(map.heightUnits)}
          preserveAspectRatio="none"
        />
      ))}
      {specs.map((spec) => (
        <pattern
          key={spec.key}
          id={patternId(idPrefix, spec)}
          patternUnits="userSpaceOnUse"
          width={spec.patternWidth}
          height={spec.patternHeight}
          patternTransform={orientationTransform(spec)}
        >
          {spec.kind === 'exact' ? (
            <use href={`#${imageId(idPrefix, spec.map)}`} />
          ) : (
            repeatPlacements(spec).map((transform, index) => (
              <g key={index} transform={transform || undefined}>
                <svg
                  width={spec.patternWidth / 2}
                  height={spec.patternHeight / 2}
                  viewBox={`${spec.cropInset} ${spec.cropInset} ${spec.patternWidth / 2} ${spec.patternHeight / 2}`}
                  preserveAspectRatio="none"
                  overflow="hidden"
                >
                  <use href={`#${imageId(idPrefix, spec.map)}`} />
                </svg>
              </g>
            ))
          )}
        </pattern>
      ))}
    </>
  )
}

/** A local coordinate system makes the source phase independent of wall position. */
export function TextureOverlay({
  idPrefix,
  texture,
  component,
}: {
  idPrefix: string
  texture: TextureId
  component: Pick<WallComponent, 'x' | 'y' | 'width' | 'height'> &
    OrientationMetadata
}) {
  const spec = getTextureOverlaySpec(
    texture,
    component.width,
    component.height,
    component,
  )
  if (!spec) return null
  return (
    <g
      transform={`translate(${component.x + COMPONENT_INSET} ${component.y + COMPONENT_INSET})`}
      pointerEvents="none"
      aria-hidden="true"
    >
      <rect
        width={spec.faceWidth}
        height={spec.faceHeight}
        fill={`url(#${patternId(idPrefix, spec)})`}
      />
    </g>
  )
}

function escapeAttribute(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
}

/** Export embeds each allowlisted PNG only once, then uses local SVG references. */
export async function renderTextureDefinitions(
  idPrefix: string,
  uses: readonly TextureUse[],
): Promise<string> {
  const specs = collectSpecs(uses)
  const maps = [...new Map(specs.map(({ map }) => [map.key, map])).values()]
  const embedded = await loadEmbeddedTextureMaps(maps)
  const images = maps
    .map(
      (map) =>
        `<image id="${escapeAttribute(imageId(idPrefix, map))}" href="${embedded.get(map.key)!}" width="${componentFaceExtent(map.widthUnits)}" height="${componentFaceExtent(map.heightUnits)}" preserveAspectRatio="none"/>`,
    )
    .join('')
  return (
    images +
    specs
      .map((spec) => {
        const href = `#${escapeAttribute(imageId(idPrefix, spec.map))}`
        const contents =
          spec.kind === 'exact'
            ? `<use href="${href}"/>`
            : repeatPlacements(spec)
                .map(
                  (transform) =>
                    `<g${transform ? ` transform="${transform}"` : ''}><svg width="${spec.patternWidth / 2}" height="${spec.patternHeight / 2}" viewBox="${spec.cropInset} ${spec.cropInset} ${spec.patternWidth / 2} ${spec.patternHeight / 2}" preserveAspectRatio="none" overflow="hidden"><use href="${href}"/></svg></g>`,
                )
                .join('')
        const transform = orientationTransform(spec)
        return `<pattern id="${escapeAttribute(patternId(idPrefix, spec))}" patternUnits="userSpaceOnUse" width="${spec.patternWidth}" height="${spec.patternHeight}"${transform ? ` patternTransform="${transform}"` : ''}>${contents}</pattern>`
      })
      .join('')
  )
}

export function renderTextureOverlay(
  idPrefix: string,
  texture: TextureId,
  component: Pick<WallComponent, 'x' | 'y' | 'width' | 'height'> &
    OrientationMetadata,
): string {
  if (!Number.isFinite(component.x) || !Number.isFinite(component.y)) return ''
  const spec = getTextureOverlaySpec(
    texture,
    component.width,
    component.height,
    component,
  )
  return spec
    ? `<g transform="translate(${component.x + COMPONENT_INSET} ${component.y + COMPONENT_INSET})"><rect width="${spec.faceWidth}" height="${spec.faceHeight}" fill="url(#${escapeAttribute(patternId(idPrefix, spec))})"/></g>`
    : ''
}

export function TextureSwatch({ texture }: { texture: TextureId }) {
  const prefix = `swatch-${useId().replaceAll(':', '')}`
  return (
    <svg
      viewBox={`0 0 ${componentFaceExtent(1)} ${componentFaceExtent(1)}`}
      width="24"
      height="24"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <TextureDefinitions
          idPrefix={prefix}
          uses={[{ texture, width: 1, height: 1 }]}
        />
      </defs>
      <rect width="1" height="1" fill="#e8e7df" />
      <TextureOverlay
        idPrefix={prefix}
        texture={texture}
        component={{
          x: -COMPONENT_INSET,
          y: -COMPONENT_INSET,
          width: 1,
          height: 1,
        }}
      />
    </svg>
  )
}
