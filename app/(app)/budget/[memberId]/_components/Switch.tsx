/** A labelled on/off switch used by the What-If panel. */
export function Switch({
  label,
  checked,
  onChange,
}: {
  label: string
  checked: boolean
  onChange: (value: boolean) => void
}) {
  return (
    <label className="flex min-h-14 cursor-pointer items-center justify-between gap-4 border-b border-ink/5 py-2 last:border-0 dark:border-white/5">
      <span className="text-sm font-bold">{label}</span>
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        onChange={e => onChange(e.target.checked)}
        className="relative h-7 w-12 shrink-0 cursor-pointer appearance-none rounded-full bg-ink/15 transition-colors before:absolute before:left-1 before:top-1 before:size-5 before:rounded-full before:bg-white before:shadow before:transition-transform checked:bg-clean-deep checked:before:translate-x-5 dark:bg-white/20"
      />
    </label>
  )
}
