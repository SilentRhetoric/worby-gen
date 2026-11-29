import { afterEach, describe, expect, it, vi } from 'vitest'
import { exportDesignPng, exportDesignSvg, renderDesignSvg } from './export'
import { COLORS, TEXTURES, type Design, type TextureId } from './types'
import { mockTextureMapDownloads } from './textureMapTestAssets'
import { COMPONENT_INSET, componentFaceExtent } from './textureMaps'

function imageDimensions(svg: string) {
  const dimensions = svg.match(/^<svg[^>]*width="(\d+)" height="(\d+)"/)
  if (!dimensions) throw new Error('Export must declare its raster dimensions')
  return { width: Number(dimensions[1]), height: Number(dimensions[2]) }
}

function mockImageDownloads(onClick?: () => void) {
  vi.useFakeTimers()
  const links: {
    href: string
    download: string
    click: ReturnType<typeof vi.fn>
    remove: ReturnType<typeof vi.fn>
  }[] = []
  const drawImage = vi.fn()
  const canvas = {
    width: 0,
    height: 0,
    getContext: () => ({ drawImage }),
    toBlob: (callback: (blob: Blob) => void) =>
      callback(new Blob(['image'], { type: 'image/png' })),
  }
  vi.stubGlobal('document', {
    createElement: (tag: string) => {
      if (tag === 'canvas') return canvas
      const link = {
        href: '',
        download: '',
        click: vi.fn(onClick),
        remove: vi.fn(),
      }
      links.push(link)
      return link
    },
    body: { appendChild: vi.fn() },
  })
  vi.stubGlobal(
    'Image',
    class {
      naturalWidth = 2400
      naturalHeight = 1800
      onload: (() => void) | null = null
      set src(_value: string) {
        this.onload?.()
      }
    },
  )
  let objectUrls = 0
  const revokeObjectURL = vi.fn()
  vi.stubGlobal('URL', {
    createObjectURL: () => `blob:image-download-${++objectUrls}`,
    revokeObjectURL,
  })
  vi.stubGlobal('window', { setTimeout })
  return { links, drawImage, revokeObjectURL }
}

