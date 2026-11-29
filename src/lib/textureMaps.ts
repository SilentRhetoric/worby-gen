import manifest from './texture-map-manifest.json'
import { type TextureId } from './types'

export const GRID_PITCH_MM = 70
export const COMPONENT_GAP_MM = 5
export const COMPONENT_INSET = COMPONENT_GAP_MM / (2 * GRID_PITCH_MM)

export interface TextureMap {
  key: string
  texture: Exclude<TextureId, 'smooth'>
  widthUnits: number
  heightUnits: number
  widthMm: number
  heightMm: number
  pixelWidth: number
  pixelHeight: number
  source: string
  sourceSha256: string
  href: string
}

// The preview fetches only maps that it displays. Explicit no-inline imports
// keep the default smooth app from paying for all thirty-six images up front.
const images = import.meta.glob<string>('../assets/textures/*.png', {
  eager: true,
  import: 'default',
  query: '?no-inline',
})
const embeddedCache = new Map<string, Promise<string>>()

export const TEXTURE_MAPS: readonly TextureMap[] = manifest.map((entry) => {
  const href = images[`../assets/textures/${entry.key}.png`]
  if (!href || !/^\/(?!\/)[^<>"']+$/.test(href)) {
    throw new Error(`Texture map ${entry.key} must be a local build asset.`)
  }
  return { ...entry, texture: entry.texture as TextureMap['texture'], href }
})

const mapsByKey = new Map(TEXTURE_MAPS.map((map) => [map.key, map]))
const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10]

async function embedTextureMap(map: TextureMap): Promise<string> {
  const response = await fetch(map.href, {
    mode: 'same-origin',
    redirect: 'error',
  })
  if (!response.ok) throw new Error(`Could not load texture map ${map.key}.`)

  const bytes = new Uint8Array(await response.arrayBuffer())
  if (!PNG_SIGNATURE.every((byte, index) => bytes[index] === byte)) {
    throw new Error(`Texture map ${map.key} is not a PNG image.`)
  }

  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return `data:image/png;base64,${btoa(binary)}`
}

/** Embed the same PNG assets displayed by the preview. */
export async function loadEmbeddedTextureMaps(
  maps: readonly TextureMap[],
): Promise<ReadonlyMap<string, string>> {
  return new Map(
    await Promise.all(
      maps.map(async ({ key }) => {
        const map = mapsByKey.get(key)
        if (!map) throw new Error('The requested texture image is unavailable.')
        let pending = embeddedCache.get(key)
        if (!pending) {
          pending = embedTextureMap(map).catch((error: unknown) => {
            embeddedCache.delete(key)
            throw error
          })
          embeddedCache.set(key, pending)
        }
        return [key, await pending] as const
      }),
    ),
  )
}

/** An exact canonical source; transposed placement is handled by the renderer. */
export function getTextureMap(
  texture: TextureId,
  widthUnits: number,
  heightUnits: number,
): TextureMap | null {
  return (
    TEXTURE_MAPS.find(
      (map) =>
        map.texture === texture &&
        map.widthUnits === widthUnits &&
        map.heightUnits === heightUnits,
    ) ?? null
  )
}

export function componentFaceExtent(units: number): number {
  return units - COMPONENT_GAP_MM / GRID_PITCH_MM
}
