import { describe, expect, it, vi } from 'vitest'
import { generateDesign } from './generator'
import { loadState, saveState, type SavedState } from './storage'
import { getTextureOrientation } from './textureOrientation'
import { renderTextureOverlay } from './textures'
import { transformDesign, type CanvasTransform } from './transforms'
import {
  DEFAULT_SETTINGS,
  DEFAULT_TEXTURE_RULES,
  type Design,
  type TextureRotation,
} from './types'

const actions: CanvasTransform[] = [
  'rotate-clockwise',
  'rotate-counterclockwise',
  'flip-horizontal',
  'flip-vertical',
]

function textureVector(rotation: TextureRotation, mirrored: boolean) {
  const x = mirrored ? -0.37 : 0.37
  const y = 0.21
  if (rotation === 90) return [-y, x]
  if (rotation === 180) return [-x, -y]
  if (rotation === 270) return [y, -x]
  return [x, y]
}

function transformedVector([x, y]: number[], action: CanvasTransform) {
  if (action === 'rotate-clockwise') return [-y, x]
  if (action === 'rotate-counterclockwise') return [y, -x]
  if (action === 'flip-horizontal') return [-x, y]
  return [x, -y]
}

function orientedDesign(rotation: TextureRotation, mirrored: boolean): Design {
  return {
    width: 2,
    height: 2,
    maxComponentWidth: 4,
    maxComponentHeight: 4,
    texturesEnabled: true,
    avoidAdjacentColors: true,
    avoidAdjacentTextures: false,
    textureRules: structuredClone(DEFAULT_TEXTURE_RULES),
    mode: 'balanced',
    seed: 'physical-orientation',
    components: [
      {
        id: 'tile',
        x: 0,
        y: 0,
        width: 2,
        height: 2,
        color: 'red',
        texture: 'weave-1',
        textureRotation: rotation,
        textureMirrored: mirrored,
      },
    ],
  }
}

