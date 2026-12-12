import { sharedEdgeLength } from './adjacency'
import type { WallComponent } from './types'

type Tile = Pick<WallComponent, 'x' | 'y' | 'width' | 'height'>

// At most 400 tiles and 400 units. For each suffix of the ordered tiles,
// find the greatest area a subset can cover without exceeding each limit.
function reachableAreas(areas: number[]) {
  const total = areas.reduce((sum, area) => sum + area, 0)
  const best = Array.from(
    { length: areas.length + 1 },
    () => new Uint16Array(total + 1),
  )
  for (let i = areas.length - 1; i >= 0; i--) {
    const area = areas[i]
    best[i].set(best[i + 1])
    for (let limit = area; limit <= total; limit++)
      best[i][limit] = Math.max(
        best[i][limit],
        area + best[i + 1][limit - area],
      )
  }
  return best
}

/** Assign one color or finish per whole tile, preserving the input order. */
export function assignKitAreas<Id extends string>(
  tiles: readonly Tile[],
  ids: readonly Id[],
  bounds: Record<Id, [number, number]>,
  random: () => number,
  avoidNeighbors: boolean,
): { values: Id[]; met: boolean } {
  const order = tiles
    .map((tile, index) => ({ tile, index, area: tile.width * tile.height }))
    .sort((a, b) => b.area - a.area)
  const best = reachableAreas(order.map(({ area }) => area))
  const rules = ids
    .filter((id) => bounds[id][1] > 0)
    .map((id) => ({ id, min: bounds[id][0], max: bounds[id][1], used: 0 }))
  const values = new Array<Id>(tiles.length)

  function canFinish(i: number) {
    const remaining = best[i].at(-1)!
    let minimum = 0
    let maximum = 0
    for (const { min, max, used } of rules) {
      const needed = Math.max(0, min - used)
      const possible = best[i][Math.min(remaining, max - used)]
      if (possible < needed) return false
      // The smallest reachable share is the complement of the largest
      // subset that can be left for all the other colors or finishes.
      minimum += remaining - best[i][remaining - needed]
      maximum += possible
    }
    return minimum <= remaining && maximum >= remaining
  }

  function choices(i: number, approximate: boolean) {
    const { tile, area } = order[i]
    const contacts = new Map<Id, number>()
    if (avoidNeighbors) {
      for (let j = 0; j < i; j++) {
        const length = sharedEdgeLength(tile, order[j].tile)
        if (!length) continue
        const id = values[order[j].index]
        contacts.set(id, (contacts.get(id) ?? 0) + length)
      }
    }
    return rules
      .filter(({ max, used }) => approximate || used + area <= max)
      .map((rule) => {
        const { min, max, used } = rule
        const penalty = (units: number) =>
          Math.max(0, min - units, units - max) ** 2
        return {
          rule,
          cost: approximate ? penalty(used + area) - penalty(used) : 0,
          shared: contacts.get(rule.id) ?? 0,
          // Prefer finishing a minimum exactly, then larger outstanding shares.
          priority:
            min - used === area
              ? random() - 1
              : random() / Math.max(1, min - used),
        }
      })
      .sort(
        (a, b) =>
          a.cost - b.cost || a.shared - b.shared || a.priority - b.priority,
      )
  }

  // Only the remaining ranges determine feasibility, so equivalent colors or
  // finishes can share failed states regardless of their names or positions.
  const failed = new Set<string>()
  let budget = 0
  function assign(i: number): boolean {
    if (--budget < 0 || !canFinish(i)) return false
    if (i === order.length) return true
    const key = rules
      .map(({ min, max, used }) => `${Math.max(0, min - used)}:${max - used}`)
      .sort()
      .join(',')
    if (failed.has(key)) return false
    const { index, area } = order[i]
    for (const { rule } of choices(i, false)) {
      rule.used += area
      values[index] = rule.id
      if (assign(i + 1)) return true
      rule.used -= area
      if (budget < 0) return false
    }
    failed.add(key)
    return false
  }

  // Try different seeded choices for the large tiles instead of spending
  // the entire search budget rearranging the last few small ones.
  for (let attempt = 0; attempt < 20; attempt++) {
    budget = 1_000
    if (assign(0)) return { values, met: true }
    if (budget >= 0) break // Exhaustive failure.
  }

  // Keep the kit and zero-maximum exclusions intact even if the ranges
  // are unreachable. Prefer the smallest increase in squared area error.
  for (let i = 0; i < order.length; i++) {
    const { rule } = choices(i, true)[0]
    rule.used += order[i].area
    values[order[i].index] = rule.id
  }
  const met = rules.every(({ min, max, used }) => used >= min && used <= max)
  return { values, met }
}
