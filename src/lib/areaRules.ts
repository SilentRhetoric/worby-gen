import type { ColorRule } from './types'

type UnitBounds<Id extends string> = Record<Id, [number, number]>

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function isFiniteAreaRule(value: unknown): value is ColorRule {
  return (
    isRecord(value) &&
    Object.hasOwn(value, 'min') &&
    Object.hasOwn(value, 'max') &&
    typeof value.min === 'number' &&
    typeof value.max === 'number' &&
    Number.isFinite(value.min) &&
    Number.isFinite(value.max)
  )
}

export function isValidAreaRule(value: unknown): value is ColorRule {
  return (
    isFiniteAreaRule(value) &&
    value.min >= 0 &&
    value.max <= 100 &&
    value.min <= value.max
  )
}

export function hasValidAreaRules<Id extends string>(
  value: unknown,
  ids: readonly Id[],
): value is Record<Id, ColorRule> {
  return (
    isRecord(value) &&
    ids.every((id) => Object.hasOwn(value, id) && isValidAreaRule(value[id]))
  )
}

/** Copy known fields while retaining finite values from unfinished drafts. */
export function readFiniteAreaRules<Id extends string>(
  value: unknown,
  ids: readonly Id[],
): Record<Id, ColorRule> | null {
  if (!isRecord(value)) return null
  const entries: [Id, ColorRule][] = []
  for (const id of ids) {
    if (!Object.hasOwn(value, id)) return null
    const rule = value[id]
    if (!isFiniteAreaRule(rule)) return null
    entries.push([id, { min: rule.min, max: rule.max }])
  }
  return Object.fromEntries(entries) as Record<Id, ColorRule>
}

/** Round together in palette order and preserve positive floors and fixed rules. */
export function roundAreaRules<Id extends string>(
  ids: readonly Id[],
  area: number,
  rules?: Record<Id, ColorRule>,
): UnitBounds<Id> {
  // Tolerate numerical noise at whole-unit boundaries.
  const roundUp = (percentage: number) =>
    percentage === 0
      ? 0
      : Math.max(1, Math.ceil((percentage * area) / 100 - 1e-9))
  const bounds = Object.fromEntries(
    ids.map((id) => [
      id,
      rules ? [roundUp(rules[id].min), roundUp(rules[id].max)] : [0, 0],
    ]),
  ) as UnitBounds<Id>
  if (!rules) return bounds
  const activeRules = rules

  function reduceLargest(bound: 0 | 1) {
    let total = ids.reduce((sum, id) => sum + bounds[id][bound], 0)
    while (total > area) {
      let largest: Id | undefined
      for (const id of ids) {
        const positiveFloor =
          activeRules[id][bound === 0 ? 'min' : 'max'] > 0 ? 1 : 0
        const floor =
          bound === 0 ? positiveFloor : Math.max(bounds[id][0], positiveFloor)
        if (
          bounds[id][bound] > floor &&
          (largest === undefined || bounds[id][bound] > bounds[largest][bound])
        )
          largest = id
      }
      if (largest === undefined) break
      bounds[largest][bound]--
      if (bound === 0 && activeRules[largest].min === activeRules[largest].max)
        bounds[largest][1]--
      total--
    }
  }

  reduceLargest(0)
  // Maximums above 100% retain capacity for flexible ranges.
  if (ids.reduce((sum, id) => sum + rules[id].max, 0) <= 100 + 1e-9)
    reduceLargest(1)
  return bounds
}
