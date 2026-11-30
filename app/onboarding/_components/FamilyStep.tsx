'use client'
import type { Dispatch } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import type { MemberDraft } from '@/lib/core/schemas'
import { exampleFamily } from '@/lib/example-family'
import { useLanguage } from '@/lib/i18n'
import { blankMember, type Action, type State } from '../_lib/state'
import { fieldClass, label, select } from './fields'

const AVATARS = ['🙂', '👩', '🧒', '👵', '👨', '🏏', '👧', '👴']
const AGE_GROUPS: [MemberDraft['ageGroup'], string][] = [
  ['0_4', '0–4'],
  ['5_12', '5–12'],
  ['13_17', '13–17'],
  ['18_59', '18–59'],
  ['60_plus', '60+'],
]
const COMMUTE_MODES = ['none', 'walk', 'cycle', 'auto', 'two_wheeler', 'bus', 'car_open', 'car_ac', 'metro']
const ACTIVITIES = ['none', 'walk', 'play', 'sports', 'yoga_outdoor']
const DAYTIME_PLACES = ['home', 'office', 'school']
type Condition = MemberDraft['conditions'][number]

/** An empty number input clears the value; anything else is read as a number. */
const numOrNull = (value: string) => (value ? Number(value) : null)

/** Step 2: the family members, their health and daily routines. */
export function FamilyStep({ state, dispatch }: { state: State; dispatch: Dispatch<Action> }) {
  const { t } = useLanguage()
  const members = state.draft.members
  const fillExample = () => {
    const { members, rooms, cookingFuel, indoorSources } = exampleFamily
    dispatch({ type: 'members', members })
    dispatch({ type: 'rooms', rooms })
    dispatch({ type: 'patch', patch: { cookingFuel, indoorSources } })
    dispatch({ type: 'expanded', index: null })
  }
  return (
    <section className="onboarding-slide mt-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-extrabold">{t('onboarding.familyTitle')}</h1>
          <p className="mt-2 text-sm text-ink/65 dark:text-white/60">{t('onboarding.familyHelper')}</p>
        </div>
        <button
          type="button"
          onClick={fillExample}
          className="min-h-11 rounded-full border border-ink/15 px-4 text-sm font-bold"
        >
          {t('onboarding.exampleFamily')}
        </button>
      </div>
      {members.map((member, index) => (
        <MemberCard
          key={index}
          member={member}
          index={index}
          expanded={state.expanded === index}
          removable={members.length > 1}
          set={patch => dispatch({ type: 'member', index, value: { ...member, ...patch } })}
          onToggle={() => dispatch({ type: 'expanded', index: state.expanded === index ? null : index })}
          onRemove={() => dispatch({ type: 'members', members: members.filter((_, i) => i !== index) })}
        />
      ))}
      {members.length < 8 && (
        <button
          type="button"
          onClick={() => {
            dispatch({ type: 'members', members: [...members, blankMember()] })
            dispatch({ type: 'expanded', index: members.length })
          }}
          className="inline-flex min-h-11 items-center gap-2 rounded-full border border-dashed border-ink/25 px-4 text-sm font-bold"
        >
          <Plus size={16} />
          {t('onboarding.addMember')}
        </button>
      )}
    </section>
  )
}

