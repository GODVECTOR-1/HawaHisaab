'use client'

import Link from 'next/link'
import Image from 'next/image'
import { useEffect, useReducer, useRef, useState, useSyncExternalStore } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { ArrowLeft, ArrowRight, Check, LoaderCircle, Plus, Trash2 } from 'lucide-react'
import { LangToggle, SurfaceSheet } from '@/components/hh'
import SoftAurora from '@/components/hh/SoftAurora'
import { ThemeToggle, useIsDark } from '@/components/hh/ThemeToggle'
import { useLanguage } from '@/lib/i18n'
import { api } from '@/lib/api'
import { HouseholdDraft, type MemberDraft, type Place, type RoomDraft } from '@/lib/core/schemas'
import { exampleFamily } from '@/lib/example-family'
import { saveHousehold, type EditDraft } from '@/lib/household-edit'
import { HOUSEHOLD_SELECT, HouseholdRow, bySort, toMember, toRoom } from '@/lib/household-row'
import { supabase } from '@/lib/supabase/client'

const placeLabel = (place: Place) => (place.admin1 ? `${place.name}, ${place.admin1}` : place.name)

const blankMember = (): MemberDraft => ({ nickname: '', avatar: '🙂', ageGroup: '18_59', conditions: [], commuteMode: 'none', commuteStart: null, commuteMinutes: null, commuteKm: null, activity: 'none', activityStart: null, activityMinutes: null, daytimeIndoors: 'home' })
const blankRoom = (): RoomDraft => ({ name: '', kind: 'bedroom', areaM2: 14, heightM: 2.8, purifierCadr: null, windowHabit: 'mostly_closed' })
type State = { step: number; draft: EditDraft; query: string; search: Place[]; searching: boolean; busy: boolean; error: string; locationMessage: string; expanded: number | null }
type Action = { type: 'step'; step: number } | { type: 'patch'; patch: Partial<HouseholdDraft> } | { type: 'restore'; draft: EditDraft } | { type: 'query'; query: string } | { type: 'results'; search: Place[] } | { type: 'searching' } | { type: 'busy'; busy: boolean } | { type: 'error'; error: string } | { type: 'location'; lat: number; lon: number; label: string } | { type: 'locationMessage'; message: string } | { type: 'member'; index: number; value: MemberDraft } | { type: 'members'; members: MemberDraft[] } | { type: 'rooms'; rooms: RoomDraft[] } | { type: 'expanded'; index: number | null }
function reducer(state: State, action: Action): State {
  switch (action.type) {
    case 'step': return { ...state, step: action.step, error: '' }
    case 'patch': return { ...state, draft: { ...state.draft, ...action.patch } }
    case 'restore': return { ...state, draft: action.draft, expanded: null }
    case 'query': return { ...state, query: action.query }
    case 'results': return { ...state, search: action.search, searching: false }
    case 'searching': return { ...state, searching: true }
    case 'busy': return { ...state, busy: action.busy }
    case 'error': return { ...state, error: action.error }
    case 'location': return { ...state, draft: { ...state.draft, lat: action.lat, lon: action.lon, placeLabel: action.label }, locationMessage: '' }
    case 'locationMessage': return { ...state, locationMessage: action.message }
    case 'member': return { ...state, draft: { ...state.draft, members: state.draft.members.map((item, i) => i === action.index ? action.value : item) } }
    case 'members': return { ...state, draft: { ...state.draft, members: action.members } }
    case 'rooms': return { ...state, draft: { ...state.draft, rooms: action.rooms } }
    case 'expanded': return { ...state, expanded: action.index }
  }
}
const watchWidth = (onChange: () => void) => { addEventListener('resize', onChange); return () => removeEventListener('resize', onChange) }
const fieldClass ='mt-1 min-h-11 w-full rounded-xl border border-ink/15 bg-paper/70 px-3 text-sm text-ink dark:border-white/15 dark:bg-night/55 dark:text-white'

