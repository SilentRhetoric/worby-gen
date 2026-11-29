import { createHash } from 'node:crypto'
import { inflateSync } from 'node:zlib'
import { afterEach, describe, expect, it, vi } from 'vitest'
import manifest from './texture-map-manifest.json'
import {
  mockTextureMapDownloads,
  readTextureMap as readMap,
} from './textureMapTestAssets'
import { COMPONENT_GAP_MM, COMPONENT_INSET, GRID_PITCH_MM } from './textureMaps'
import {
  getTextureOverlaySpec,
  renderTextureDefinitions,
  renderTextureOverlay,
} from './textures'
import { renderDesignSvg } from './export'
import { transformDesign } from './transforms'
import { COLORS, TEXTURES, type Design, type WallComponent } from './types'

/** Decode the committed PNG directly, without a browser or image dependency. */
function pngPixels(png: Buffer, width: number, height: number) {
  const compressed: Buffer[] = []
  let palette: Buffer = Buffer.alloc(0)
  let transparency: Buffer = Buffer.alloc(0)
  for (let offset = 8; offset < png.length;) {
    const length = png.readUInt32BE(offset)
    const type = png.toString('ascii', offset + 4, offset + 8)
    const chunk = png.subarray(offset + 8, offset + 8 + length)
    if (type === 'IDAT') compressed.push(chunk)
    else if (type === 'PLTE') palette = chunk
    else if (type === 'tRNS') transparency = chunk
    offset += length + 12
  }
  const bitDepth = png[24]
  const indexed = png[25] === 3
  const bytesPerPixel = indexed ? 1 : 4
  const rowBytes = indexed ? Math.ceil((width * bitDepth) / 8) : width * 4
  const scanlines = inflateSync(Buffer.concat(compressed))
  expect(scanlines.length).toBe((rowBytes + 1) * height)
  const decoded = new Uint8Array(rowBytes * height)
  for (let y = 0; y < height; y++) {
    const filter = scanlines[y * (rowBytes + 1)]
    expect(filter).toBeLessThanOrEqual(4)
    for (let x = 0; x < rowBytes; x++) {
      const index = y * rowBytes + x
      const left = x >= bytesPerPixel ? decoded[index - bytesPerPixel] : 0
      const up = y > 0 ? decoded[index - rowBytes] : 0
      const upperLeft =
        y > 0 && x >= bytesPerPixel
          ? decoded[index - rowBytes - bytesPerPixel]
          : 0
      let prediction = 0
      if (filter === 1) prediction = left
      else if (filter === 2) prediction = up
      else if (filter === 3) prediction = Math.floor((left + up) / 2)
      else if (filter === 4) {
        const p = left + up - upperLeft
        const a = Math.abs(p - left)
        const b = Math.abs(p - up)
        const c = Math.abs(p - upperLeft)
        prediction = a <= b && a <= c ? left : b <= c ? up : upperLeft
      }
      decoded[index] =
        (scanlines[y * (rowBytes + 1) + 1 + x] + prediction) & 255
    }
  }
  if (!indexed) return decoded
  expect(palette.length).toBeGreaterThan(0)
  expect(transparency.length).toBeGreaterThan(0)
  const pixels = new Uint8Array(width * height * 4)
  const indexMask = (1 << bitDepth) - 1
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const byte = decoded[y * rowBytes + Math.floor((x * bitDepth) / 8)]
      const shift = 8 - bitDepth - ((x * bitDepth) % 8)
      const paletteIndex = (byte >> shift) & indexMask
      const target = (y * width + x) * 4
      pixels[target] = palette[paletteIndex * 3]
      pixels[target + 1] = palette[paletteIndex * 3 + 1]
      pixels[target + 2] = palette[paletteIndex * 3 + 2]
      pixels[target + 3] = transparency[paletteIndex] ?? 255
    }
  }
  return pixels
}

