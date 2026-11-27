import {
  useEffect,
  useRef,
  useState,
  type ComponentPropsWithoutRef,
} from 'react'
import {
  commitNumericDraft,
  parseNumericDraft,
  stepNumericValue,
} from '../lib/numericInput'

export interface NumericInputProps extends Omit<
  ComponentPropsWithoutRef<'input'>,
  'type' | 'value' | 'defaultValue' | 'onChange' | 'min' | 'max' | 'step'
> {
  value: number
  onValueChange: (value: number) => void
  integer?: boolean
  min?: number
  max?: number
  step?: number
}

/** Keep editing text separate from the committed number to preserve the caret. */
export function NumericInput({
  value,
  onValueChange,
  integer = false,
  min,
  max,
  step = 1,
  onBlur,
  onFocus,
  onKeyDown,
  ...props
}: NumericInputProps) {
  const [draft, setDraft] = useState(String(value))
  const publishedValue = useRef(value)
  const focusValue = useRef(value)

  useEffect(() => {
    // An echo of our own change must not normalize text or move the caret.
    // External changes, including reset and +/- buttons, replace the draft.
    if (!Object.is(value, publishedValue.current)) {
      publishedValue.current = value
      focusValue.current = value
      setDraft(String(value))
    }
  }, [value])

  function publish(next: number) {
    if (Object.is(next, publishedValue.current)) return
    publishedValue.current = next
    onValueChange(next)
  }

  function commit() {
    const next = commitNumericDraft(draft, publishedValue.current, integer)
    setDraft(String(next))
    publish(next)
    focusValue.current = next
  }

  const parsed = parseNumericDraft(draft, integer)
  const invalid =
    draft.trim() !== '' &&
    (parsed === null ||
      (min !== undefined && parsed < min) ||
      (max !== undefined && parsed > max))

  return (
    <input
      autoComplete="off"
      {...props}
      type="text"
      inputMode={integer ? 'numeric' : 'decimal'}
      role="spinbutton"
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={parsed ?? value}
      aria-valuetext={
        parsed === null ? draft.trim() || 'No value entered' : undefined
      }
      aria-invalid={props['aria-invalid'] ?? (invalid || undefined)}
      value={draft}
      onChange={(event) => {
        const nextDraft = event.target.value
        setDraft(nextDraft)
        const next = parseNumericDraft(nextDraft, integer)
        if (next !== null) publish(next)
      }}
      onFocus={(event) => {
        focusValue.current = publishedValue.current
        onFocus?.(event)
      }}
      onBlur={(event) => {
        commit()
        onBlur?.(event)
      }}
      onKeyDown={(event) => {
        onKeyDown?.(event)
        if (event.defaultPrevented) return
        if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
          event.preventDefault()
          const base = parsed ?? publishedValue.current
          const next = stepNumericValue(
            base,
            event.key === 'ArrowUp' ? 1 : -1,
            integer ? Math.max(1, Math.round(step)) : step,
            min,
            max,
          )
          setDraft(String(next))
          publish(next)
        } else if (event.key === 'Enter') {
          event.preventDefault()
          commit()
        } else if (event.key === 'Escape') {
          event.preventDefault()
          event.stopPropagation()
          setDraft(String(focusValue.current))
          publish(focusValue.current)
        }
      }}
    />
  )
}