export default function OnboardingPage() {
  const { t, lang } = useLanguage()
  const dark = useIsDark()
  // On phones the sheet covers most of the aurora, so it glows brighter there.
  const phone = useSyncExternalStore(watchWidth, () => innerWidth < 640, () => false)
  const router = useRouter()
  const params = useSearchParams()
  const searchRef = useRef<HTMLInputElement>(null)
  const sampleState = params.get('state')
  const requestedStep = params.get('step')
  // ?edit=location|family|home (Settings): one step of the saved household, saved with update/insert/delete.
  const editing = (['location', 'family', 'home'] as const).find(e => e === params.get('edit')) ?? null
  const [householdId, setHouseholdId] = useState<string | null>(null)
  const initialStep = editing ? { location: 0, family: 1, home: 2 }[editing] : requestedStep ? Math.min(2, Math.max(0, Number(requestedStep) - 1)) : 0
  const initialDraft: EditDraft = { name: 'My family', lat: 0, lon: 0, placeLabel: '', lang, cookingFuel: 'lpg_png', indoorSources: [], members: [blankMember()], rooms: [{ ...blankRoom(), name: t('onboarding.roomTypes.bedroom') }] }
  const [state, dispatch] = useReducer(reducer, { step: initialStep, draft: initialDraft, query: sampleState === 'search-empty' ? 'zz' : '', search: [], searching: false, busy: false, error: '', locationMessage: '', expanded: 0 })
  const members = state.draft.members
  const searchTimer = useRef<number | null>(null)
  const searchController = useRef<AbortController | null>(null)
  const updateQuery = (query: string) => {
    dispatch({ type: 'query', query })
    if (searchTimer.current !== null) window.clearTimeout(searchTimer.current)
    searchController.current?.abort()
    const normalized = query.trim().slice(0, 64)
    if (normalized.length < 2) { dispatch({ type: 'results', search: [] }); return }
    dispatch({ type: 'searching' })
    searchTimer.current = window.setTimeout(() => {
      const controller = new AbortController()
      searchController.current = controller
      void api.places(normalized, controller.signal)
        .then(result => { if (searchController.current === controller) dispatch({ type: 'results', search: result.places }) })
        .catch(() => { if (!controller.signal.aborted) dispatch({ type: 'results', search: [] }) })
    }, 300)
  }
  useEffect(() => () => {
    if (searchTimer.current !== null) window.clearTimeout(searchTimer.current)
    searchController.current?.abort()
  }, [])
  useEffect(() => {
    if (sampleState === 'location-denied') { dispatch({ type: 'locationMessage', message: t('onboarding.locationDenied') }); searchRef.current?.focus() }
    if (sampleState === 'outside-india') dispatch({ type: 'locationMessage', message: t('onboarding.outsideIndia') })
  }, [sampleState, t])
  useEffect(() => {
    if (!editing) return
    let live = true
    void (async () => {
      const { data } = await supabase().from('households').select(HOUSEHOLD_SELECT).maybeSingle()
      if (!live) return
      if (!data) return router.replace('/onboarding')
      const row = HouseholdRow.parse(data)
      setHouseholdId(row.id)
      dispatch({ type: 'restore', draft: {
        name: 'My family', lat: row.lat, lon: row.lon, placeLabel: row.place_label ?? '', lang: row.lang, cookingFuel: row.cooking_fuel, indoorSources: row.indoor_sources,
        members: bySort(row.members).map(m => ({ id: m.id, ...toMember(m) })),
        rooms: bySort(row.rooms).map(r => ({ id: r.id, ...toRoom(r) })),
      } })
    })()
    return () => { live = false }
  }, [editing, router])
  const selectPlace = (place: Place) => {
    dispatch({ type: 'location', lat: Math.round(place.lat * 100) / 100, lon: Math.round(place.lon * 100) / 100, label: placeLabel(place) })
    updateQuery('')
  }
  const locate = () => {
    dispatch({ type: 'busy', busy: true }); dispatch({ type: 'locationMessage', message: '' })
    if (!navigator.geolocation) { dispatch({ type: 'busy', busy: false }); searchRef.current?.focus(); dispatch({ type: 'locationMessage', message: t('onboarding.locationDenied') }); return }
    navigator.geolocation.getCurrentPosition(position => {
      const lat = Math.round(position.coords.latitude * 100) / 100; const lon = Math.round(position.coords.longitude * 100) / 100
      dispatch({ type: 'busy', busy: false })
      if (lat < 6 || lat > 38 || lon < 68 || lon > 98) { dispatch({ type: 'locationMessage', message: t('onboarding.outsideIndia') }); return }
      dispatch({ type: 'location', lat, lon, label: `${lat.toFixed(2)}, ${lon.toFixed(2)} · ${t('onboarding.countryIndia')}` })
    }, () => { dispatch({ type: 'busy', busy: false }); dispatch({ type: 'locationMessage', message: t('onboarding.locationDenied') }); searchRef.current?.focus() }, { enableHighAccuracy: false, timeout: 8000, maximumAge: 600000 })
  }
  // Save = an anonymous sign-in (unless this browser has one) + one create_household call, one transaction that
  // returns the existing household on a retry or double click (API.md). Never client-side inserts.
  const save = async () => {
    dispatch({ type: 'busy', busy: true }); dispatch({ type: 'error', error: '' })
    const draft = HouseholdDraft.safeParse({ ...state.draft, lang, members: state.draft.members.filter(m => m.nickname.trim()), rooms: state.draft.rooms.filter(r => r.name.trim()) })
    try {
      if (!draft.success) throw new Error('invalid draft')
      const db = supabase()
      const { data } = await db.auth.getSession()
      if (!data.session) { const { error } = await db.auth.signInAnonymously(); if (error) throw error }
      const { error } = await db.rpc('create_household', { payload: draft.data })
      if (error) throw error
      router.push('/today')
    } catch (err) {
      // Supabase's own sign-in limit answers 429 without a retryAfter.
      const limited = typeof err === 'object' && err !== null && 'status' in err && err.status === 429
      dispatch({ type: 'error', error: limited ? t('onboarding.rateLimited') : t('onboarding.saveError') })
      dispatch({ type: 'busy', busy: false })
    }
  }
  // Edit mode: rows keep their ids, so members and rooms are updated in place (budget links stay valid).
  const saveEdit = async () => {
    if (!householdId) return
    if (!state.draft.placeLabel) { dispatch({ type: 'locationMessage', message: t('onboarding.chooseLocation') }); return }
    const members = state.draft.members.filter(m => m.nickname.trim())
    if (!members.length) { dispatch({ type: 'error', error: t('onboarding.addNamedMember') }); return }
    const rooms = state.draft.rooms.filter(r => r.name.trim())
    const parsed = HouseholdDraft.safeParse({ ...state.draft, lang, members, rooms })
    dispatch({ type: 'busy', busy: true }); dispatch({ type: 'error', error: '' })
    try {
      if (!parsed.success) throw new Error('invalid draft')
      await saveHousehold(householdId, { ...parsed.data, members: parsed.data.members.map((m, i) => ({ ...m, id: members[i]?.id })), rooms: parsed.data.rooms.map((r, i) => ({ ...r, id: rooms[i]?.id })) })
      router.push('/today')
    } catch {
      dispatch({ type: 'error', error: t('onboarding.saveError') })
      dispatch({ type: 'busy', busy: false })
    }
  }
  const toggleCondition = (index: number, condition: MemberDraft['conditions'][number]) => {
    const member = members[index]; if (!member) return; const conditions = member.conditions.includes(condition) ? member.conditions.filter(item => item !== condition) : [...member.conditions, condition]
    dispatch({ type: 'member', index, value: { ...member, conditions } })
  }
  const example = () => { const { members, rooms, cookingFuel, indoorSources } = exampleFamily; dispatch({ type: 'members', members }); dispatch({ type: 'rooms', rooms }); dispatch({ type: 'patch', patch: { cookingFuel, indoorSources } }); dispatch({ type: 'expanded', index: null }) }
  const label = (text: string, helper?: string) => <span className="block text-sm font-bold">{text}{helper && <small className="mt-1 block font-medium text-ink/65 dark:text-white/55">{helper}</small>}</span>
  const select = (value: string, onChange: (value: string) => void, values: [string,string][]) => <select className={fieldClass} value={value} onChange={event => onChange(event.target.value)}>{values.map(([v,name]) => <option key={v} value={v}>{name}</option>)}</select>
  return <main id="main" className="relative isolate min-h-[100dvh] bg-[#edf6f3] px-3 pb-4 pt-[max(1rem,env(safe-area-inset-top))] text-ink dark:bg-night dark:text-white sm:px-6 sm:pb-7 sm:pt-7">
    {/* SoftAurora: drifts, bends toward the cursor and pulses on every click or tap. Ink-on-paper rendering in light mode. */}
    <SoftAurora className="fixed inset-0 -z-10" lightMode={!dark} brightness={phone ? 1.7 : 1} />
    <div className="mx-auto max-w-3xl"><header className="mb-4 flex items-center justify-between gap-3"><Link href="/" className="inline-flex min-h-11 items-center gap-2.5 text-lg font-extrabold"><Image src="/logo.svg" alt="" width={40} height={40} className="size-10 rounded-[29%] shadow-md" />HawaHisaab</Link><div className="flex items-center gap-1.5"><ThemeToggle /><LangToggle /></div></header><SurfaceSheet className="glass-clear rounded-[var(--radius-sheet)]"><div className="mx-auto max-w-2xl p-4 sm:p-8">{!editing && <div className="flex items-center justify-between"><p className="text-sm font-extrabold">{t('onboarding.stepLabel', { step: state.step + 1 })}</p><div className="flex gap-2" role="progressbar" aria-label={t('onboarding.progress')} aria-valuemin={1} aria-valuemax={3} aria-valuenow={state.step + 1}>{[0,1,2].map(step => <span key={step} className={`size-2.5 rounded-full ${state.step >= step ? 'bg-clean-deep' : 'bg-ink/15'}`} />)}</div></div>}
    {state.step === 0 && <section key={state.step} className="onboarding-slide relative z-10 mt-6 space-y-5"><div><h1 className="text-3xl font-extrabold">{t('onboarding.locationTitle')}</h1><p className="mt-2 text-sm text-ink/65 dark:text-white/60">{t('onboarding.locationHelper')}</p></div><button type="button" onClick={locate} disabled={state.busy || sampleState === 'location-loading'} className="inline-flex min-h-12 items-center gap-2 rounded-full border border-ink/15 px-5 font-bold disabled:opacity-60">{state.busy || sampleState === 'location-loading' ? <LoaderCircle className="animate-spin" size={18} /> : null}{t('onboarding.useLocation')}</button>{state.locationMessage && <p role="alert" className="rounded-xl bg-amber-100 p-3 text-sm font-semibold text-amber-950">{state.locationMessage}</p>}<div className="relative"><label>{label(t('onboarding.searchCity'), t('onboarding.searchHelp'))}<input ref={searchRef} role="combobox" aria-label={t('onboarding.searchCity')} aria-expanded={state.query.length > 1} aria-controls="places-list" aria-autocomplete="list" className={fieldClass} value={state.query} maxLength={64} onChange={event => updateQuery(event.target.value)} placeholder={t('onboarding.searchPlaceholder')} autoComplete="address-level2" /></label>{state.query.length > 1 && <ul id="places-list" role="listbox" className="absolute z-30 mt-1 max-h-56 w-full overflow-auto rounded-xl border border-ink/10 bg-paper p-1 shadow-xl dark:border-white/10 dark:bg-night">{state.searching ? <li className="flex items-center gap-2 p-3 text-sm text-ink/65 dark:text-white/60" role="status"><LoaderCircle className="animate-spin" size={15} />{t('onboarding.searching')}</li> : state.search.length ? state.search.map(place => <li key={placeLabel(place)}><button type="button" role="option" aria-selected="false" onClick={() => selectPlace(place)} className="min-h-11 w-full rounded-lg px-3 text-left text-sm hover:bg-clean/10"><span className="font-bold">{place.name}</span>{place.admin1 && <span className="text-ink/65 dark:text-white/55">, {place.admin1}</span>}</button></li>) : <li className="p-3 text-sm">{t('onboarding.noPlaces')}</li>}</ul>}</div>{state.draft.placeLabel && <p className="rounded-xl bg-clean/10 p-3 text-sm font-bold">{t('onboarding.chosen')}: {state.draft.placeLabel}</p>}</section>}
    {state.step === 1 && <section key={state.step} className="onboarding-slide mt-6 space-y-4"><div className="flex flex-wrap items-center justify-between gap-3"><div><h1 className="text-3xl font-extrabold">{t('onboarding.familyTitle')}</h1><p className="mt-2 text-sm text-ink/65 dark:text-white/60">{t('onboarding.familyHelper')}</p></div><button type="button" onClick={example} className="min-h-11 rounded-full border border-ink/15 px-4 text-sm font-bold">{t('onboarding.exampleFamily')}</button></div>{members.map((member,index) => <article key={index} className="glass-soft rounded-2xl p-4"><div className="flex items-center justify-between gap-3"><button type="button" aria-expanded={state.expanded === index} onClick={() => dispatch({ type: 'expanded', index: state.expanded === index ? null : index })} className="flex min-h-11 flex-1 items-center gap-3 text-left"><span className="text-2xl">{member.avatar}</span><span className="font-extrabold">{member.nickname || t('onboarding.member', { number: index + 1 })}</span>{member.nickname && <span className="text-xs text-ink/65">{member.ageGroup === '60_plus' ? '60+' : member.ageGroup.replace('_','–')}</span>}</button>{members.length > 1 && <button type="button" aria-label={t('onboarding.removeNamed', { name: member.nickname || t('onboarding.member', { number: index + 1 }) })} onClick={() => dispatch({ type: 'members', members: members.filter((_,i)=>i!==index) })} className="grid size-11 place-items-center rounded-full text-rose-700 hover:bg-rose-50 dark:text-rose-300 dark:hover:bg-rose-950"><Trash2 size={17}/></button>}</div>{state.expanded === index && <div className="mt-4 grid gap-4 sm:grid-cols-2"><label>{label(t('onboarding.nickname'), t('onboarding.nicknameHelp'))}<input className={fieldClass} value={member.nickname} maxLength={30} autoComplete="nickname" onChange={e=>dispatch({type:'member',index,value:{...member,nickname:e.target.value}})} /></label><label>{label(t('onboarding.avatar'), t('onboarding.avatarHelp'))}<select className={fieldClass} value={member.avatar} onChange={e=>dispatch({type:'member',index,value:{...member,avatar:e.target.value}})}>{['🙂','👩','🧒','👵','👨','🏏','👧','👴'].map(a=><option key={a}>{a}</option>)}</select></label><label>{label(t('onboarding.ageGroup'), t('onboarding.ageHelp'))}{select(member.ageGroup,v=>dispatch({type:'member',index,value:{...member,ageGroup:v as MemberDraft['ageGroup']}}),[['0_4','0–4'],['5_12','5–12'],['13_17','13–17'],['18_59','18–59'],['60_plus','60+']])}</label><fieldset className="sm:col-span-2"><legend className="text-sm font-bold">{label(t('onboarding.health'),t('onboarding.optional'))}</legend><div className="mt-2 flex flex-wrap gap-3">{([['asthma_copd',t('onboarding.asthma')],['heart',t('onboarding.heart')],['pregnancy',t('onboarding.pregnancy')]] as const).map(([key,text])=><label key={key} className="flex min-h-10 items-center gap-2 text-sm"><input type="checkbox" checked={member.conditions.includes(key)} onChange={()=>toggleCondition(index,key)} />{text}</label>)}</div></fieldset><label>{label(t('onboarding.commute'),t('onboarding.commuteHelp'))}{select(member.commuteMode,v=>dispatch({type:'member',index,value:{...member,commuteMode:v as MemberDraft['commuteMode']}}),['none','walk','cycle','auto','two_wheeler','bus','car_open','car_ac','metro'].map(v=>[v,t(`onboarding.modes.${v}`)] as [string,string]))}</label><label>{label(t('onboarding.commuteStart'),t('onboarding.timeHelp'))}<input type="time" className={fieldClass} value={member.commuteStart ?? ''} onChange={e=>dispatch({type:'member',index,value:{...member,commuteStart:e.target.value||null}})} /></label><label>{label(t('onboarding.commuteMinutes'),t('onboarding.minutesCommute'))}<input type="number" min="0" max="240" inputMode="numeric" className={fieldClass} value={member.commuteMinutes ?? ''} onChange={e=>dispatch({type:'member',index,value:{...member,commuteMinutes:e.target.value?Number(e.target.value):null}})} /></label><label>{label(t('onboarding.commuteKm'),t('onboarding.distanceHelp'))}<input type="number" min="0" max="300" inputMode="decimal" className={fieldClass} value={member.commuteKm ?? ''} onChange={e=>dispatch({type:'member',index,value:{...member,commuteKm:e.target.value?Number(e.target.value):null}})} /></label><label>{label(t('onboarding.activity'),t('onboarding.activityHelp'))}{select(member.activity,v=>dispatch({type:'member',index,value:{...member,activity:v as MemberDraft['activity']}}),['none','walk','play','sports','yoga_outdoor'].map(v=>[v,t(`onboarding.activities.${v}`)] as [string,string]))}</label><label>{label(t('onboarding.activityStart'),t('onboarding.timeHelp'))}<input type="time" className={fieldClass} value={member.activityStart ?? ''} onChange={e=>dispatch({type:'member',index,value:{...member,activityStart:e.target.value||null}})} /></label><label>{label(t('onboarding.activityMinutes'),t('onboarding.minutesActivity'))}<input type="number" min="0" max="300" inputMode="numeric" className={fieldClass} value={member.activityMinutes ?? ''} onChange={e=>dispatch({type:'member',index,value:{...member,activityMinutes:e.target.value?Number(e.target.value):null}})} /></label><label>{label(t('onboarding.daytime'),t('onboarding.daytimeHelp'))}{select(member.daytimeIndoors,v=>dispatch({type:'member',index,value:{...member,daytimeIndoors:v as MemberDraft['daytimeIndoors']}}),['home','office','school'].map(v=>[v,t(`onboarding.places.${v}`)] as [string,string]))}</label></div>}</article>)}{members.length<8&&<button type="button" onClick={()=>{dispatch({type:'members',members:[...members,blankMember()]});dispatch({type:'expanded',index:members.length})}} className="inline-flex min-h-11 items-center gap-2 rounded-full border border-dashed border-ink/25 px-4 text-sm font-bold"><Plus size={16}/>{t('onboarding.addMember')}</button>}</section>}
    {state.step === 2 && <section key={state.step} className="onboarding-slide mt-6 space-y-5"><div><h1 className="text-3xl font-extrabold">{t('onboarding.homeTitle')}</h1><p className="mt-2 text-sm text-ink/65 dark:text-white/60">{t('onboarding.homeHelper')}</p></div><button type="button" onClick={()=>dispatch({type:'rooms',rooms:[{...blankRoom(),name:t('onboarding.roomTypes.bedroom')}]})} className="text-sm font-bold text-clean-deep underline">{t('onboarding.defaultHome')}</button>{state.draft.rooms.map((room,index)=><article key={index} className="grid gap-4 glass-soft rounded-2xl p-4 sm:grid-cols-2"><label>{label(t('onboarding.roomName'),t('onboarding.roomNameHelp'))}<input className={fieldClass} value={room.name} onChange={e=>dispatch({type:'rooms',rooms:state.draft.rooms.map((r,i)=>i===index?{...r,name:e.target.value}:r)})}/></label><label>{label(t('onboarding.roomType'),t('onboarding.roomTypeHelp'))}{select(room.kind,v=>dispatch({type:'rooms',rooms:state.draft.rooms.map((r,i)=>i===index?{...r,kind:v as RoomDraft['kind']}:r)}),['bedroom','living','kitchen','study','other'].map(v=>[v,t(`onboarding.roomTypes.${v}`)] as [string,string]))}</label><label>{label(t('onboarding.roomSize'),t('onboarding.roomSizeHelp'))}<select className={fieldClass} value={[10,14,20].includes(room.areaM2)?String(room.areaM2):'custom'} onChange={e=>dispatch({type:'rooms',rooms:state.draft.rooms.map((r,i)=>i===index?{...r,areaM2:e.target.value==='custom'?15:Number(e.target.value)}:r)})}><option value="10">{t('onboarding.roomSizes.small')}</option><option value="14">{t('onboarding.roomSizes.medium')}</option><option value="20">{t('onboarding.roomSizes.large')}</option><option value="custom">{t('onboarding.roomSizes.custom')}</option></select>{![10,14,20].includes(room.areaM2)&&<input type="number" min="3" max="200" inputMode="decimal" aria-label={t('onboarding.roomSize')} className={fieldClass} value={room.areaM2} onChange={e=>dispatch({type:'rooms',rooms:state.draft.rooms.map((r,i)=>i===index?{...r,areaM2:Number(e.target.value)}:r)})}/>}</label><label>{label(t('onboarding.purifier'),t('onboarding.purifierHelp'))}{select(String(room.purifierCadr??0),v=>dispatch({type:'rooms',rooms:state.draft.rooms.map((r,i)=>i===index?{...r,purifierCadr:Number(v)||null}:r)}),[['0',t('onboarding.purifierSizes.none')],['100',t('onboarding.purifierSizes.small')],['180',t('onboarding.purifierSizes.medium')],['300',t('onboarding.purifierSizes.large')]])}</label><label className="sm:col-span-2">{label(t('onboarding.windowHabit'),t('onboarding.windowHelp'))}{select(room.windowHabit,v=>dispatch({type:'rooms',rooms:state.draft.rooms.map((r,i)=>i===index?{...r,windowHabit:v as RoomDraft['windowHabit']}:r)}),[['mostly_closed',t('onboarding.windows.closed')],['open_morning',t('onboarding.windows.morning')],['open_often',t('onboarding.windows.often')]])}</label>{state.draft.rooms.length>1&&<button type="button" onClick={()=>dispatch({type:'rooms',rooms:state.draft.rooms.filter((_,i)=>i!==index)})} className="text-left text-sm font-bold text-rose-700">{t('onboarding.removeRoom')}</button>}</article>)}<button type="button" onClick={()=>dispatch({type:'rooms',rooms:[...state.draft.rooms,{...blankRoom(),name:t('onboarding.roomTypes.living'),kind:'living'}]})} className="inline-flex min-h-11 items-center gap-2 rounded-full border border-dashed border-ink/25 px-4 text-sm font-bold"><Plus size={16}/>{t('onboarding.addRoom')}</button><div className="grid gap-4 sm:grid-cols-2"><label>{label(t('onboarding.fuel'),t('onboarding.fuelHelp'))}{select(state.draft.cookingFuel,v=>dispatch({type:'patch',patch:{cookingFuel:v as HouseholdDraft['cookingFuel']}}),[['lpg_png',t('onboarding.fuels.lpg_png')],['induction',t('onboarding.fuels.induction')],['biomass',t('onboarding.fuels.biomass')],['kerosene',t('onboarding.fuels.kerosene')]])}</label><fieldset><legend className="text-sm font-bold">{label(t('onboarding.sources'),t('onboarding.sourcesHelp'))}</legend><div className="mt-2 flex flex-wrap gap-3">{([['incense',t('onboarding.incense')],['mosquito_coil',t('onboarding.coil')],['smoking',t('onboarding.smoking')]] as const).map(([key,text])=><label key={key} className="flex min-h-10 items-center gap-2 text-sm"><input type="checkbox" checked={state.draft.indoorSources.includes(key)} onChange={e=>dispatch({type:'patch',patch:{indoorSources:e.target.checked?[...state.draft.indoorSources,key]:state.draft.indoorSources.filter(v=>v!==key)}})}/>{text}</label>)}</div></fieldset></div></section>}
    {state.error&&<div role="alert" className="mt-5 rounded-xl bg-rose-100 p-3 text-sm font-semibold text-rose-900">{state.error}{!editing&&state.step===2&&<button type="button" onClick={save} className="ml-3 underline">{t('onboarding.retry')}</button>}</div>}
    {editing ? <div className="mt-8 flex items-center justify-between gap-3 border-t border-ink/10 pt-5"><Link href="/settings" className="inline-flex min-h-12 items-center gap-2 rounded-full px-4 font-bold"><ArrowLeft size={17}/>{t('onboarding.back')}</Link><button type="button" onClick={saveEdit} disabled={state.busy||!householdId} className="inline-flex min-h-12 items-center gap-2 rounded-full bg-clean-deep px-6 font-extrabold text-white dark:text-night disabled:opacity-60">{state.busy?<LoaderCircle className="animate-spin" size={17}/>:<Check size={17}/>}{t('onboarding.saveChanges')}</button></div> : <div className="mt-8 flex items-center justify-between gap-3 border-t border-ink/10 pt-5"><button type="button" disabled={state.step===0} onClick={()=>dispatch({type:'step',step:state.step-1})} className="inline-flex min-h-12 items-center gap-2 rounded-full px-4 font-bold disabled:opacity-40"><ArrowLeft size={17}/>{t('onboarding.back')}</button>{state.step<2?<button type="button" onClick={()=>{ if(state.step===0&&!state.draft.placeLabel){dispatch({type:'locationMessage',message:t('onboarding.chooseLocation')});return} if(state.step===1&&!members.some(m=>m.nickname.trim())){dispatch({type:'error',error:t('onboarding.addNamedMember')});return} dispatch({type:'step',step:state.step+1}) }} className="inline-flex min-h-12 items-center gap-2 rounded-full bg-ink px-6 font-extrabold text-paper">{t('onboarding.next')}<ArrowRight size={17}/></button>:<button type="button" onClick={save} disabled={state.busy} className="inline-flex min-h-12 items-center gap-2 rounded-full bg-clean-deep px-6 font-extrabold text-white dark:text-night disabled:opacity-60">{state.busy?<LoaderCircle className="animate-spin" size={17}/>:<Check size={17}/ >}{t('onboarding.finish')}</button>}</div>}
  </div></SurfaceSheet></div></main>
}
