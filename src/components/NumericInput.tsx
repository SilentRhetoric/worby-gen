import {
  useEffect,
  useRef,
  useState,
  type ComponentPropsWithoutRef,
} from 'react'
import {
  commitNumericDraft,
  formatNumericDraft,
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
  emptyValue?: number
  min?: number
  max?: number
  step?: number
}

/** Keep editing text separate from the committed number to preserve the caret. */
export function NumericInput({
  value,
  onValueChange,
  integer = false,
  emptyValue,
  min,
  max,
  step = 1,
  onBlur,
  onFocus,
  onKeyDown,
  ...props
}: NumericInputProps) {
  const [draft, setDraft] = useState(() => formatNumericDraft(value))
  const publishedValue = useRef(value)
  const focusValue = useRef(value)

  useEffect(() => {
    // An echo of our own change must not normalize text or move the caret.
    // External changes, including reset and +/- buttons, replace the draft.
    if (!Object.is(value, publishedValue.current)) {
      publishedValue.current = value
      focusValue.current = value
      setDraft(formatNumericDraft(value))
    }
  }, [value])

  function publish(next: number) {
    if (Object.is(next, publishedValue.current)) return
    publishedValue.current = next
    onValueChange(next)
  }

  function commit() {
    const next = commitNumericDraft(draft, publishedValue.current, integer)
    setDraft(formatNumericDraft(next))
    publish(next)
    focusValue.current = next
  }

  const parsed = parseNumericDraft(draft, integer)
  const invalid =
    draft.trim() !== '' &&
    (parsed === null ||
      (min !== undefined && parsed < min) ||
      (max !== undefined && parsed > max))
  const announcedValue = Math.min(
    max ?? Infinity,
    Math.max(min ?? -Infinity, parsed ?? value),
  )

  return (
    <input
      autoComplete="off"
      {...props}
      type="text"
      inputMode={integer ? 'numeric' : 'decimal'}
      role="spinbutton"
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={announcedValue}
      aria-valuetext={
        parsed === null || invalid
          ? draft.trim() || 'No value entered'
          : undefined
      }
      aria-invalid={props['aria-invalid'] || invalid || undefined}
      value={draft}
      onChange={(event) => {
        const nextDraft = event.target.value
        setDraft(nextDraft)
        const next =
          nextDraft.trim() === '' && emptyValue !== undefined
            ? emptyValue
            : parseNumericDraft(nextDraft, integer)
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
        if (event.defaultPrevented || event.nativeEvent.isComposing) return
        if (
          (event.key === 'ArrowUp' || event.key === 'ArrowDown') &&
          !event.altKey &&
          !event.ctrlKey &&
          !event.metaKey &&
          !event.shiftKey
        ) {
          event.preventDefault()
          const base = parsed ?? publishedValue.current
          const next = stepNumericValue(
            base,
            event.key === 'ArrowUp' ? 1 : -1,
            integer ? Math.max(1, Math.round(step)) : step,
            min,
            max,
          )
          setDraft(formatNumericDraft(next))
          publish(next)
        } else if (event.key === 'Enter') {
          event.preventDefault()
          commit()
        } else if (event.key === 'Escape') {
          event.preventDefault()
          event.stopPropagation()
          setDraft(formatNumericDraft(focusValue.current))
          publish(focusValue.current)
        }
      }}
    />
  )
}
