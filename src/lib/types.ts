export const COLORS = [
  { id: 'white', name: 'White', hex: '#ffffff' },
  { id: 'black', name: 'Black', hex: '#272725' },
  { id: 'red', name: 'Red', hex: '#e63e32' },
  { id: 'blue', name: 'Blue', hex: '#2453b7' },
  { id: 'yellow', name: 'Yellow', hex: '#f7cc37' },
] as const

export type ColorId = (typeof COLORS)[number]['id']
export type GenerationMode = 'balanced' | 'mondrian'
export interface ColorRule {
  min: number
  max: number
}
export interface GeneratorSettings {
  mode?: GenerationMode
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
}
export interface Design {
  mode?: GenerationMode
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