describe('physical texture orientation', () => {
  it('uses the portrait defaults for malformed orientation and omits invalid SVG positions', () => {
    const component = {
      ...orientedDesign(0, false).components[0],
      width: 1,
      textureRotation: '90',
      textureMirrored: 'true',
    } as unknown as Design['components'][number]
    expect(getTextureOrientation(component)).toEqual({
      rotation: 90,
      mirrored: false,
    })
    expect(renderTextureOverlay('test', 'dots', { ...component, x: NaN })).toBe(
      '',
    )
    expect(renderTextureOverlay('test', 'dots', component)).toContain('r90-m0')
  })

  it('keeps legacy portrait source defaults distinct from explicit stored angles', () => {
    for (const height of [2, 3]) {
      expect(getTextureOrientation({ width: 1, height })).toEqual({
        rotation: 90,
        mirrored: false,
      })
      expect(
        getTextureOrientation({
          width: 1,
          height,
          textureRotation: 270,
          textureMirrored: true,
        }),
      ).toEqual({ rotation: 270, mirrored: true })
      expect(
        getTextureOrientation({ width: 1, height, textureRotation: 0 }),
      ).toEqual({ rotation: 0, mirrored: false })
    }
    for (const [width, height] of [
      [1, 1],
      [2, 1],
      [2, 2],
      [3, 1],
      [2, 3],
      [1, 4],
    ]) {
      expect(getTextureOrientation({ width, height })).toEqual({
        rotation: 0,
        mirrored: false,
      })
    }
  })

  it.each(actions)(
    'moves the actual surface direction with the canvas for %s',
    (action) => {
      for (const rotation of [0, 90, 180, 270] as const) {
        for (const mirrored of [false, true]) {
          const source = orientedDesign(rotation, mirrored)
          const transformed = transformDesign(source, action)
          const actual = getTextureOrientation(transformed.components[0])
          expect(textureVector(actual.rotation, actual.mirrored)).toEqual(
            transformedVector(textureVector(rotation, mirrored), action),
          )
          expect(transformed.components[0].texture).toBe('weave-1')
          expect(source).toEqual(orientedDesign(rotation, mirrored))
        }
      }
    },
  )

  it('preserves exact orientation through reversible transforms and mixed actions', () => {
    for (const rotation of [0, 90, 180, 270] as const) {
      for (const mirrored of [false, true]) {
        const original = orientedDesign(rotation, mirrored)
        for (const action of ['flip-horizontal', 'flip-vertical'] as const) {
          expect(
            transformDesign(transformDesign(original, action), action),
          ).toEqual(original)
        }
        for (const action of [
          'rotate-clockwise',
          'rotate-counterclockwise',
        ] as const) {
          let transformed = original
          for (let turn = 0; turn < 4; turn++)
            transformed = transformDesign(transformed, action)
          expect(transformed).toEqual(original)
        }
        const mixed = transformDesign(
          transformDesign(
            transformDesign(
              transformDesign(original, 'flip-horizontal'),
              'rotate-clockwise',
            ),
            'rotate-counterclockwise',
          ),
          'flip-horizontal',
        )
        expect(mixed).toEqual(original)
      }
    }
  })

  it('materializes the portrait default before rotating a legacy textured component', () => {
    const original = orientedDesign(0, false)
    original.width = 1
    original.height = 3
    original.components[0] = {
      id: 'tile',
      x: 0,
      y: 0,
      width: 1,
      height: 3,
      color: 'red',
      texture: 'dots',
    }
    const turned = transformDesign(original, 'rotate-clockwise')
    expect(turned.components[0]).toMatchObject({
      width: 3,
      height: 1,
      textureRotation: 180,
      textureMirrored: false,
    })
    const reversed = transformDesign(turned, 'rotate-counterclockwise')
    expect(getTextureOrientation(reversed.components[0])).toEqual(
      getTextureOrientation(original.components[0]),
    )
  })

  it('leaves generated designs on their natural source defaults', () => {
    const design = generateDesign({
      ...DEFAULT_SETTINGS,
      texturesEnabled: true,
    }).design!
    expect(
      design.components.every(
        (component) =>
          component.textureRotation === undefined &&
          component.textureMirrored === undefined,
      ),
    ).toBe(true)
  })

  it('round-trips only the known optional orientation fields', () => {
    const design = orientedDesign(270, true)
    const state: SavedState = {
      design,
      settings: {
        ...DEFAULT_SETTINGS,
        width: 2,
        height: 2,
        texturesEnabled: true,
        colorRules: {
          white: { min: 0, max: 0 },
          black: { min: 0, max: 0 },
          red: { min: 100, max: 100 },
          blue: { min: 0, max: 0 },
          yellow: { min: 0, max: 0 },
        },
      },
      seedInput: '',
      showGrid: true,
      dirty: false,
      edited: true,
    }
    const setItem = vi.fn()
    saveState(state, { setItem })
    expect(setItem).toHaveBeenCalledOnce()
    expect(loadState({ getItem: () => setItem.mock.calls[0][1] })).toEqual(
      state,
    )
    delete design.components[0].textureRotation
    delete design.components[0].textureMirrored
    setItem.mockClear()
    saveState(state, { setItem })
    const restored = loadState({ getItem: () => setItem.mock.calls[0][1] })
    expect(
      Object.hasOwn(restored.design.components[0], 'textureRotation'),
    ).toBe(false)
    expect(
      Object.hasOwn(restored.design.components[0], 'textureMirrored'),
    ).toBe(false)
  })

  it.each([null, 45, -90, 360, '90', {}, []])(
    'rejects malformed persisted rotation %j',
    (value) => {
      const design = orientedDesign(0, false)
      Object.assign(design.components[0], { textureRotation: value })
      const state = {
        design,
        settings: DEFAULT_SETTINGS,
        seedInput: '',
        showGrid: true,
        dirty: false,
        edited: false,
      }
      expect(
        loadState({ getItem: () => JSON.stringify(state) }).settings,
      ).toEqual({ ...DEFAULT_SETTINGS, seed: expect.any(String) })
      const setItem = vi.fn()
      saveState(state, { setItem })
      expect(setItem).not.toHaveBeenCalled()
    },
  )

  it.each([null, 0, 1, 'true', {}, []])(
    'rejects malformed persisted mirroring %j',
    (value) => {
      const design = orientedDesign(0, false)
      Object.assign(design.components[0], { textureMirrored: value })
      const state = {
        design,
        settings: DEFAULT_SETTINGS,
        seedInput: '',
        showGrid: true,
        dirty: false,
        edited: false,
      }
      const setItem = vi.fn()
      saveState(state, { setItem })
      expect(setItem).not.toHaveBeenCalled()
    },
  )
})