/** One family member: a header row that expands into their health and routine fields. */
function MemberCard({
  member,
  index,
  expanded,
  removable,
  set,
  onToggle,
  onRemove,
}: {
  member: MemberDraft
  index: number
  expanded: boolean
  removable: boolean
  set: (patch: Partial<MemberDraft>) => void
  onToggle: () => void
  onRemove: () => void
}) {
  const { t } = useLanguage()
  const name = member.nickname || t('onboarding.member', { number: index + 1 })
  const toggleCondition = (condition: Condition) =>
    set({
      conditions: member.conditions.includes(condition)
        ? member.conditions.filter(item => item !== condition)
        : [...member.conditions, condition],
    })
  const conditions: [Condition, string][] = [
    ['asthma_copd', t('onboarding.asthma')],
    ['heart', t('onboarding.heart')],
    ['pregnancy', t('onboarding.pregnancy')],
  ]
  return (
    <article className="glass-soft rounded-2xl p-4">
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          aria-expanded={expanded}
          onClick={onToggle}
          className="flex min-h-11 flex-1 items-center gap-3 text-left"
        >
          <span className="text-2xl">{member.avatar}</span>
          <span className="font-extrabold">{name}</span>
          {member.nickname && (
            <span className="text-xs text-ink/65">
              {member.ageGroup === '60_plus' ? '60+' : member.ageGroup.replace('_', '–')}
            </span>
          )}
        </button>
        {removable && (
          <button
            type="button"
            aria-label={t('onboarding.removeNamed', { name })}
            onClick={onRemove}
            className="grid size-11 place-items-center rounded-full text-rose-700 hover:bg-rose-50 dark:text-rose-300 dark:hover:bg-rose-950"
          >
            <Trash2 size={17} />
          </button>
        )}
      </div>
      {expanded && (
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <label>
            {label(t('onboarding.nickname'), t('onboarding.nicknameHelp'))}
            <input
              className={fieldClass}
              value={member.nickname}
              maxLength={30}
              autoComplete="nickname"
              onChange={e => set({ nickname: e.target.value })}
            />
          </label>
          <label>
            {label(t('onboarding.avatar'), t('onboarding.avatarHelp'))}
            <select className={fieldClass} value={member.avatar} onChange={e => set({ avatar: e.target.value })}>
              {AVATARS.map(a => (
                <option key={a}>{a}</option>
              ))}
            </select>
          </label>
          <label>
            {label(t('onboarding.ageGroup'), t('onboarding.ageHelp'))}
            {select(member.ageGroup, v => set({ ageGroup: v as MemberDraft['ageGroup'] }), AGE_GROUPS)}
          </label>
          <fieldset className="sm:col-span-2">
            <legend className="text-sm font-bold">{label(t('onboarding.health'), t('onboarding.optional'))}</legend>
            <div className="mt-2 flex flex-wrap gap-3">
              {conditions.map(([key, text]) => (
                <label key={key} className="flex min-h-10 items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={member.conditions.includes(key)}
                    onChange={() => toggleCondition(key)}
                  />
                  {text}
                </label>
              ))}
            </div>
          </fieldset>
          <label>
            {label(t('onboarding.commute'), t('onboarding.commuteHelp'))}
            {select(
              member.commuteMode,
              v => set({ commuteMode: v as MemberDraft['commuteMode'] }),
              COMMUTE_MODES.map(v => [v, t(`onboarding.modes.${v}`)]),
            )}
          </label>
          <label>
            {label(t('onboarding.commuteStart'), t('onboarding.timeHelp'))}
            <input
              type="time"
              className={fieldClass}
              value={member.commuteStart ?? ''}
              onChange={e => set({ commuteStart: e.target.value || null })}
            />
          </label>
          <label>
            {label(t('onboarding.commuteMinutes'), t('onboarding.minutesCommute'))}
            <input
              type="number"
              min="0"
              max="240"
              inputMode="numeric"
              className={fieldClass}
              value={member.commuteMinutes ?? ''}
              onChange={e => set({ commuteMinutes: numOrNull(e.target.value) })}
            />
          </label>
          <label>
            {label(t('onboarding.commuteKm'), t('onboarding.distanceHelp'))}
            <input
              type="number"
              min="0"
              max="300"
              inputMode="decimal"
              className={fieldClass}
              value={member.commuteKm ?? ''}
              onChange={e => set({ commuteKm: numOrNull(e.target.value) })}
            />
          </label>
          <label>
            {label(t('onboarding.activity'), t('onboarding.activityHelp'))}
            {select(
              member.activity,
              v => set({ activity: v as MemberDraft['activity'] }),
              ACTIVITIES.map(v => [v, t(`onboarding.activities.${v}`)]),
            )}
          </label>
          <label>
            {label(t('onboarding.activityStart'), t('onboarding.timeHelp'))}
            <input
              type="time"
              className={fieldClass}
              value={member.activityStart ?? ''}
              onChange={e => set({ activityStart: e.target.value || null })}
            />
          </label>
          <label>
            {label(t('onboarding.activityMinutes'), t('onboarding.minutesActivity'))}
            <input
              type="number"
              min="0"
              max="300"
              inputMode="numeric"
              className={fieldClass}
              value={member.activityMinutes ?? ''}
              onChange={e => set({ activityMinutes: numOrNull(e.target.value) })}
            />
          </label>
          <label>
            {label(t('onboarding.daytime'), t('onboarding.daytimeHelp'))}
            {select(
              member.daytimeIndoors,
              v => set({ daytimeIndoors: v as MemberDraft['daytimeIndoors'] }),
              DAYTIME_PLACES.map(v => [v, t(`onboarding.places.${v}`)]),
            )}
          </label>
        </div>
      )}
    </article>
  )
}
