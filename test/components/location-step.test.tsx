// @vitest-environment jsdom
import { fireEvent, screen } from '@testing-library/react'
import { createRef } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { LocationStep } from '@/app/onboarding/_components/LocationStep'
import { blankMember, blankRoom, type State } from '@/app/onboarding/_lib/state'
import { exampleFamily } from '@/lib/example-family'
import { renderIn } from './render'

const places = [
  { name: 'Pune', admin1: 'Maharashtra', lat: 18.5, lon: 73.9 },
  { name: 'Punjab', admin1: undefined, lat: 31.1, lon: 75.3 },
] as State['search']
const state: State = {
  step: 0,
  draft: { ...exampleFamily, members: [blankMember()], rooms: [blankRoom()] } as State['draft'],
  query: 'Pun',
  search: places,
  searching: false,
  busy: false,
  error: '',
  locationMessage: '',
  expanded: null,
}

function setup() {
  const selectPlace = vi.fn()
  const updateQuery = vi.fn()
  renderIn(
    <LocationStep
      state={state}
      searchRef={createRef()}
      sampleState={null}
      updateQuery={updateQuery}
      selectPlace={selectPlace}
      locate={() => {}}
    />,
  )
  return { input: screen.getByRole('combobox'), selectPlace, updateQuery }
}

describe('LocationStep city search (combobox keys)', () => {
  it('arrows move the highlight (wrapping) and Enter picks it', () => {
    const { input, selectPlace } = setup()
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    expect(input.getAttribute('aria-activedescendant')).toBe('place-0')
    expect(screen.getAllByRole('option')[0]?.getAttribute('aria-selected')).toBe('true')
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    fireEvent.keyDown(input, { key: 'ArrowDown' }) // wraps back to the first
    fireEvent.keyDown(input, { key: 'ArrowUp' }) // and up wraps to the last
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(selectPlace).toHaveBeenCalledWith(places[1])
  })

  it('Enter with nothing highlighted does nothing; Escape clears the search', () => {
    const { input, selectPlace, updateQuery } = setup()
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(selectPlace).not.toHaveBeenCalled()
    fireEvent.keyDown(input, { key: 'Escape' })
    expect(updateQuery).toHaveBeenCalledWith('')
  })
})