/** Apply SVG's right-to-left transform list to a point in source coordinates. */
function applySvgTransform(transform: string, point: number[]) {
  let [x, y] = point
  const operations = [...transform.matchAll(/([a-zA-Z]+)\(([^)]*)\)/g)]
  for (const [, name, values] of operations.reverse()) {
    const args = values.trim().split(/[ ,]+/).map(Number)
    if (name === 'translate') {
      x += args[0]
      y += args[1] ?? 0
    } else if (name === 'scale') {
      x *= args[0]
      y *= args[1] ?? args[0]
    } else if (name === 'rotate') {
      const angle = (args[0] * Math.PI) / 180
      const nextX = Math.cos(angle) * x - Math.sin(angle) * y
      y = Math.sin(angle) * x + Math.cos(angle) * y
      x = nextX
    } else throw new Error(`Unexpected SVG transform ${name}`)
  }
  return [x, y]
}

describe('STL-derived texture maps', () => {
  it('contains each supplied physical size for all nine textures with reproducible provenance', () => {
    expect(manifest).toHaveLength(36)
    expect(new Set(manifest.map(({ key }) => key)).size).toBe(36)
    for (const { id: texture } of TEXTURES.filter(
      ({ id }) => id !== 'smooth',
    )) {
      for (const [widthUnits, heightUnits] of [
        [1, 1],
        [2, 1],
        [2, 2],
        [3, 1],
      ]) {
        const entry = manifest.find(
          (map) =>
            map.texture === texture &&
            map.widthUnits === widthUnits &&
            map.heightUnits === heightUnits,
        )
        expect(entry).toBeDefined()
        expect(entry!.widthMm).toBeCloseTo(widthUnits * 70 - 5, 1)
        expect(entry!.heightMm).toBeCloseTo(heightUnits * 70 - 5, 1)
        expect(entry!.pixelWidth).toBe(Math.round(entry!.widthMm * 8))
        expect(entry!.pixelHeight).toBe(Math.round(entry!.heightMm * 8))
        expect(entry!.source).toMatch(/\.stl$/i)
        expect(entry!.sourceSha256).toMatch(/^[a-f\d]{64}$/)
        expect(entry!.mapSha256).toMatch(/^[a-f\d]{64}$/)
        expect(Number.isFinite(entry!.reliefMinMm)).toBe(true)
        expect(Number.isFinite(entry!.reliefMaxMm)).toBe(true)
        expect(entry!.reliefMaxMm).toBeGreaterThan(entry!.reliefMinMm)
      }
    }
  })

  it('keeps every committed image consistent with its physical map metadata and hash', () => {
    for (const entry of manifest) {
      const png = readMap(entry.key)
      expect(png.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a')
      expect(png.toString('ascii', 12, 16)).toBe('IHDR')
      expect(png.readUInt32BE(16)).toBe(entry.pixelWidth)
      expect(png.readUInt32BE(20)).toBe(entry.pixelHeight)
      expect([3, 6]).toContain(png[25])
      expect(png[25] === 3 ? [1, 2, 4, 8] : [8]).toContain(png[24])
      expect(png[26]).toBe(0)
      expect(png[27]).toBe(0)
      expect(png[28]).toBe(0)
      expect(createHash('sha256').update(png).digest('hex')).toBe(
        entry.mapSha256,
      )
    }
  })

  it('uses neutral translucent relief so the same texture can overlay every tile color', () => {
    for (const entry of manifest.filter(
      ({ widthUnits, heightUnits }) => widthUnits === 1 && heightUnits === 1,
    )) {
      const pixels = pngPixels(
        readMap(entry.key),
        entry.pixelWidth,
        entry.pixelHeight,
      )
      let neutral = true
      let transparent = false
      let relief = false
      for (let index = 0; index < pixels.length; index += 4) {
        neutral &&=
          pixels[index] === pixels[index + 1] &&
          pixels[index] === pixels[index + 2]
        transparent ||= pixels[index + 3] < 16
        relief ||= pixels[index + 3] > 16
      }
      expect(neutral).toBe(true)
      expect(transparent).toBe(true)
      expect(relief).toBe(true)
    }
  })
})

describe('physical texture placement', () => {
  afterEach(() => vi.unstubAllGlobals())
  it('uses the measured seventy millimeter pitch and five millimeter module gap', () => {
    expect(GRID_PITCH_MM).toBe(70)
    expect(COMPONENT_GAP_MM).toBe(5)
    expect(COMPONENT_INSET * 2 * GRID_PITCH_MM).toBe(COMPONENT_GAP_MM)
  })

  it('selects exact size maps and rotates portrait tiles without stretching their source geometry', () => {
    for (const { id: texture } of TEXTURES.filter(
      ({ id }) => id !== 'smooth',
    )) {
      for (const [width, height, sourceWidth, sourceHeight, rotation] of [
        [1, 1, 1, 1, 0],
        [2, 1, 2, 1, 0],
        [1, 2, 2, 1, 90],
        [2, 2, 2, 2, 0],
        [3, 1, 3, 1, 0],
        [1, 3, 3, 1, 90],
      ]) {
        const spec = getTextureOverlaySpec(texture, width, height)!
        expect(spec.kind).toBe('exact')
        expect(spec.rotation).toBe(rotation)
        expect(spec.map.widthUnits).toBe(sourceWidth)
        expect(spec.map.heightUnits).toBe(sourceHeight)
        expect(spec.faceWidth * 70).toBeCloseTo(width * 70 - 5, 8)
        expect(spec.faceHeight * 70).toBeCloseTo(height * 70 - 5, 8)
        const sourceWidthMm =
          rotation === 90 ? spec.map.heightMm : spec.map.widthMm
        const sourceHeightMm =
          rotation === 90 ? spec.map.widthMm : spec.map.heightMm
        expect(Math.abs(spec.faceWidth * 70 - sourceWidthMm)).toBeLessThan(0.01)
        expect(Math.abs(spec.faceHeight * 70 - sourceHeightMm)).toBeLessThan(
          0.01,
        )
      }
    }
  })

  it('keeps the same source surface when textured components rotate or flip', () => {
    for (const { id: texture } of TEXTURES.filter(
      ({ id }) => id !== 'smooth',
    )) {
      for (const [width, height] of [
        [1, 1],
        [2, 1],
        [1, 2],
        [2, 2],
        [3, 1],
        [1, 3],
        [2, 3],
      ]) {
        const original: Design = {
          width,
          height,
          seed: 'physical-source-identity',
          texturesEnabled: true,
          components: [
            { id: 'tile', x: 0, y: 0, width, height, color: 'red', texture },
          ],
        }
        const source = getTextureOverlaySpec(texture, width, height)!
        for (const action of [
          'flip-horizontal',
          'flip-vertical',
          'rotate-clockwise',
          'rotate-counterclockwise',
        ] as const) {
          const tile = transformDesign(original, action).components[0]
          const transformed = getTextureOverlaySpec(
            texture,
            tile.width,
            tile.height,
            tile,
          )!
          expect(transformed.kind).toBe(source.kind)
          expect(transformed.map.sourceSha256).toBe(source.map.sourceSha256)
          expect(transformed.map.href).toBe(source.map.href)
        }
      }
    }
  })

  it('extends unsupported sizes at a fixed physical density instead of enlarging the motif', () => {
    for (const { id: texture } of TEXTURES.filter(
      ({ id }) => id !== 'smooth',
    )) {
      const sizes = [
        [1, 4],
        [2, 3],
        [3, 2],
        [4, 4],
        [5, 5],
      ]
      const specs = sizes.map(([width, height]) =>
        getTextureOverlaySpec(texture, width, height)!,
      )
      for (const [index, spec] of specs.entries()) {
        expect(spec.kind).toBe('repeat')
        expect(spec.map.widthUnits).toBe(2)
        expect(spec.map.heightUnits).toBe(2)
        expect(spec.cropInset * GRID_PITCH_MM).toBeCloseTo(5, 8)
        expect(spec.patternWidth).toBe(specs[0].patternWidth)
        expect(spec.patternHeight).toBe(specs[0].patternHeight)
        expect(spec.patternWidth * GRID_PITCH_MM).toBeCloseTo(2 * (135 - 10), 1)
        expect(spec.patternHeight * GRID_PITCH_MM).toBeCloseTo(
          2 * (135 - 10),
          1,
        )
        expect(spec.faceWidth * 70).toBeCloseTo(sizes[index][0] * 70 - 5, 8)
        expect(spec.faceHeight * 70).toBeCloseTo(sizes[index][1] * 70 - 5, 8)
      }
    }
  })

  it.each([
    'flip-horizontal',
    'flip-vertical',
    'rotate-clockwise',
    'rotate-counterclockwise',
  ] as const)(
    'keeps the same physical repeat phase after %s on a five by four component',
    async (action) => {
      const original: Design = {
        width: 5,
        height: 4,
        maxComponentWidth: 5,
        maxComponentHeight: 5,
        seed: 'repeat-phase',
        texturesEnabled: true,
        components: [
          {
            id: 'tile',
            x: 0,
            y: 0,
            width: 5,
            height: 4,
            color: 'red',
            texture: 'weave-1',
          },
        ],
      }
      const tile = transformDesign(original, action).components[0]
      const spec = getTextureOverlaySpec(
        'weave-1',
        tile.width,
        tile.height,
        tile,
      )!
      mockTextureMapDownloads()
      const definitions = await renderTextureDefinitions('phase', [
        { ...tile, texture: 'weave-1' },
      ])
      const pattern = definitions.slice(
        definitions.indexOf(`<pattern id="phase-${spec.key}"`),
      )
      const patternTransform = pattern.match(
        /^<pattern[^>]* patternTransform="([^"]+)"/,
      )?.[1]
      const groupTransform = pattern.match(
        /^<pattern[^>]*><g transform="([^"]+)"/,
      )?.[1]
      const transform = patternTransform ?? groupTransform ?? ''
      const sourcePoint = [0.31, 0.73]
      const width = 5 - 5 / 70
      const height = 4 - 5 / 70
      const [x, y] = sourcePoint
      const expected =
        action === 'flip-horizontal'
          ? [width - x, y]
          : action === 'flip-vertical'
            ? [x, height - y]
            : action === 'rotate-clockwise'
              ? [height - y, x]
              : [y, width - x]
      const actual = applySvgTransform(transform, sourcePoint)
      expect(actual[0]).toBeCloseTo(expected[0], 10)
      expect(actual[1]).toBeCloseTo(expected[1], 10)
    },
  )

  it('anchors relief to the component so moving a tile cannot change the visible surface phase', () => {
    const tile: WallComponent = {
      id: 'phase',
      x: 0,
      y: 0,
      width: 2,
      height: 1,
      color: 'red',
      texture: 'dots',
    }
    const first = renderTextureOverlay('test', 'dots', tile)
    const second = renderTextureOverlay('test', 'dots', { ...tile, x: 5, y: 7 })
    const localTranslation = /transform="translate\(([-\d.]+) ([-\d.]+)\)"/
    const firstOrigin = first.match(localTranslation)!
    const secondOrigin = second.match(localTranslation)!
    expect(firstOrigin).not.toBeNull()
    expect(secondOrigin).not.toBeNull()
    expect(Number(secondOrigin[1]) - Number(firstOrigin[1])).toBeCloseTo(5, 8)
    expect(Number(secondOrigin[2]) - Number(firstOrigin[2])).toBeCloseTo(7, 8)
    expect(first.replace(localTranslation, 'LOCAL_ORIGIN')).toBe(
      second.replace(localTranslation, 'LOCAL_ORIGIN'),
    )
  })

  it('embeds each texture map only once on a maximum four hundred component wall', async () => {
    mockTextureMapDownloads()
    const design: Design = {
      width: 20,
      height: 20,
      seed: 'map-resource-budget',
      texturesEnabled: true,
      components: Array.from({ length: 400 }, (_, index) => ({
        id: `tile-${index}`,
        x: index % 20,
        y: Math.floor(index / 20),
        width: 1,
        height: 1,
        color: COLORS[index % COLORS.length].id,
        texture: TEXTURES[index % TEXTURES.length].id,
      })),
    }
    const svg = await renderDesignSvg(design, false)
    expect(svg.match(/data:image\/png;base64,/g)).toHaveLength(9)
    expect(svg).not.toMatch(
      /href="(?:https?:|\/|javascript:)|<script|<foreignObject|<filter/,
    )
    expect(Buffer.byteLength(svg, 'utf8')).toBeLessThan(4 * 1024 * 1024)
  })
})