describe('design image export', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  const design: Design = {
    width: 4,
    height: 3,
    seed: 'export-test',
    components: [
      { id: 'a', x: 0, y: 0, width: 3, height: 3, color: 'red' },
      { id: 'b', x: 3, y: 0, width: 1, height: 3, color: 'white' },
    ],
  }

  it('exports a self-contained image with a 2400px longest edge', async () => {
    const svg = await renderDesignSvg(design, false)
    const size = imageDimensions(svg)
    expect(size.width).toBe(2400)
    expect(size.height).toBeGreaterThan(0)
    expect(size.height).toBeLessThan(2400)
    expect(svg).toContain('xmlns="http://www.w3.org/2000/svg"')
    expect(svg).not.toMatch(/(?:href|url\()=/)
  })

  it.each([
    [1, 20],
    [20, 1],
  ])(
    'preserves a %ix%i wall without an oversized raster',
    async (width, height) => {
      const svg = await renderDesignSvg(
        { ...design, width, height, components: [] },
        true,
      )
      const size = imageDimensions(svg)
      expect(Math.max(size.width, size.height)).toBe(2400)
      expect(Math.min(size.width, size.height)).toBeGreaterThan(0)
      expect(size.width / size.height).toBeCloseTo(
        (width + 0.6) / (height + 0.6),
        1,
      )
      expect(svg).toContain(`viewBox="0 0 ${width + 0.6} ${height + 0.6}"`)
    },
  )

  it('includes unit lines only when the grid is requested', async () => {
    expect(await renderDesignSvg(design, false)).not.toContain('<line ')
    const svg = await renderDesignSvg(design, true)
    expect(svg.match(/<line /g)).toHaveLength(5)
    expect(svg).toContain('<line x1="3" y1="0" x2="3" y2="3"/>')
    expect(svg).toContain('<line x1="0" y1="2" x2="4" y2="2"/>')
  })

  it.each([Number.MAX_SAFE_INTEGER, Number.NaN, '5'])(
    'rejects invalid wall dimensions before building export markup: %j',
    async (width) => {
      const invalid = Object.assign({ ...design }, { width })
      await expect(renderDesignSvg(invalid, true)).rejects.toThrow(
        'invalid export dimensions',
      )
    },
  )

  it.each([{ x: '0' }, { height: '3' }, { width: 20 }, { color: 'unknown' }])(
    'rejects invalid component fields before building export markup: %j',
    async (fields) => {
      const components = [Object.assign({ ...design.components[0] }, fields)]
      await expect(
        renderDesignSvg({ ...design, components }, false),
      ).rejects.toThrow('invalid export geometry or color')
    },
  )

  it('exports the current component geometry and overridden colors', async () => {
    const changed = {
      ...design,
      components: design.components.map((component) =>
        component.id === 'b'
          ? { ...component, color: 'blue' as const }
          : component,
      ),
    }
    const svg = await renderDesignSvg(changed, false)
    expect(svg).toContain(
      `<rect x="${3 + COMPONENT_INSET}" y="${COMPONENT_INSET}" width="${componentFaceExtent(1)}" height="${componentFaceExtent(3)}"`,
    )
    expect(svg).toContain(
      `fill="${COLORS.find((color) => color.id === 'blue')!.hex}"`,
    )
    expect(svg).not.toContain(
      `fill="${COLORS.find((color) => color.id === 'white')!.hex}"`,
    )
  })

  it('exports all fifty color/texture combinations with local, reusable relief definitions', async () => {
    mockTextureMapDownloads()
    const textured: Design = {
      width: 10,
      height: 5,
      seed: 'texture-export',
      texturesEnabled: true,
      components: COLORS.flatMap((color, y) =>
        TEXTURES.map((texture, x) => ({
          id: `${color.id}-${texture.id}`,
          x,
          y,
          width: 1,
          height: 1,
          color: color.id,
          texture: texture.id,
        })),
      ),
    }
    const svg = await renderDesignSvg(textured, false)
    expect(svg).toBe(await renderDesignSvg(textured, false))
    expect(svg.match(/<pattern /g)).toHaveLength(9)
    expect(svg.match(/data:image\/png;base64,/g)).toHaveLength(9)
    expect(svg.match(/fill="url\(#worby-texture-/g)).toHaveLength(45)
    for (const color of COLORS) {
      for (const texture of TEXTURES) {
        expect(svg).toContain(
          `${color.id}, ${texture.name} texture, 1 by 1 units`,
        )
      }
      expect(svg.match(new RegExp(`fill="${color.hex}"`, 'g'))).toHaveLength(10)
    }
    expect(svg).not.toMatch(
      /<(?:script|filter)|href="(?:https?:|\/|javascript:)/,
    )
    expect(svg).not.toContain('<line ')
    expect(
      (await renderDesignSvg(textured, true)).match(/<pattern /g),
    ).toHaveLength(9)
  })

  it('exports disabled and legacy designs as smooth even when texture metadata is present', async () => {
    const textured = {
      ...design,
      components: design.components.map((component) => ({
        ...component,
        texture: 'dots' as const,
      })),
    }
    for (const texturesEnabled of [false, undefined]) {
      const svg = await renderDesignSvg({ ...textured, texturesEnabled }, false)
      expect(svg).not.toContain('<pattern ')
      expect(svg).not.toContain('url(')
      expect(svg.match(/Smooth texture/g)).toHaveLength(2)
    }
  })

  it('does not copy arbitrary component text into image markup', async () => {
    const untrusted = '<script>alert(1)</script>'
    const svg = await renderDesignSvg(
      {
        ...design,
        seed: untrusted,
        texturesEnabled: true,
        components: design.components.map((component) => ({
          ...component,
          id: untrusted,
          texture: untrusted as TextureId,
        })),
      },
      false,
    )
    expect(svg).not.toContain(untrusted)
    expect(svg).not.toContain('<pattern ')
    expect(svg).toContain('Smooth texture')
  })

  it('names both image formats after the applied seed, including custom seeds', async () => {
    const { links, drawImage } = mockImageDownloads()
    for (const seed of ['amber-river-otter-123456', 'My_Custom-Seed']) {
      await exportDesignSvg({ ...design, seed }, false)
      await exportDesignPng({ ...design, seed }, false)
    }
    expect(links.map(({ download }) => download)).toEqual([
      'amber-river-otter-123456.svg',
      'amber-river-otter-123456.png',
      'My_Custom-Seed.svg',
      'My_Custom-Seed.png',
    ])
    expect(drawImage).toHaveBeenCalledTimes(2)
    for (const link of links) {
      expect(link.click).toHaveBeenCalledOnce()
      expect(link.remove).toHaveBeenCalledOnce()
    }
  })

  it('gives same-sized designs with different seeds different filenames', async () => {
    const { links } = mockImageDownloads()
    await exportDesignSvg({ ...design, seed: 'gentle-maple' }, false)
    await exportDesignSvg({ ...design, seed: 'quiet-otter' }, false)
    expect(links.map(({ download }) => download)).toEqual([
      'gentle-maple.svg',
      'quiet-otter.svg',
    ])
  })

  it.each([
    ['../../Café room\\tile\u0000\u202E.png', 'Cafe-room-tile-png'],
    ['  clean   seed  ', 'clean-seed'],
    ['con', 'worby-con'],
    ['LPT9.', 'worby-LPT9'],
    ['', 'worby-design'],
    ['.../\\\u0000\u202E', 'worby-design'],
    ['a'.repeat(200), 'a'.repeat(80)],
  ])(
    'safely names arbitrary seeds in both formats: %j',
    async (seed, basename) => {
      const { links } = mockImageDownloads()
      await exportDesignSvg({ ...design, seed }, false)
      await exportDesignPng({ ...design, seed }, false)
      expect(links.map(({ download }) => download)).toEqual([
        `${basename}.svg`,
        `${basename}.png`,
      ])
    },
  )

  it.each(['append', 'click'])(
    'releases the object URL and temporary anchor if download %s fails',
    async (failure) => {
      const error = new Error('Download failed')
      const fail = () => {
        throw error
      }
      const link = {
        href: '',
        download: '',
        click: failure === 'click' ? fail : vi.fn(),
        remove: vi.fn(),
      }
      const revokeObjectURL = vi.fn()
      vi.stubGlobal('document', {
        createElement: () => link,
        body: { appendChild: failure === 'append' ? fail : vi.fn() },
      })
      vi.stubGlobal('URL', {
        createObjectURL: () => 'blob:failed-download',
        revokeObjectURL,
      })

      await expect(exportDesignSvg(design, false)).rejects.toThrow(error)
      expect(link.remove).toHaveBeenCalledOnce()
      expect(revokeObjectURL).toHaveBeenCalledExactlyOnceWith(
        'blob:failed-download',
      )
    },
  )

  it('releases both PNG rendering and download resources if saving fails', async () => {
    const error = new Error('Download failed')
    const { links, revokeObjectURL } = mockImageDownloads(() => {
      throw error
    })

    await expect(exportDesignPng(design, false)).rejects.toThrow(error)

    expect(links[0].download).toBe('export-test.png')
    expect(links[0].remove).toHaveBeenCalledOnce()
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:image-download-1')
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:image-download-2')
    expect(vi.getTimerCount()).toBe(0)
  })

  it('keeps a successful download readable briefly, then releases its object URL', async () => {
    vi.useFakeTimers()
    const link = { href: '', download: '', click: vi.fn(), remove: vi.fn() }
    const revokeObjectURL = vi.fn()
    vi.stubGlobal('document', {
      createElement: () => link,
      body: { appendChild: vi.fn() },
    })
    vi.stubGlobal('window', { setTimeout })
    vi.stubGlobal('URL', {
      createObjectURL: () => 'blob:successful-download',
      revokeObjectURL,
    })

    await exportDesignSvg(design, false)

    expect(link.download).toBe('export-test.svg')
    expect(link.click).toHaveBeenCalledOnce()
    expect(link.remove).toHaveBeenCalledOnce()
    expect(revokeObjectURL).not.toHaveBeenCalled()
    vi.runAllTimers()
    expect(revokeObjectURL).toHaveBeenCalledExactlyOnceWith(
      'blob:successful-download',
    )
  })
})
