import { describe, expect, it } from 'vitest'
import { keyTarget, stepFrom } from '@/components/hh/JellyRadio'

// The tab bar's keyboard rules: four items, the third disabled.
const items = [{}, {}, { disabled: true }, {}]

describe('JellyRadio keys', () => {
  it('arrows step over a disabled item and wrap at both ends', () => {
    expect(keyTarget('ArrowRight', 1, items)).toBe(3)
    expect(keyTarget('ArrowDown', 3, items)).toBe(0)
    expect(keyTarget('ArrowLeft', 0, items)).toBe(3)
    expect(keyTarget('ArrowUp', 3, items)).toBe(1)
  })

  it('Home and End jump to the first and last enabled item; Space and Enter select the focused one', () => {
    expect(keyTarget('Home', 3, items)).toBe(0)
    expect(keyTarget('End', 0, items)).toBe(3)
    expect(keyTarget(' ', 1, items)).toBe(1)
    expect(keyTarget('Enter', 1, items)).toBe(1)
    expect(keyTarget('a', 1, items)).toBeNull()
  })

  it('stays put when every other item is disabled', () => {
    expect(stepFrom([{}, { disabled: true }], 0, 1)).toBe(0)
  })
})
