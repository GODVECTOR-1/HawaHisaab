'use client'
import Link from 'next/link'
import { notFound, useParams, useSearchParams } from 'next/navigation'
import { useMemo, useState } from 'react'
import { ArrowLeft, Check, Sparkles } from 'lucide-react'
import { BreathRing, ImpactChip } from '@/components/hh'
import { bandDetails } from '@/lib/aqi'
import { memberOf, useAppData, type Member, type Room } from '@/lib/app-data'
import { applyAction, baseScenario, evaluate, impactBetween, type ActionContext, type Scenario } from '@/lib/core/actions'
import { bandFromPm25 } from '@/lib/core/aqi'
import { roundCig, roundUg, type BlockResult } from '@/lib/core/dose'
import { modeSwitchCo2, NO_CO2 } from '@/lib/core/emissions'
import type { CommuteMode } from '@/lib/core/schemas'
import { hourIst, toMinutes } from '@/lib/core/time'
import { useLanguage } from '@/lib/i18n'
import { supabase } from '@/lib/supabase/client'
import { useTween } from '@/lib/useTween'

// The What-If runs lib/core in the browser (API.md, client-side only): the same day model and air series the plan's
// impacts came from, so a switch here moves the numbers the way the plan's chips said it would.

type Choices = { mode: CommuteMode; moveOutdoor: boolean; n95: boolean; purifiers: Record<string, boolean>; windowsClosed: boolean }
type Kind = 'sleep' | 'home' | 'commute' | 'work' | 'outdoor'
const NIGHT = [21, 22, 23, 0, 1, 2, 3, 4, 5, 6] // as purifier_bedroom_night
const clock = (hour: number) => `${String(Math.floor(hour) % 24).padStart(2, '0')}:${String(Math.round((hour % 1) * 60)).padStart(2, '0')}`
const kindOf = (b: BlockResult): Kind => (b.block.activity === 'sleep' ? 'sleep' : b.block.place === 'home' ? 'home' : b.block.place === 'office' ? 'work' : b.block.place === 'outdoor' ? 'outdoor' : 'commute')
const commutes = (m: Member) => m.commuteMode !== 'none' && m.commuteStart !== null && Boolean(m.commuteMinutes)
const goesOut = (m: Member) => m.activity !== 'none' && m.activityStart !== null && Boolean(m.activityMinutes)

/** "Try it" from the Family plan presets the switch the action maps to. */
function preset(id: string | null, c: Choices, rooms: Room[]): Choices {
  const modes: Record<string, CommuteMode> = { commute_metro: 'metro', commute_ac_bus: 'bus', commute_ac_car: 'car_ac' }
  const mode = id ? modes[id] : undefined
  if (mode) return { ...c, mode }
  if (id === 'mask_n95_commute') return { ...c, n95: true }
  if (id === 'outdoor_to_window') return { ...c, moveOutdoor: true }
  if (id === 'windows_closed_peak') return { ...c, windowsClosed: true }
  const bedroom = rooms.find(r => r.kind === 'bedroom' && r.purifierCadr)
  if (id === 'purifier_bedroom_night' && bedroom) return { ...c, purifiers: { ...c.purifiers, [bedroom.id]: true } }
  return c
}

/** The member's day with the switches applied: lib/core actions compose on one scenario. */
function scenarioOf(member: Member, c: Choices, rooms: Room[], context: ActionContext): Scenario {
  let s: Scenario = { ...baseScenario({ ...member, commuteMode: commutes(member) ? c.mode : member.commuteMode }), maskCommute: c.n95 }
  if (c.moveOutdoor) s = applyAction(s, 'outdoor_to_window', rooms, context)
  if (c.windowsClosed) s = applyAction(s, 'windows_closed_peak', rooms, context)
  const roomOptions = { ...s.roomOptions }
  for (const r of rooms) if (r.purifierCadr && c.purifiers[r.id]) roomOptions[r.id] = { ...roomOptions[r.id], purifierOnHours: NIGHT }
  return { ...s, roomOptions }
}

