'use client'
import Link from 'next/link'
import { notFound, useParams, useSearchParams } from 'next/navigation'
import { useMemo, useState } from 'react'
import { ArrowLeft, Check, Sparkles } from 'lucide-react'
import { BreathRing, ImpactChip, SkyGradient } from '@/components/hh'
import { bandDetails } from '@/lib/aqi'
import { useLanguage } from '@/lib/i18n'
import { airResponse, baseFor, memberById, mockRooms, type DayBlock } from '@/lib/household'
import { modes, presetFor, simulate, startChoices, type Choices } from '@/lib/simulate-mock'
import { useTween } from '@/lib/useTween'

const clock = (hour: number) => `${String(Math.floor(hour) % 24).padStart(2, '0')}:${String(Math.round((hour % 1) * 60)).padStart(2, '0')}`

function Switch({ label, checked, onChange }: { label: string; checked: boolean; onChange: (value: boolean) => void }) {
  return <label className="flex min-h-14 cursor-pointer items-center justify-between gap-4 border-b border-ink/5 py-2 last:border-0 dark:border-white/5"><span className="text-sm font-bold">{label}</span><input type="checkbox" role="switch" checked={checked} onChange={e => onChange(e.target.checked)} className="relative h-7 w-12 shrink-0 cursor-pointer appearance-none rounded-full bg-ink/15 transition-colors before:absolute before:left-1 before:top-1 before:size-5 before:rounded-full before:bg-white before:shadow before:transition-transform checked:bg-clean-deep checked:before:translate-x-5 dark:bg-white/20" /></label>
}

