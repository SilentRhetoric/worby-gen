const decimalFormatter = new Intl.NumberFormat('en-US', {
  useGrouping: false,
  maximumSignificantDigits: 17,
})

/** Format finite stored values using the plain decimal syntax the input accepts. */
export function formatNumericDraft(value: number): string {
  const text = String(value)
  return text.includes('e') && Number.isFinite(value)
    ? decimalFormatter.format(value)
    : text
}

/** Parse a complete decimal draft without treating a cleared field as zero. */
export function parseNumericDraft(
  draft: string,
  integer = false,
): number | null {
  const text = draft.trim()
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(text)) return null
  const value = Number(text)
  if (!Number.isFinite(value) || (integer && !Number.isInteger(value))) {
    return null
  }
  return value
}

/** Incomplete edits keep the last complete value when focus leaves the field. */
export function commitNumericDraft(
  draft: string,
  lastValue: number,
  integer = false,
): number {
  return parseNumericDraft(draft, integer) ?? lastValue
}

/** Keyboard steppers stay within their limits without decimal addition artifacts. */
export function stepNumericValue(
  value: number,
  direction: -1 | 1,
  step = 1,
  min = -Infinity,
  max = Infinity,
): number {
  const next = Number((value + direction * step).toPrecision(15))
  return Math.min(max, Math.max(min, next))
}
