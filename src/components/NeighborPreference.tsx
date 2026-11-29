export function NeighborPreference({
  kind,
  checked,
  disabled,
  onChange,
}: {
  kind: 'color' | 'texture'
  checked: boolean
  disabled: boolean
  onChange: (checked: boolean) => void
}) {
  const id = `avoid-adjacent-${kind}s`
  return (
    <div className="neighbor-preference">
      <label className="setting-toggle" htmlFor={id}>
        Avoid matching {kind} neighbors
        <input
          id={id}
          className="setting-switch"
          type="checkbox"
          role="switch"
          checked={checked}
          aria-describedby={`${id}-hint`}
          disabled={disabled}
          onChange={(event) => onChange(event.target.checked)}
        />
      </label>
      <p id={`${id}-hint`} className="section-footnote">
        {checked
          ? 'Prefer different neighbors where possible.'
          : kind === 'color'
            ? 'Random placement within your color limits.'
            : 'Random placement within your texture limits.'}
      </p>
    </div>
  )
}