export default function BudgetPage() {
  const { t } = useLanguage()
  const { memberId } = useParams<{ memberId: string }>()
  const preset = useSearchParams().get('preset')
  const person = memberById(memberId)
  if (!person) notFound()
  const base = useMemo(() => baseFor(memberId), [memberId])
  const [choices, setChoices] = useState<Choices>(() => presetFor(preset, startChoices(base)))
  const [block, setBlock] = useState<DayBlock | null>(null)
  // "Saved" holds only for the exact choices that were saved; any change makes a new object.
  const [savedChoices, setSavedChoices] = useState<Choices | null>(null)
  const saved = savedChoices === choices
  const result = simulate(base, choices)
  const shownCig = useTween(result.cig)
  const improvement = Math.min(1, Math.max(0, -result.deltaPct / 30))
  const set = (patch: Partial<Choices>) => setChoices(current => ({ ...current, ...patch }))
  const apply = () => { sessionStorage.setItem(`hh-whatif-${memberId}`, JSON.stringify(choices)); setSavedChoices(choices) }

  return <div className="relative isolate">
    <SkyGradient band={airResponse.now.band} improvement={improvement} />
    <div className="relative z-10 mx-auto max-w-5xl space-y-5 pb-28 pt-2 lg:pb-24">
      <Link href="/family" className="glass-soft inline-flex min-h-11 items-center gap-2 rounded-full px-3 text-sm font-bold"><ArrowLeft size={17} aria-hidden="true" />{t('onboarding.back')}</Link>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,.9fr)_minmax(0,1.1fr)] lg:items-start">
        <section className="glass rounded-3xl p-6 text-center lg:sticky lg:top-4">
          <span className="text-4xl" aria-hidden="true">{person.avatar}</span>
          <h1 className="mt-2 text-2xl font-extrabold">{t('budget.title', { name: person.nickname })}</h1>
          <div className="mt-2 flex justify-center"><BreathRing value={result.cig} mode="cigarettes" max={4} label={t('today.cigarettes')} size={200} /></div>
          <p className="text-sm font-semibold text-ink/70 dark:text-white/70">{t('budget.inhaled', { value: result.ug.toLocaleString('en-IN') })}</p>

          <div className="mt-6 text-left">
            <h2 className="text-sm font-extrabold">{t('budget.yourDay')}</h2>
            <div className="mt-2 flex h-12 overflow-hidden rounded-2xl ring-1 ring-ink/10 dark:ring-white/10" role="group" aria-label={t('budget.yourDay')}>
              {person.day.map(item => <button key={`${item.kind}-${item.start}`} type="button" aria-pressed={block === item} onClick={() => setBlock(block === item ? null : item)} title={`${clock(item.start)}–${clock(item.end)} · ${t(`budget.blocks.${item.kind}`)}`} aria-label={`${clock(item.start)}–${clock(item.end)} · ${t(`budget.blocks.${item.kind}`)} · ${t(`bands.${item.band}`)}`} className="relative min-w-[6px] border-r border-paper/60 transition-opacity last:border-0 hover:opacity-90 aria-pressed:ring-2 aria-pressed:ring-inset aria-pressed:ring-ink" style={{ flexGrow: item.end - item.start, flexBasis: 0, backgroundColor: bandDetails[item.band].fill }}>{item.end - item.start >= 3 && <span className="absolute inset-0 grid place-items-center truncate px-1 text-[10px] font-extrabold" style={{ color: bandDetails[item.band].foreground }}>{t(`budget.blocks.${item.kind}`)}</span>}</button>)}
            </div>
            <div className="mt-1 flex justify-between text-[10px] font-bold text-ink/65 dark:text-white/50" aria-hidden="true"><span>00</span><span>06</span><span>12</span><span>18</span><span>24</span></div>
            <p className="mt-2 min-h-5 text-sm" aria-live="polite">{block ? `${clock(block.start)}–${clock(block.end)} · ${t(`budget.blocks.${block.kind}`)} · ${t(`bands.${block.band}`)}` : <span className="text-ink/65 dark:text-white/50">{t('budget.tapBlock')}</span>}</p>
          </div>
        </section>

        <section className="glass rounded-3xl p-5" aria-labelledby="whatif-title">
          <h2 id="whatif-title" className="flex items-center gap-2 text-xl font-extrabold"><Sparkles size={19} className="text-clean-deep" aria-hidden="true" />{t('budget.whatIf')}</h2>
          <p className="mt-1 text-sm text-ink/65 dark:text-white/60">{t('budget.whatIfHelp')}</p>

          {base.shares.commute > 0 && <fieldset className="mt-5">
            <legend className="text-sm font-extrabold">{t('budget.commuteMode')}</legend>
            <div className="mt-2 grid grid-cols-5 gap-1 rounded-2xl bg-ink/5 p-1 dark:bg-white/10">{modes.map(mode => <label key={mode} className="relative"><input type="radio" name="mode" value={mode} checked={choices.mode === mode} onChange={() => set({ mode })} className="peer sr-only" /><span className="grid min-h-11 cursor-pointer place-items-center rounded-xl px-1 text-center text-xs font-extrabold transition-colors peer-checked:bg-paper peer-checked:shadow-sm peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-clean-deep dark:peer-checked:bg-night">{t(`budget.modes.${mode}`)}</span></label>)}</div>
          </fieldset>}

          <div className="mt-4">
            {base.shares.outdoor > 0 && <Switch label={t('budget.moveOutdoor')} checked={choices.moveOutdoor} onChange={moveOutdoor => set({ moveOutdoor })} />}
            {base.shares.commute > 0 && <Switch label={t('budget.n95')} checked={choices.n95} onChange={n95 => set({ n95 })} />}
            {mockRooms.map(room => <Switch key={room.name} label={t('budget.purifier', { room: t(`home.roomTypes.${room.kind}`) })} checked={choices.purifiers[room.name]} onChange={on => set({ purifiers: { ...choices.purifiers, [room.name]: on } })} />)}
            <Switch label={t('budget.windows')} checked={choices.windowsClosed} onChange={windowsClosed => set({ windowsClosed })} />
          </div>
        </section>
      </div>
    </div>

    <div className="fixed inset-x-0 bottom-[calc(4.4rem+max(1.25rem,env(safe-area-inset-bottom)))] z-20 px-3 lg:bottom-4">
      <div className="mx-auto flex max-w-3xl flex-wrap items-center gap-3 rounded-3xl bg-ink p-3 pl-5 text-paper shadow-2xl dark:bg-paper dark:text-ink">
        <p className="min-w-0 flex-1 text-sm font-bold" aria-hidden="true">{t('budget.today')} <span className="tabular-nums">{base.cig.toFixed(1)} → <span className="text-lg font-extrabold">{shownCig.toFixed(1)}</span></span> {t('common.cigaretteUnit')} <span className={result.deltaPct < 0 ? 'text-breath dark:text-good-delta' : ''}>({result.deltaPct === 0 ? '' : result.deltaPct < 0 ? '−' : '+'}{Math.abs(result.deltaPct)}%)</span></p>
        <p className="sr-only" aria-live="polite">{t('budget.resultSr', { from: base.cig.toFixed(1), to: result.cig.toFixed(1), pct: Math.abs(result.deltaPct) })}</p>
        {result.impact.co2Mode !== 'none' && <span className="hidden sm:block"><ImpactChip impact={{ ...result.impact, exposureQuantified: false, deltaCig: null }} co2Only /></span>}
        <button type="button" onClick={apply} disabled={result.deltaPct === 0 || saved} className="inline-flex min-h-11 items-center gap-2 rounded-full bg-clean px-4 text-sm font-extrabold text-ink transition hover:brightness-105 disabled:opacity-50">{saved ? <><Check size={16} aria-hidden="true" />{t('budget.saved')}</> : t('budget.apply')}</button>
        <p className="sr-only" role="status">{saved ? t('budget.savedSr', { name: person.nickname }) : ''}</p>
      </div>
    </div>
  </div>
}
