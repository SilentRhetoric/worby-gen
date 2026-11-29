import type { TextureRotation, WallComponent } from './types'

type OrientedComponent = Pick<
  WallComponent,
  'width' | 'height' | 'textureRotation' | 'textureMirrored'
>

export function isValidTextureRotation(
  value: unknown,
): value is TextureRotation {
  return value === 0 || value === 90 || value === 180 || value === 270
}

/** Portrait source variants begin at ninety degrees; saved angles override that default. */
export function getTextureOrientation(component: OrientedComponent): {
  rotation: TextureRotation
  mirrored: boolean
} {
  const { width, height, textureRotation, textureMirrored } = component
  const defaultRotation = width === 1 && (height === 2 || height === 3) ? 90 : 0
  return {
    rotation: isValidTextureRotation(textureRotation)
      ? textureRotation
      : defaultRotation,
    mirrored: textureMirrored === true,
  }
}
