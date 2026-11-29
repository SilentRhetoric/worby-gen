import { TEXTURES, type WallComponent } from './types'

type Rectangle = Pick<WallComponent, 'x' | 'y' | 'width' | 'height'>

/** Corner-only contacts are not neighboring tile borders. */
export function sharedEdgeLength(a: Rectangle, b: Rectangle): number {
  if (a.x + a.width === b.x || b.x + b.width === a.x)
    return Math.max(
      0,
      Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y),
    )
  if (a.y + a.height === b.y || b.y + b.height === a.y)
    return Math.max(
      0,
      Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x),
    )
  return 0
}

export function matchingColorEdgeShare(
  components: readonly WallComponent[],
): number {
  let shared = 0
  let matching = 0
  for (let index = 0; index < components.length; index++) {
    for (let other = 0; other < index; other++) {
      const length = sharedEdgeLength(components[index], components[other])
      shared += length
      if (components[index].color === components[other].color)
        matching += length
    }
  }
  return shared ? matching / shared : 0
}

/** Keep texture choices independent of the layout/color random stream. */
export function assignTextures(
  components: readonly WallComponent[],
  random: () => number,
  avoidAdjacentTextures: boolean,
): WallComponent[] {
  const textured: WallComponent[] = []
  for (const component of components) {
    const contacts = new Float64Array(TEXTURES.length)
    if (avoidAdjacentTextures) {
      for (const neighbor of textured) {
        const length = sharedEdgeLength(component, neighbor)
        if (!length) continue
        const textureIndex = TEXTURES.findIndex(
          ({ id }) => id === neighbor.texture,
        )
        contacts[textureIndex] += length
      }
    }
    const minimum = Math.min(...contacts)
    const choices = TEXTURES.filter((_, index) => contacts[index] === minimum)
    textured.push({
      ...component,
      texture: choices[Math.floor(random() * choices.length)].id,
    })
  }
  return textured
}
