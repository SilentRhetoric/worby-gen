import { COLORS, type ColorId, type WallComponent } from './types'
import { matchingColorEdgeShare } from './adjacency'
import {
  getComponentLimits,
  isValidComponentLimit,
  type ComponentSizeSettings,
} from './componentLimits'

interface Rectangle {
  x: number
  y: number
  width: number
  height: number
}
interface Field extends Rectangle {
  color: ColorId
}
interface Plan {
  fields: Field[]
  bandArea: number
  bandCount: number
}
const PRIMARY_COLORS = ['red', 'blue', 'yellow'] as const

function area(rectangle: Rectangle) {
  return rectangle.width * rectangle.height
}

function addRectangle(rectangles: Rectangle[], rectangle: Rectangle) {
  if (rectangle.width > 0 && rectangle.height > 0) rectangles.push(rectangle)
}

/** Remove a corner field with two guillotine cuts, keeping a rectangular remainder. */
function takeCorner(
  rectangles: Rectangle[],
  index: number,
  width: number,
  height: number,
  random: () => number,
): Rectangle {
  const rectangle = rectangles.splice(index, 1)[0]
  const right = random() < 0.5
  const bottom = random() < 0.5
  const field = {
    x: rectangle.x + (right ? rectangle.width - width : 0),
    y: rectangle.y + (bottom ? rectangle.height - height : 0),
    width,
    height,
  }
  if (random() < 0.5) {
    addRectangle(rectangles, {
      x: rectangle.x,
      y: bottom ? rectangle.y : rectangle.y + height,
      width: rectangle.width,
      height: rectangle.height - height,
    })
    addRectangle(rectangles, {
      x: right ? rectangle.x : rectangle.x + width,
      y: field.y,
      width: rectangle.width - width,
      height,
    })
  } else {
    addRectangle(rectangles, {
      x: right ? rectangle.x : rectangle.x + width,
      y: rectangle.y,
      width: rectangle.width - width,
      height: rectangle.height,
    })
    addRectangle(rectangles, {
      x: field.x,
      y: bottom ? rectangle.y : rectangle.y + height,
      width,
      height: rectangle.height - height,
    })
  }
  return field
}

