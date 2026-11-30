// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import type { Room } from '../../lib/app-data'
import type { BlockResult } from '../../lib/core/dose'
import {
  clock,
  dayBlocks,
  kindOf,
  preset,
  savedHabits,
  saveHabits,
  type Choices,
} from '../../app/(app)/budget/[memberId]/_lib/scenario'

const choices: Choices = { mode: 'auto', moveOutdoor: false, n95: false, purifiers: {}, windowsClosed: false }
const rooms = [
  { id: 'r1', kind: 'living', purifierCadr: 180 },
  { id: 'r2', kind: 'bedroom', purifierCadr: 100 },
] as Room[]
const block = (activity: string, place: string) => ({ block: { activity, place } }) as unknown as BlockResult

describe('budget scenario helpers', () => {
  beforeEach(() => localStorage.clear())

  it('kindOf maps a block to its timeline colour', () => {
    expect(kindOf(block('sleep', 'home'))).toBe('sleep')
    expect(kindOf(block('rest', 'home'))).toBe('home')
    expect(kindOf(block('work', 'office'))).toBe('work')
    expect(kindOf(block('walk', 'outdoor'))).toBe('outdoor')
    expect(kindOf(block('commute', 'transit'))).toBe('commute')
  })

  it('preset turns a plan action into the switch it maps to', () => {
    expect(preset('commute_metro', choices, rooms).mode).toBe('metro')
    expect(preset('mask_n95_commute', choices, rooms).n95).toBe(true)
    expect(preset('outdoor_to_window', choices, rooms).moveOutdoor).toBe(true)
    expect(preset('windows_closed_peak', choices, rooms).windowsClosed).toBe(true)
    expect(preset('purifier_bedroom_night', choices, rooms).purifiers).toEqual({ r2: true })
    expect(preset('purifier_bedroom_night', choices, rooms.slice(0, 1))).toBe(choices) // no bedroom purifier
    expect(preset(null, choices, rooms)).toBe(choices)
  })

  it('dayBlocks gives each block its kind, fractional hours (a midnight end is 24) and air band', () => {
    const late = { block: { activity: 'sleep', place: 'home', start: '22:30', end: '00:00' }, meanPm25: 20 }
    const [b] = dayBlocks([late as unknown as BlockResult])
    expect(b).toMatchObject({ kind: 'sleep', start: 22.5, end: 24, band: 'good' })
  })

  it('clock formats a fractional hour', () => {
    expect(clock(7.5)).toBe('07:30')
  })

  it('habits round-trip through this browser; bad JSON reads as none', () => {
    saveHabits('m1', { ...choices, n95: true, purifiers: { r2: true } })
    expect(savedHabits('m1')).toEqual({ n95: true, purifiers: { r2: true }, windowsClosed: false })
    localStorage.setItem('hh-habits-m2', '{oops')
    expect(savedHabits('m2')).toEqual({})
  })
})