function Switch({ label, checked, onChange }: { label: string; checked: boolean; onChange: (value: boolean) => void }) {
  return <label className="flex min-h-14 cursor-pointer items-center justify-between gap-4 border-b border-ink/5 py-2 last:border-0 dark:border-white/5"><span className="text-sm font-bold">{label}</span><input type="checkbox" role="switch" checked={checked} onChange={e => onChange(e.target.checked)} className="relative h-7 w-12 shrink-0 cursor-pointer appearance-none rounded-full bg-ink/15 transition-colors before:absolute before:left-1 before:top-1 before:size-5 before:rounded-full before:bg-white before:shadow before:transition-transform checked:bg-clean-deep checked:before:translate-x-5 dark:bg-white/20" /></label>
}

export default function BudgetPage() {
  const { t } = useLanguage()
  const { memberId } = useParams<{ memberId: string }>()
  const presetId = useSearchParams().get('preset')
  const { household, air, reloadHousehold } = useAppData()
  if (!household || !air) return <div className="mx-auto max-w-5xl space-y-4 pt-2" role="status" aria-label={t('today.loadingAir')}><div className="h-96 animate-pulse rounded-3xl bg-ink/10" /></div>
  const member = memberOf(household, memberId)
  if (!member) notFound()
  if (!air.today) return <div role="alert" className="mx-auto max-w-3xl rounded-3xl bg-amber-50 p-5 text-amber-950">{t('today.noAir')}</div>
  return <WhatIf key={member.id} member={member} rooms={household.rooms} today={air.today} presetId={presetId} onSaved={reloadHousehold} />
}

/** The switches no member column holds (N95, purifiers at night, windows shut at the peak): this browser remembers them. */
type Habits = Pick<Choices, 'n95' | 'purifiers' | 'windowsClosed'>
const habitsKey = (id: string) => `hh-habits-${id}`
function savedHabits(id: string): Partial<Habits> {
  try {
    return JSON.parse(localStorage.getItem(habitsKey(id)) ?? '{}') as Partial<Habits>
  } catch {
    return {}
  }
}

