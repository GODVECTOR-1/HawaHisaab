import 'server-only'
import { createHash } from 'node:crypto'
import {
  baseScenario,
  candidateActions,
  evaluate,
  householdActions,
  type ActionRoom,
  type CandidateAction,
} from '../core/actions'
import { sensitivity, toBudget } from '../core/dose'
import { hourRanges, worstHours } from '../core/forecast'
import type { Lang, MemberDraft } from '../core/schemas'
import { bySort, toMember, type HouseholdRow } from '../household-row'
import type { Air } from './air'
import type { PlanInput } from './plan-ai'

// Household rows → the id-free Gemini input (positional keys m1…, r1… in sort order), plus everything lib/core
// computes for the response: candidates with impacts, household tips and budgets (AI.md §1, SCIENCE §2, §6).

export interface PlanMember {
  key: string
  id: string
  member: MemberDraft
  candidates: CandidateAction[]
  budget: { cigToday: number; ugToday: number; twa: number }
}
export interface PlanContext {
  input: PlanInput
  hash: string
  members: PlanMember[]
  household: CandidateAction[]
}

/**
 * Builds the plan context for `date` from the household and today's air (`day` = 24 hourly PM2.5 values).
 * input_hash = sha256 of the id-free input minus the air source and observed time, so identical families share a
 * cached plan for the day while the band holds.
 */
export function buildPlanContext(
  row: HouseholdRow,
  air: Pick<Air, 'air' | 'day'> & { day: number[] },
  lang: Lang,
  date: string,
  nowHour: number,
): PlanContext {
  const rooms: ActionRoom[] = bySort(row.rooms).map((r, i) => ({
    id: `r${i + 1}`,
    name: r.name,
    kind: r.kind,
    areaM2: r.area_m2,
    heightM: r.height_m,
    purifierCadr: r.purifier_cadr,
    windowHabit: r.window_habit,
  }))
  const context = { hourlyOutdoorPm25: air.day, fromHour: nowHour }
  const members: PlanMember[] = bySort(row.members).map((m, i) => {
    const member = toMember(m)
    return {
      key: `m${i + 1}`,
      id: m.id,
      member,
      candidates: candidateActions(member, rooms, context),
      budget: toBudget(evaluate(baseScenario(member), rooms, context)),
    }
  })
  const household = householdActions({ indoorSources: row.indoor_sources, cookingFuel: row.cooking_fuel })
  const brief = (a: CandidateAction) => ({ id: a.id, area: a.area, label: a.label })
  const input: PlanInput = {
    lang,
    today: date,
    air: { band: air.air.now.band, source: air.air.now.source.name, observedAt: air.air.now.source.observedAt },
    cleanWindows: air.air.cleanWindows.map(({ start, end, leastBad }) => ({ start, end, leastBad })),
    worstHours: hourRanges(worstHours(air.day, 4)),
    members: members.map(({ key, member: m, candidates }) => ({
      key,
      nickname: m.nickname,
      ageGroup: m.ageGroup,
      conditions: m.conditions,
      sensitivity: sensitivity(m),
      routine: {
        commute: m.commuteMode,
        commuteStart: m.commuteStart,
        activity: m.activity,
        activityStart: m.activityStart,
        daytime: m.daytimeIndoors,
      },
      candidateActions: candidates.map(brief),
    })),
    householdActions: household.map(brief),
  }
  // The air source's name and hourly observed stamp are labels for Gemini, not inputs (AI.md §1 hash fields): hashing
  // them would split the plan cache every hour and spend a Gemini call per family per hour.
  const hashed = { ...input, air: { band: input.air.band } }
  return { input, hash: createHash('sha256').update(JSON.stringify(hashed)).digest('hex'), members, household }
}
