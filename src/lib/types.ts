import type { ColorKit } from './kit'

export const COLORS = [
  { id: 'white', name: 'White', hex: '#ffffff' },
  { id: 'black', name: 'Black', hex: '#272725' },
  { id: 'red', name: 'Red', hex: '#e63e32' },
  { id: 'blue', name: 'Blue', hex: '#2453b7' },
  { id: 'yellow', name: 'Yellow', hex: '#f7cc37' },
] as const

export type ColorId = (typeof COLORS)[number]['id']

/** Names match Smilios's WORBY FINE Texture Pack on MakerWorld. */
export const TEXTURES = [
  { id: 'smooth', name: 'Smooth' },
  { id: 'hexagons', name: 'Hexagons' },
  { id: 'hexagon', name: 'Hexagon' },
  { id: 'dots', name: 'Dots' },
  { id: 'carbon-fiber', name: 'Carbon fiber' },
  { id: 'brick', name: 'Brick' },
  { id: 'isogrid', name: 'Isogrid' },
  { id: 'voronoi', name: 'Voronoi' },
  { id: 'weave-1', name: 'Weave 1' },
  { id: 'weave-2', name: 'Weave 2' },
] as const

export type TextureId = (typeof TEXTURES)[number]['id']
export type TextureRotation = 0 | 90 | 180 | 270
export type GenerationMode = 'balanced' | 'mondrian' | 'kit'
export interface ColorRule {
  min: number
  max: number
}

export const DEFAULT_TEXTURE_RULES = Object.fromEntries(
  TEXTURES.map(({ id }) => [id, { min: 0, max: 100 }]),
) as Record<TextureId, ColorRule>

export interface GeneratorSettings {
  mode?: GenerationMode
  kit?: ColorKit
  texturesEnabled?: boolean
  avoidAdjacentColors?: boolean
  avoidAdjacentTextures?: boolean
  textureRules?: Record<TextureId, ColorRule>
  width: number
  height: number
  maxComponentWidth?: number
  maxComponentHeight?: number
  colorRules: Record<ColorId, ColorRule>
  seed: string
}
export interface WallComponent {
  id: string
  x: number
  y: number
  width: number
  height: number
  color: ColorId
  texture?: TextureId
  textureRotation?: TextureRotation
  textureMirrored?: boolean
}
export interface Design {
  mode?: GenerationMode
  texturesEnabled?: boolean
  avoidAdjacentColors?: boolean
  avoidAdjacentTextures?: boolean
  textureRules?: Record<TextureId, ColorRule>
  width: number
  height: number
  maxComponentWidth?: number
  maxComponentHeight?: number
  components: WallComponent[]
  seed: string
}
export type GenerationResult =
  | { design: Design; error?: never; warnings: string[] }
  | { design?: never; error: string; warnings: string[] }

export const DEFAULT_SETTINGS: GeneratorSettings = {
  mode: 'balanced',
  texturesEnabled: false,
  avoidAdjacentColors: true,
  avoidAdjacentTextures: false,
  textureRules: structuredClone(DEFAULT_TEXTURE_RULES),
  width: 12,
  height: 10,
  maxComponentWidth: 4,
  maxComponentHeight: 4,
  colorRules: {
    white: { min: 40, max: 40 },
    black: { min: 30, max: 30 },
    red: { min: 10, max: 10 },
    blue: { min: 10, max: 10 },
    yellow: { min: 10, max: 10 },
  },
  seed: 'WORBY-001',
}
