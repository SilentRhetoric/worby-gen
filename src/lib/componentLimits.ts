export const MAX_COMPONENT_DIMENSION = 5

export interface ComponentSizeSettings {
  maxComponentWidth?: number
  maxComponentHeight?: number
}

/** Missing limits keep designs and settings from earlier versions at 4×4. */
export function getComponentLimits(settings: ComponentSizeSettings): {
  maxWidth: number
  maxHeight: number
} {
  return {
    maxWidth:
      settings.maxComponentWidth === undefined ? 4 : settings.maxComponentWidth,
    maxHeight:
      settings.maxComponentHeight === undefined
        ? 4
        : settings.maxComponentHeight,
  }
}

export function isValidComponentLimit(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 1 &&
    value <= MAX_COMPONENT_DIMENSION
  )
}
