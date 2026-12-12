import { sharedEdgeLength } from './adjacency'
import { getKitSize, type ColorKit } from './kit'
import { COLORS, type ColorId, type WallComponent } from './types'

type Tile = Pick<WallComponent, 'x' | 'y' | 'width' | 'height'>

/** Color a packed kit, drawing only from the matching size in either orientation. */
export function assignKitColors(
  tiles: readonly Tile[],
  kit: ColorKit,
  random: () => number,
  avoidNeighbors: boolean,
): ColorId[] {
  const remaining = COLORS.map(({ id }) => ({ id, counts: { ...kit[id] } }))
  const colors = new Array<ColorId>(tiles.length)
  const order = tiles.map((tile, index) => {
    const size = getKitSize(tile.width, tile.height)!.id
    const options = remaining.filter(({ counts }) => counts[size] > 0)
    return { tile, index, size, options }
  })
  // Color forced sizes first so flexible pieces can avoid matching them.
  if (avoidNeighbors) order.sort((a, b) => a.options.length - b.options.length)

  for (let i = 0; i < order.length; i++) {
    const { tile, index, size, options } = order[i]
    const contacts = new Map<ColorId, number>()
    if (avoidNeighbors) {
      for (let j = 0; j < i; j++) {
        const length = sharedEdgeLength(tile, order[j].tile)
        if (!length) continue
        const color = colors[order[j].index]
        contacts.set(color, (contacts.get(color) ?? 0) + length)
      }
    }
    const available = options.filter(({ counts }) => counts[size] > 0)
    const minimum = Math.min(
      ...available.map(({ id }) => contacts.get(id) ?? 0),
    )
    const choices = available.filter(
      ({ id }) => (contacts.get(id) ?? 0) === minimum,
    )
    // Draw uniformly from individual pieces, including when borders tie.
    let pick =
      random() * choices.reduce((sum, { counts }) => sum + counts[size], 0)
    const chosen = choices.find(({ counts }) => (pick -= counts[size]) < 0)!
    chosen.counts[size]--
    colors[index] = chosen.id
  }
  return colors
}
