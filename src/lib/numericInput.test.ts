import { describe, expect, it } from 'vitest'
import {
  commitNumericDraft,
  formatNumericDraft,
  parseNumericDraft,
  stepNumericValue,
} from './numericInput'

describe('numeric editing', () => {
  it('keeps cleared and incomplete fields distinct from a real zero', () => {
    for (const draft of ['', ' ', '.', '+', '-', '-.']) {
      expect(parseNumericDraft(draft)).toBeNull()
      expect(commitNumericDraft(draft, 12)).toBe(12)
    }
    expect(parseNumericDraft('0')).toBe(0)
    expect(commitNumericDraft('0', 12)).toBe(0)
  })

  it('accepts decimal typing and pasted numbers without requiring normalization', () => {
    expect(parseNumericDraft('10.')).toBe(10)
    expect(parseNumericDraft('10.5')).toBe(10.5)
    expect(parseNumericDraft('.5')).toBe(0.5)
    expect(parseNumericDraft('00.50')).toBe(0.5)
    expect(parseNumericDraft(' 25.5 ')).toBe(25.5)
  })

  it('normalizes exponent-sized values to valid decimal drafts', () => {
    expect(formatNumericDraft(1e-9)).toBe('0.000000001')
    for (const value of [
      Number.MIN_VALUE,
      -1.2345678901234567e-8,
      1e21,
      Number.MAX_VALUE,
    ]) {
      expect(parseNumericDraft(formatNumericDraft(value))).toBe(value)
    }
  })

  it('restores the last whole number when a dimension draft is fractional', () => {
    expect(parseNumericDraft('12.5', true)).toBeNull()
    expect(commitNumericDraft('12.5', 12, true)).toBe(12)
    expect(parseNumericDraft('12.', true)).toBe(12)
    expect(parseNumericDraft('12.0', true)).toBe(12)
  })

  it('lets semantic validation see complete out-of-range values', () => {
    expect(parseNumericDraft('0', true)).toBe(0)
    expect(parseNumericDraft('21', true)).toBe(21)
    expect(parseNumericDraft('-5')).toBe(-5)
    expect(parseNumericDraft('101.5')).toBe(101.5)
  })

  it('rejects exponent, hexadecimal, non-finite, and non-number pasted text', () => {
    for (const draft of ['1e2', '1e', '0x10', 'Infinity', 'NaN', '12 px']) {
      expect(parseNumericDraft(draft)).toBeNull()
      expect(commitNumericDraft(draft, 5)).toBe(5)
    }
    expect(parseNumericDraft('9'.repeat(400))).toBeNull()
  })

  it('supports replacing a cleared dimension without injecting a leading zero', () => {
    let lastValue = 12
    for (const draft of ['', '2', '20']) {
      lastValue = parseNumericDraft(draft, true) ?? lastValue
    }
    expect(lastValue).toBe(20)
    expect(commitNumericDraft('20', lastValue, true)).toBe(20)
  })

  it('steps decimals cleanly and stops at both limits', () => {
    expect(stepNumericValue(0.2, 1, 0.1, 0, 100)).toBe(0.3)
    expect(stepNumericValue(1, -1, 1, 1, 20)).toBe(1)
    expect(stepNumericValue(20, 1, 1, 1, 20)).toBe(20)
    expect(stepNumericValue(0, 1, 1, 1, 20)).toBe(1)
    expect(stepNumericValue(25, -1, 1, 1, 20)).toBe(20)
  })
})
