import { getComponentLimits } from './componentLimits'
import type { Design, GeneratorSettings } from './types'

export type CanvasTransform =
  | 'flip-horizontal'
  | 'flip-vertical'
  | 'rotate-clockwise'
  | 'rotate-counterclockwise'

/** Keep pending rules and the applied baseline in the canvas's orientation. */
export function transformSettings(
  settings: GeneratorSettings,
  action: CanvasTransform,
): GeneratorSettings {
  if (action === 'flip-horizontal' || action === 'flip-vertical')
    return { ...settings }

  const { maxWidth, maxHeight } = getComponentLimits(settings)
  return {
    ...settings,
    width: settings.height,
    height: settings.width,
    maxComponentWidth: maxHeight,
    maxComponentHeight: maxWidth,
  }
}

/** Transform component geometry so editing, saved designs, and exports agree. */
export function transformDesign(
  design: Design,
  action: CanvasTransform,
): Design {
  const rotates =
    action === 'rotate-clockwise' || action === 'rotate-counterclockwise'
  const { maxWidth, maxHeight } = getComponentLimits(design)
  const components = design.components.map((component) => {
    switch (action) {
      case 'flip-horizontal':
        return {
          ...component,
          x: design.width - component.x - component.width,
        }
      case 'flip-vertical':
        return {
          ...component,
          y: design.height - component.y - component.height,
        }
      case 'rotate-clockwise':
        return {
          ...component,
          x: design.height - component.y - component.height,
          y: component.x,
          width: component.height,
          height: component.width,
        }
      case 'rotate-counterclockwise':
        return {
          ...component,
          x: component.y,
          y: design.width - component.x - component.width,
          width: component.height,
          height: component.width,
        }
    }
  })

  return {
    ...design,
    ...(rotates && {
      width: design.height,
      height: design.width,
      maxComponentWidth: maxHeight,
      maxComponentHeight: maxWidth,
    }),
    components,
  }
}
