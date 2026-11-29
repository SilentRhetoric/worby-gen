import { afterEach, expect, it, vi } from 'vitest'
import { mockTextureMapDownloads, readTextureMap } from './textureMapTestAssets'
import { loadEmbeddedTextureMaps, TEXTURE_MAPS } from './textureMaps'

afterEach(() => vi.unstubAllGlobals())

it('shares concurrent requests and embeds the bytes from the canonical preview URL', async () => {
  const map = TEXTURE_MAPS[0]
  const fetchMap = mockTextureMapDownloads()
  const [first, second] = await Promise.all([
    loadEmbeddedTextureMaps([{ ...map, href: 'https://example.invalid/' }]),
    loadEmbeddedTextureMaps([map]),
  ])

  expect(fetchMap).toHaveBeenCalledExactlyOnceWith(map.href, {
    mode: 'same-origin',
    redirect: 'error',
  })
  expect(first.get(map.key)).toBe(
    `data:image/png;base64,${readTextureMap(map.key).toString('base64')}`,
  )
  expect(second).toEqual(first)
})

it('rejects missing and invalid responses and lets the next export retry', async () => {
  const map = TEXTURE_MAPS[1]
  const fetchMap = mockTextureMapDownloads()
  fetchMap.mockResolvedValueOnce(new Response(null, { status: 404 }))
  fetchMap.mockResolvedValueOnce(new Response('<html></html>'))

  await expect(loadEmbeddedTextureMaps([map])).rejects.toThrow('Could not load')
  await expect(loadEmbeddedTextureMaps([map])).rejects.toThrow(
    'not a PNG image',
  )
  expect((await loadEmbeddedTextureMaps([map])).get(map.key)).toMatch(
    /^data:image\/png;base64,/,
  )
  expect(fetchMap).toHaveBeenCalledTimes(3)
})
