/** Shared input styling for every onboarding field. */
export const fieldClass =
  'mt-1 min-h-11 w-full rounded-xl border border-ink/15 bg-paper/70 px-3 text-sm text-ink dark:border-white/15 dark:bg-night/55 dark:text-white'

/** A field label with optional helper text. */
export const label = (text: string, helper?: string) => (
  <span className="block text-sm font-bold">
    {text}
    {helper && <small className="mt-1 block font-medium text-ink/65 dark:text-white/55">{helper}</small>}
  </span>
)

/** A native select for a list of [value, label] options. */
export const select = (value: string, onChange: (value: string) => void, values: [string, string][]) => (
  <select className={fieldClass} value={value} onChange={event => onChange(event.target.value)}>
    {values.map(([v, name]) => (
      <option key={v} value={v}>
        {name}
      </option>
    ))}
  </select>
)
