import { readFileSync } from 'node:fs'
import { vi } from 'vitest'
import { TEXTURE_MAPS } from './textureMaps'

export function readTextureMap(key: string) {
  return readFileSync(new URL(`../assets/textures/${key}.png`, import.meta.url))
}

export function mockTextureMapDownloads() {
  const fetchMap = vi.fn(async (href: string, _options?: RequestInit) => {
    const map = TEXTURE_MAPS.find((map) => map.href === href)
    return map
      ? new Response(readTextureMap(map.key), {
          headers: { 'Content-Type': 'image/png' },
        })
      : new Response(null, { status: 404 })
  })
  vi.stubGlobal('fetch', fetchMap)
  return fetchMap
}
