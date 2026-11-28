import { useId } from 'react'
import {
  TEXTURES,
  type Design,
  type TextureId,
  type WallComponent,
} from './types'

interface TexturePattern {
  width: number
  height: number
  path: string
  transform?: string
  facets?: string
}

/**
 * Original vector interpretations of the FINE pack's surface motifs. These
 * describe relief rather than printed color and deliberately use no source
 * photographs, meshes, external resources, SVG filters, or generated HTML.
 * Dimensions are in wall units, so detail stays consistent across tile sizes.
 */
const patterns: Record<Exclude<TextureId, 'smooth'>, TexturePattern> = {
  hexagons: {
    width: 0.48,
    height: 0.416,
    path: 'M.025 .104 .075 .017H.175L.225 .104 .175 .191H.075ZM.265 .312 .315 .225H.415L.465 .312 .415 .399H.315ZM.265 -.104 .315 -.191H.415L.465 -.104 .415 -.017H.315Z',
    facets: 'M.025 .104 .075 .017H.175L.225 .104 .175 .191H.075Z',
  },
  hexagon: {
    width: 0.36,
    height: 0.312,
    path: 'M0 .078 .09 .078 .135 0M.09 .078 .135 .156 .225 .156 .27 .078H.36M.135 .156 .09 .234H0M.225 .156 .27 .234H.36M.09 .234 .135 .312M.27 .234 .225 .312',
  },
  dots: {
    width: 0.22,
    height: 0.22,
    path: 'M.154 .11A.044 .044 0 1 1 .066 .11A.044 .044 0 1 1 .154 .11Z',
  },
  'carbon-fiber': {
    width: 0.32,
    height: 0.32,
    path: 'M-.02 .07 .07 -.02M.02 .11 .11 .02M.06 .15 .15 .06M.14 .23 .23 .14M.18 .27 .27 .18M.22 .31 .31 .22M.02 .19 .11 .28M-.02 .23 .07 .32M.18 .03 .27 .12M.22 -.01 .31 .08',
  },
  brick: {
    width: 0.5,
    height: 0.24,
    path: 'M0 0H.5M0 .12H.5M0 .24H.5M.125 0V.12M.375 .12V.24',
  },
  isogrid: {
    width: 0.32,
    height: 0.277,
    path: 'M0 0H.32M0 .277H.32M0 0 .16 .277 .32 0M-.16 .277 0 0M.32 0 .48 .277',
  },
  voronoi: {
    width: 0.8,
    height: 0.8,
    path: 'M0 .16 .144 .08 .32 0M.144 .08 .256 .272 .088 .4 0 .352M.256 .272 .472 .232 .56 .08 .48 0M.472 .232 .624 .408 .8 .32M.624 .408 .56 .64 .384 .72 .248 .552 .088 .608 0 .56M.088 .4V.608M.248 .552 .312 .392 .256 .272M.56 .64 .712 .8M.384 .72 .32 .8M.8 .16 .72 .184 .8 .32M0 .16 .096 0',
  },
  'weave-1': {
    width: 0.4,
    height: 0.4,
    transform: 'rotate(45)',
    path: 'M.025 .025H.175V.105Q.175 .125 .155 .125H.045Q.025 .125 .025 .105ZM.225 .225H.375V.305Q.375 .325 .355 .325H.245Q.225 .325 .225 .305ZM.225 .025H.305Q.325 .025 .325 .045V.155Q.325 .175 .305 .175H.225ZM.025 .225H.105Q.125 .225 .125 .245V.355Q.125 .375 .105 .375H.025Z',
  },
  'weave-2': {
    width: 0.4,
    height: 0.4,
    path: 'M.035 .035Q.035 .015 .055 .015H.145Q.165 .015 .165 .035V.165Q.165 .185 .145 .185H.055Q.035 .185 .035 .165ZM.235 .235Q.235 .215 .255 .215H.345Q.365 .215 .365 .235V.365Q.365 .385 .345 .385H.255Q.235 .385 .235 .365ZM.235 .035H.365Q.385 .035 .385 .055V.145Q.385 .165 .365 .165H.235Q.215 .165 .215 .145V.055Q.215 .035 .235 .035ZM.035 .235H.165Q.185 .235 .185 .255V.345Q.185 .365 .165 .365H.035Q.015 .365 .015 .345V.255Q.015 .235 .035 .235Z',
  },
}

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

function patternEntries(textures: readonly TextureId[]) {
  return [...new Set(textures)].flatMap((texture) =>
    texture !== 'smooth' && Object.hasOwn(patterns, texture)
      ? [{ texture, pattern: patterns[texture] }]
      : [],
  )
}

export function textureFill(idPrefix: string, texture: TextureId): string {
  return texture === 'smooth' ? 'none' : `url(#${idPrefix}-${texture})`
}

export function TextureDefinitions({
  idPrefix,
  textures,
}: {
  idPrefix: string
  textures: readonly TextureId[]
}) {
  return (
    <>
      {patternEntries(textures).map(({ texture, pattern }) => (
        <pattern
          key={texture}
          id={`${idPrefix}-${texture}`}
          patternUnits="userSpaceOnUse"
          width={pattern.width}
          height={pattern.height}
          patternTransform={pattern.transform}
        >
          {pattern.facets && (
            <path d={pattern.facets} fill="#000" fillOpacity="0.055" />
          )}
          <path
            d={pattern.path}
            fill="none"
            stroke="#000"
            strokeOpacity="0.2"
            strokeWidth="0.018"
            strokeLinejoin="round"
          />
          <path
            d={pattern.path}
            transform="translate(-0.009 -0.009)"
            fill="none"
            stroke="#fff"
            strokeOpacity="0.3"
            strokeWidth="0.012"
            strokeLinejoin="round"
          />
        </pattern>
      ))}
    </>
  )
}

function escapeAttribute(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
}

/** Export uses the same allowlisted geometry and relief layers as the preview. */
export function renderTextureDefinitions(
  idPrefix: string,
  textures: readonly TextureId[],
): string {
  return patternEntries(textures)
    .map(
      ({ texture, pattern }) =>
        `<pattern id="${escapeAttribute(`${idPrefix}-${texture}`)}" patternUnits="userSpaceOnUse" width="${pattern.width}" height="${pattern.height}"${pattern.transform ? ` patternTransform="${pattern.transform}"` : ''}>${pattern.facets ? `<path d="${pattern.facets}" fill="#000" fill-opacity="0.055"/>` : ''}<path d="${pattern.path}" fill="none" stroke="#000" stroke-opacity="0.2" stroke-width="0.018" stroke-linejoin="round"/><path d="${pattern.path}" transform="translate(-0.009 -0.009)" fill="none" stroke="#fff" stroke-opacity="0.3" stroke-width="0.012" stroke-linejoin="round"/></pattern>`,
    )
    .join('')
}

export function TextureSwatch({ texture }: { texture: TextureId }) {
  const prefix = `swatch-${useId().replaceAll(':', '')}`
  return (
    <svg
      viewBox="0 0 1 1"
      width="24"
      height="24"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <TextureDefinitions idPrefix={prefix} textures={[texture]} />
      </defs>
      <rect width="1" height="1" fill="#e8e7df" />
      {texture !== 'smooth' && (
        <rect width="1" height="1" fill={textureFill(prefix, texture)} />
      )}
    </svg>
  )
}