function planFields(
  width: number,
  height: number,
  targets: Record<ColorId, number>,
  random: () => number,
): Plan {
  const rectangles: Rectangle[] = [{ x: 0, y: 0, width, height }]
  const fields: Field[] = []
  const remaining = { ...targets }
  const blackShare = targets.black / (width * height)
  const bandLimit = Math.min(
    7,
    2 + Math.floor(random() * 3) + Math.round(blackShare * 4),
  )
  let bandArea = 0
  let bandCount = 0
  let previousVertical: boolean | undefined

  // Each black band spans its parent partition and divides it into two fields.
  // These are actual black cells paid for from the quota, not drawn overlays.
  while (remaining.black > 0 && bandCount < bandLimit) {
    let chosen:
      | { index: number; vertical: boolean; thickness: number; cut: number }
      | undefined
    let totalWeight = 0
    for (let index = 0; index < rectangles.length; index++) {
      const rectangle = rectangles[index]
      for (const vertical of [true, false]) {
        const span = vertical ? rectangle.height : rectangle.width
        const length = vertical ? rectangle.width : rectangle.height
        const available = Math.min(
          length - 2,
          Math.floor(remaining.black / span),
        )
        if (available < 1) continue
        const thickness = Math.min(
          available,
          Math.max(1, Math.round(length * blackShare * 0.3 + random() * 0.8)),
        )
        const cutSpace = length - thickness
        const preferred =
          random() < 0.5 ? 0.28 + random() * 0.12 : 0.6 + random() * 0.12
        const cut = Math.max(
          1,
          Math.min(cutSpace - 1, Math.round(cutSpace * preferred)),
        )
        const turn =
          previousVertical === undefined || previousVertical !== vertical
            ? 1.35
            : 1
        const weight = area(rectangle) ** 1.2 * Math.sqrt(span) * turn
        totalWeight += weight
        if (!chosen || random() * totalWeight < weight)
          chosen = { index, vertical, thickness, cut }
      }
    }
    if (!chosen) break
    const rectangle = rectangles.splice(chosen.index, 1)[0]
    const { vertical, thickness, cut } = chosen
    const band: Field = vertical
      ? {
          x: rectangle.x + cut,
          y: rectangle.y,
          width: thickness,
          height: rectangle.height,
          color: 'black',
        }
      : {
          x: rectangle.x,
          y: rectangle.y + cut,
          width: rectangle.width,
          height: thickness,
          color: 'black',
        }
    fields.push(band)
    if (vertical) {
      addRectangle(rectangles, { ...rectangle, width: cut })
      addRectangle(rectangles, {
        x: band.x + thickness,
        y: rectangle.y,
        width: rectangle.width - cut - thickness,
        height: rectangle.height,
      })
    } else {
      addRectangle(rectangles, { ...rectangle, height: cut })
      addRectangle(rectangles, {
        x: rectangle.x,
        y: band.y + thickness,
        width: rectangle.width,
        height: rectangle.height - cut - thickness,
      })
    }
    remaining.black -= area(band)
    bandArea += area(band)
    bandCount++
    previousVertical = vertical
  }

  const primaryOrder = PRIMARY_COLORS.map((color) => ({
    color,
    priority: targets[color] * (0.8 + random() * 0.4),
  }))
    .sort((a, b) => b.priority - a.priority)
    .map(({ color }) => color)

  // Keep each accent in a few decisive fields; white fills the remaining calm
  // rectangles after the accents and any residual black quota have been placed.
  for (const color of [...primaryOrder, 'black', 'white'] as ColorId[]) {
    while (remaining[color] > 0) {
      const freeArea = rectangles.reduce(
        (sum, rectangle) => sum + area(rectangle),
        0,
      )
      if (remaining[color] === freeArea) {
        for (const rectangle of rectangles) fields.push({ ...rectangle, color })
        rectangles.length = 0
        remaining[color] = 0
        break
      }
      let best: { index: number; width: number; height: number } | undefined
      let bestScore = -Infinity
      for (let index = 0; index < rectangles.length; index++) {
        const rectangle = rectangles[index]
        for (let w = 1; w <= rectangle.width && w <= remaining[color]; w++) {
          const maxHeight = Math.min(
            rectangle.height,
            Math.floor(remaining[color] / w),
          )
          for (let h = 1; h <= maxHeight; h++) {
            const candidateArea = w * h
            const compactness = Math.sqrt(Math.min(w, h) / Math.max(w, h))
            const shape =
              color === 'black'
                ? 0.7 + 0.3 * compactness
                : 0.3 + 0.7 * compactness
            const exact = candidateArea === remaining[color] ? 1.15 : 1
            const whole =
              w === rectangle.width && h === rectangle.height ? 1.15 : 1
            const score =
              candidateArea ** 1.15 *
              shape *
              exact *
              whole *
              (0.92 + random() * 0.16)
            if (score > bestScore) {
              bestScore = score
              best = { index, width: w, height: h }
            }
          }
        }
      }
      // A positive budget always has a free 1×1 candidate.
      if (!best)
        throw new Error('Unable to place the remaining Mondrian color quota.')
      const field = takeCorner(
        rectangles,
        best.index,
        best.width,
        best.height,
        random,
      )
      fields.push({ ...field, color })
      remaining[color] -= area(field)
    }
  }
  return { fields, bandArea, bandCount }
}

