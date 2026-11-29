import type { TextureRotation, WallComponent } from './types'

type OrientedComponent = Pick<
  WallComponent,
  'width' | 'height' | 'textureRotation' | 'textureMirrored'
>

/** Portrait source variants begin at ninety degrees; saved angles override that default. */
export function getTextureOrientation(component: OrientedComponent): {
  rotation: TextureRotation
  mirrored: boolean
} {
  return {
    rotation:
      component.textureRotation ??
      (component.width === 1 &&
      (component.height === 2 || component.height === 3)
        ? 90
        : 0),
    mirrored: component.textureMirrored ?? false,
  }
}
