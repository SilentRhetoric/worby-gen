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
const embeddedImages = import.meta.glob<string>('../assets/textures/*.png', {
  import: 'default',
  query: '?inline',
})
const embeddedCache = new Map<string, Promise<string>>()

export const TEXTURE_MAPS: readonly TextureMap[] = manifest.map((entry) => {
  const href = images[`../assets/textures/${entry.key}.png`]
  if (!href || !/^\/(?!\/)[^<>"']+$/.test(href)) {
    throw new Error(`Texture map ${entry.key} must be a local build asset.`)
  }
  return { ...entry, texture: entry.texture as TextureMap['texture'], href }
})

/** Import only the image data needed for a self-contained SVG/PNG download. */
export async function loadEmbeddedTextureMaps(
  maps: readonly TextureMap[],
): Promise<ReadonlyMap<string, string>> {
  return new Map(
    await Promise.all(
      maps.map(async (map) => {
        const path = `../assets/textures/${map.key}.png`
        const loader = embeddedImages[path]
        if (!loader || !TEXTURE_MAPS.some(({ key }) => key === map.key))
          throw new Error('The requested texture image is unavailable.')
        let pending = embeddedCache.get(map.key)
        if (!pending) {
          pending = loader()
            .then((href) => {
              if (!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(href))
                throw new Error(
                  'Texture downloads require embedded PNG images.',
                )
              return href
            })
            .catch((error: unknown) => {
              embeddedCache.delete(map.key)
              throw error
            })
          embeddedCache.set(map.key, pending)
        }
        return [map.key, await pending] as const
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
