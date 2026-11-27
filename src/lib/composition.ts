import { COLORS, type ColorId, type WallComponent } from './types'

const colorIndexes = Object.fromEntries(
  COLORS.map(({ id }, index) => [id, index]),
) as Record<ColorId, number>
// White can act as a continuous background; saturated colors and black carry
// more visual weight, so their concentration matters more to the composition.
const visualWeights = [0.3, 1.25, 1, 1, 1]

/** Soft aesthetic preferences. Geometry and exact color budgets stay separate. */
export function compositionScore(
  width: number,
  height: number,
  components: readonly WallComponent[],
): number {
  const area = width * height
  const owners = new Uint16Array(area)
  const colors = new Uint8Array(area)
  const colorAreas = new Float64Array(5)
  const largestComponents = new Float64Array(5)
  const quadrantAreas = new Float64Array(4)
  const quadrantColors = new Float64Array(20)
  let smallArea = 0

  for (let index = 0; index < components.length; index++) {
    const component = components[index]
    const color = colorIndexes[component.color]
    const componentArea = component.width * component.height
    colorAreas[color] += componentArea
    largestComponents[color] = Math.max(largestComponents[color], componentArea)
    if (componentArea <= 2) smallArea += componentArea
    for (let y = component.y; y < component.y + component.height; y++) {
      for (let x = component.x; x < component.x + component.width; x++) {
        const cell = y * width + x
        owners[cell] = index + 1
        colors[cell] = color
        const quadrant =
          (y + 0.5 >= height / 2 ? 2 : 0) + (x + 0.5 >= width / 2 ? 1 : 0)
        quadrantAreas[quadrant]++
        quadrantColors[quadrant * 5 + color]++
      }
    }
  }

  let sharedEdges = 0
  let repeatedEdges = 0
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const cell = y * width + x
      if (x + 1 < width && owners[cell] !== owners[cell + 1]) {
        sharedEdges++
        if (colors[cell] === colors[cell + 1]) repeatedEdges++
      }
      if (y + 1 < height && owners[cell] !== owners[cell + width]) {
        sharedEdges++
        if (colors[cell] === colors[cell + width]) repeatedEdges++
      }
    }
  }

  let spatialError = 0
  for (let quadrant = 0; quadrant < 4; quadrant++) {
    const regionArea = quadrantAreas[quadrant]
    if (!regionArea) continue
    for (let color = 0; color < 5; color++) {
      if (!colorAreas[color]) continue
      const globalShare = colorAreas[color] / area
      const localShare = quadrantColors[quadrant * 5 + color] / regionArea
      spatialError +=
        (visualWeights[color] *
          (regionArea / area) *
          (localShare - globalShare) ** 2) /
        Math.max(0.08, globalShare)
    }
  }

  // Count connected color areas, including contacts between differently sized
  // modules. A single large component is a useful focal shape; a pile of several
  // same-color components is the concentration this term discourages.
  const visited = new Uint8Array(area)
  const stack = new Uint16Array(area)
  const largestRegions = new Float64Array(5)
  for (let start = 0; start < area; start++) {
    if (visited[start]) continue
    const color = colors[start]
    let count = 0
    let size = 1
    stack[0] = start
    visited[start] = 1
    while (size) {
      const cell = stack[--size]
      count++
      const x = cell % width
      const visit = (next: number) => {
        if (!visited[next] && colors[next] === color) {
          visited[next] = 1
          stack[size++] = next
        }
      }
      if (x > 0) visit(cell - 1)
      if (x + 1 < width) visit(cell + 1)
      if (cell >= width) visit(cell - width)
      if (cell + width < area) visit(cell + width)
    }
    largestRegions[color] = Math.max(largestRegions[color], count)
  }
  let concentration = 0
  let weightTotal = 0
  for (let color = 0; color < 5; color++) {
    if (!colorAreas[color]) continue
    concentration +=
      (visualWeights[color] *
        Math.max(0, largestRegions[color] - largestComponents[color])) /
      colorAreas[color]
    weightTotal += visualWeights[color]
  }

  const repetition = sharedEdges ? repeatedEdges / sharedEdges : 0
  const fragmentation = components.length / area + smallArea / area
  return (
    1.4 * repetition +
    0.65 * spatialError +
    (0.3 * concentration) / Math.max(1, weightTotal) +
    0.35 * fragmentation
  )
}

/** Swap only equally sized areas, so improving placement cannot change quotas. */
export function improveComposition(
  width: number,
  height: number,
  components: WallComponent[],
  random: () => number,
): number {
  const areaGroups = new Map<number, number[]>()
  for (let index = 0; index < components.length; index++) {
    const component = components[index]
    const area = component.width * component.height
    const group = areaGroups.get(area) ?? []
    group.push(index)
    areaGroups.set(area, group)
  }
  let score = compositionScore(width, height, components)
  const iterations = Math.min(100, components.length * 4)
  for (let iteration = 0; iteration < iterations; iteration++) {
    const first = Math.floor(random() * components.length)
    const group = areaGroups.get(
      components[first].width * components[first].height,
    )!
    if (group.length < 2) continue
    const second = group[Math.floor(random() * group.length)]
    const color = components[first].color
    if (color === components[second].color) continue
    components[first].color = components[second].color
    components[second].color = color
    const candidateScore = compositionScore(width, height, components)
    if (candidateScore + 1e-9 < score) score = candidateScore
    else {
      components[second].color = components[first].color
      components[first].color = color
    }
  }
  return score
}