function WhatIf({ member, rooms, today, presetId, onSaved }: { member: Member; rooms: Room[]; today: number[]; presetId: string | null; onSaved: () => void }) {
  const { t } = useLanguage()
  const context = useMemo<ActionContext>(() => ({ hourlyOutdoorPm25: today, fromHour: hourIst(new Date()) }), [today])
  const [choices, setChoices] = useState<Choices>(() => preset(presetId, { mode: member.commuteMode, moveOutdoor: false, n95: false, purifiers: {}, windowsClosed: false, ...savedHabits(member.id) }, rooms))
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState(false)
  const [block, setBlock] = useState<BlockResult | null>(null)
  // "Saved" holds only for the exact choices that were saved; any change makes a new object.
  const [savedChoices, setSavedChoices] = useState<Choices | null>(null)
  const saved = savedChoices === choices
  const base = useMemo(() => evaluate(baseScenario(member), rooms, context), [member, rooms, context])
  const next = useMemo(() => evaluate(scenarioOf(member, choices, rooms, context), rooms, context), [member, choices, rooms, context])
  const co2 = commutes(member) && choices.mode !== member.commuteMode ? modeSwitchCo2(member, choices.mode) : NO_CO2
  const impact = impactBetween(base, next, co2)
  const deltaPct = impact.deltaPct ?? 0
  const baseCig = roundCig(base.cigarettes)
  const cig = roundCig(next.cigarettes)
  const shownCig = useTween(cig)
  const improvement = Math.min(1, Math.max(0, -deltaPct / 30))
  const set = (patch: Partial<Choices>) => setChoices(current => ({ ...current, ...patch }))
  // Apply to my routine (PRD F5): the routine fields go to the member row (RLS); the habits stay in this browser.
  const apply = async () => {
    const routine = scenarioOf(member, choices, rooms, context).member
    setSaving(true)
    setSaveError(false)
    const { error } = await supabase().from('members').update({ commute_mode: routine.commuteMode, activity_start: routine.activityStart }).eq('id', member.id)
    setSaving(false)
    if (error) return setSaveError(true)
    localStorage.setItem(habitsKey(member.id), JSON.stringify({ n95: choices.n95, purifiers: choices.purifiers, windowsClosed: choices.windowsClosed }))
    setSavedChoices(choices)
    onSaved()
  }
  const modes = [...new Set<CommuteMode>([member.commuteMode, 'metro', 'bus', 'car_ac', 'walk'])].filter(m => m !== 'none')
  const day = next.perBlock.map(b => ({ result: b, kind: kindOf(b), start: toMinutes(b.block.start) / 60, end: toMinutes(b.block.end) / 60 || 24, band: bandFromPm25(b.meanPm25) }))
  const shown = block && day.find(d => d.result === block)
  const describe = (d: (typeof day)[number]) => `${clock(d.start)}–${clock(d.end)} · ${t(`budget.blocks.${d.kind}`)} · ${t(`bands.${d.band}`)}`

  return <div className="relative isolate">
    {/* The page background is the drifting budget blend (AppShell); better What-If choices lighten it, as the sky used to. */}
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 bg-white transition-opacity duration-1000 dark:bg-black" style={{ opacity: improvement * 0.3 }} />
    <div className="relative z-10 mx-auto max-w-5xl space-y-5 pb-28 pt-2 lg:pb-24">
      <Link href="/family" className="glass-soft inline-flex min-h-11 items-center gap-2 rounded-full px-3 text-sm font-bold"><ArrowLeft size={17} aria-hidden="true" />{t('onboarding.back')}</Link>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,.9fr)_minmax(0,1.1fr)] lg:items-start">
        <section className="glass rounded-3xl p-6 text-center lg:sticky lg:top-4">
          <span className="text-4xl" aria-hidden="true">{member.avatar}</span>
          <h1 className="mt-2 text-2xl font-extrabold">{t('budget.title', { name: member.nickname })}</h1>
          <div className="mt-2 flex justify-center"><BreathRing value={cig} mode="cigarettes" max={4} label={t('today.cigarettes')} size={200} /></div>
          <p className="text-sm font-semibold text-ink/70 dark:text-white/70">{t('budget.inhaled', { value: roundUg(next.inhaledUg).toLocaleString('en-IN') })}</p>

          <div className="mt-6 text-left">
            <h2 className="text-sm font-extrabold">{t('budget.yourDay')}</h2>
            <div className="mt-2 flex h-12 overflow-hidden rounded-2xl ring-1 ring-ink/10 dark:ring-white/10" role="group" aria-label={t('budget.yourDay')}>
              {day.map(d => <button key={`${d.kind}-${d.start}`} type="button" aria-pressed={block === d.result} onClick={() => setBlock(block === d.result ? null : d.result)} title={describe(d)} aria-label={describe(d)} className="relative min-w-[6px] border-r border-paper/60 transition-opacity last:border-0 hover:opacity-90 aria-pressed:ring-2 aria-pressed:ring-inset aria-pressed:ring-ink" style={{ flexGrow: d.end - d.start, flexBasis: 0, backgroundColor: bandDetails[d.band].fill }}>{d.end - d.start >= 3 && <span className="absolute inset-0 grid place-items-center truncate px-1 text-[10px] font-extrabold" style={{ color: bandDetails[d.band].foreground }}>{t(`budget.blocks.${d.kind}`)}</span>}</button>)}
            </div>
            <div className="mt-1 flex justify-between text-[10px] font-bold text-ink/65 dark:text-white/50" aria-hidden="true"><span>00</span><span>06</span><span>12</span><span>18</span><span>24</span></div>
            <p className="mt-2 min-h-5 text-sm" aria-live="polite">{shown ? describe(shown) : <span className="text-ink/65 dark:text-white/50">{t('budget.tapBlock')}</span>}</p>
          </div>
        </section>

        <section className="glass rounded-3xl p-5" aria-labelledby="whatif-title">
          <h2 id="whatif-title" className="flex items-center gap-2 text-xl font-extrabold"><Sparkles size={19} className="text-clean-deep" aria-hidden="true" />{t('budget.whatIf')}</h2>
          <p className="mt-1 text-sm text-ink/65 dark:text-white/60">{t('budget.whatIfHelp')}</p>

          {commutes(member) && <fieldset className="mt-5">
            <legend className="text-sm font-extrabold">{t('budget.commuteMode')}</legend>
            <div className="mt-2 grid grid-cols-5 gap-1 rounded-2xl bg-ink/5 p-1 dark:bg-white/10">{modes.map(mode => <label key={mode} className="relative"><input type="radio" name="mode" value={mode} checked={choices.mode === mode} onChange={() => set({ mode })} className="peer sr-only" /><span className="grid min-h-11 cursor-pointer place-items-center rounded-xl px-1 text-center text-xs font-extrabold transition-colors peer-checked:bg-paper peer-checked:shadow-sm peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-clean-deep dark:peer-checked:bg-night">{t(`onboarding.modes.${mode}`)}</span></label>)}</div>
          </fieldset>}

          <div className="mt-4">
            {goesOut(member) && <Switch label={t('budget.moveOutdoor')} checked={choices.moveOutdoor} onChange={moveOutdoor => set({ moveOutdoor })} />}
            {commutes(member) && <Switch label={t('budget.n95')} checked={choices.n95} onChange={n95 => set({ n95 })} />}
            {rooms.filter(r => r.purifierCadr).map(room => <Switch key={room.id} label={t('budget.purifier', { room: room.name })} checked={choices.purifiers[room.id] ?? false} onChange={on => set({ purifiers: { ...choices.purifiers, [room.id]: on } })} />)}
            {rooms.length > 0 && <Switch label={t('budget.windows')} checked={choices.windowsClosed} onChange={windowsClosed => set({ windowsClosed })} />}
          </div>
        </section>
      </div>
    </div>

    <div className="fixed inset-x-0 bottom-[calc(4.4rem+max(1.25rem,env(safe-area-inset-bottom)))] z-20 px-3 lg:bottom-4">
      <div className="mx-auto flex max-w-3xl flex-wrap items-center gap-3 rounded-3xl bg-ink p-3 pl-5 text-paper shadow-2xl dark:bg-paper dark:text-ink">
        <p className="min-w-0 flex-1 text-sm font-bold" aria-hidden="true">{t('budget.today')} <span className="tabular-nums">{baseCig.toFixed(1)} → <span className="text-lg font-extrabold">{shownCig.toFixed(1)}</span></span> {t('common.cigaretteUnit')} <span className={deltaPct < 0 ? 'text-breath dark:text-good-delta' : ''}>({deltaPct === 0 ? '' : deltaPct < 0 ? '−' : '+'}{Math.abs(deltaPct)}%)</span></p>
        <p className="sr-only" aria-live="polite">{t('budget.resultSr', { from: baseCig.toFixed(1), to: cig.toFixed(1), pct: Math.abs(deltaPct) })}</p>
        {impact.co2Mode !== 'none' && <span className="hidden sm:block"><ImpactChip impact={{ ...impact, exposureQuantified: false, deltaCig: null }} co2Only /></span>}
        {saveError && <span role="alert" className="text-xs font-bold">{t('budget.saveError')}</span>}<button type="button" onClick={() => void apply()} disabled={deltaPct === 0 || saved || saving} className="inline-flex min-h-11 items-center gap-2 rounded-full bg-clean px-4 text-sm font-extrabold text-ink transition hover:brightness-105 disabled:opacity-50">{saved ? <><Check size={16} aria-hidden="true" />{t('budget.saved')}</> : t('budget.apply')}</button>
        <p className="sr-only" role="status">{saved ? t('budget.savedSr', { name: member.nickname }) : ''}</p>
      </div>
    </div>
  </div>
}