function planScore(
  plan: Plan,
  targets: Record<ColorId, number>,
  canvasArea: number,
) {
  const largest = { white: 0, black: 0, red: 0, blue: 0, yellow: 0 }
  let primaryShapeError = 0
  let primaryArea = 0
  for (const field of plan.fields) {
    const fieldArea = area(field)
    largest[field.color] = Math.max(largest[field.color], fieldArea)
    if (PRIMARY_COLORS.some((color) => color === field.color)) {
      primaryArea += fieldArea
      primaryShapeError +=
        fieldArea *
        (1 -
          Math.min(field.width, field.height) /
            Math.max(field.width, field.height))
    }
  }
  let accentFragmentation = 0
  for (const color of PRIMARY_COLORS)
    if (targets[color])
      accentFragmentation += 1 - largest[color] / targets[color]
  const whiteCalm = targets.white ? largest.white / targets.white : 0
  const unstructuredBlack = targets.black
    ? 1 - plan.bandArea / targets.black
    : 0
  return (
    1.2 * accentFragmentation +
    (0.5 * primaryShapeError) / Math.max(1, primaryArea) +
    0.8 * unstructuredBlack -
    0.8 * whiteCalm +
    (0.3 * plan.fields.length) / Math.sqrt(canvasArea) +
    0.04 * Math.max(0, plan.bandCount - 5)
  )
}

/** Balanced spans avoid an unnecessary one-unit sliver beside a maximum-size tile. */
function printableSpans(length: number, maximum: number): number[] {
  const count = Math.ceil(length / maximum)
  const base = Math.floor(length / count)
  return Array.from(
    { length: count },
    (_, index) => base + (index < length % count ? 1 : 0),
  )
}

function componentsFromFields(
  fields: Field[],
  maxWidth: number,
  maxHeight: number,
): WallComponent[] {
  const components: WallComponent[] = []
  for (const field of fields) {
    let y = field.y
    for (const height of printableSpans(field.height, maxHeight)) {
      let x = field.x
      for (const width of printableSpans(field.width, maxWidth)) {
        components.push({
          id: `component-${components.length + 1}`,
          x,
          y,
          width,
          height,
          color: field.color,
        })
        x += width
      }
      y += height
    }
  }
  return components
}

/**
 * A hierarchical, asymmetric field composition with structural black bands.
 * The caller supplies exact unit budgets and seeded randomness. Every field is
 * paid for from those budgets before it is split into printable components.
 */
export function generateMondrianComponents(
  width: number,
  height: number,
  targets: Record<ColorId, number>,
  random: () => number,
  sizeSettings: ComponentSizeSettings & { avoidAdjacentColors?: boolean } = {},
): WallComponent[] {
  const { maxWidth, maxHeight } = getComponentLimits(sizeSettings)
  if (!isValidComponentLimit(maxWidth) || !isValidComponentLimit(maxHeight)) {
    throw new Error(
      'Maximum component width and height must be whole numbers between 1 and 5.',
    )
  }
  if (
    !Number.isInteger(width) ||
    width < 1 ||
    width > 20 ||
    !Number.isInteger(height) ||
    height < 1 ||
    height > 20 ||
    COLORS.some(
      ({ id }) => !Number.isInteger(targets[id]) || targets[id] < 0,
    ) ||
    COLORS.reduce((sum, { id }) => sum + targets[id], 0) !== width * height
  ) {
    throw new Error(
      'Mondrian generation requires a valid grid and exact whole-unit color budgets.',
    )
  }
  const active = COLORS.filter(({ id }) => targets[id] > 0)
  if (active.length === 1)
    return componentsFromFields(
      [{ x: 0, y: 0, width, height, color: active[0].id }],
      maxWidth,
      maxHeight,
    )
  const attempts = width * height <= 25 ? 5 : 10
  let best: Plan | undefined
  let bestScore = Infinity
  for (let attempt = 0; attempt < attempts; attempt++) {
    const plan = planFields(width, height, targets, random)
    const score =
      planScore(plan, targets, width * height) +
      ((sizeSettings.avoidAdjacentColors ?? true)
        ? 1.4 *
          matchingColorEdgeShare(
            componentsFromFields(plan.fields, maxWidth, maxHeight),
          )
        : 0)
    if (score < bestScore) {
      best = plan
      bestScore = score
    }
  }
  return componentsFromFields(best!.fields, maxWidth, maxHeight)
}
