// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { usePlaceSearch } from '../../app/onboarding/_lib/usePlaceSearch'

const places = vi.hoisted(() => vi.fn())
vi.mock('../../lib/api', () => ({ api: { places } }))

beforeEach(() => vi.useFakeTimers())
afterEach(() => {
  vi.useRealTimers()
  places.mockReset()
})

describe('usePlaceSearch', () => {
  it('waits 300 ms after typing stops, then calls /api/places once with the trimmed query', async () => {
    places.mockResolvedValue({ places: [{ name: 'Pune' }] })
    const dispatch = vi.fn()
    const { result } = renderHook(() => usePlaceSearch(dispatch))
    act(() => result.current(' Pu'))
    act(() => result.current(' Pun '))
    expect(dispatch).toHaveBeenCalledWith({ type: 'searching' })
    await act(() => vi.advanceTimersByTimeAsync(300))
    expect(places).toHaveBeenCalledTimes(1)
    expect(places.mock.calls[0]?.[0]).toBe('Pun')
    expect(dispatch).toHaveBeenLastCalledWith({ type: 'results', search: [{ name: 'Pune' }] })
  })

  it('under 2 letters clears the results without a call; a failed call shows no places', async () => {
    places.mockRejectedValue(new Error('offline'))
    const dispatch = vi.fn()
    const { result } = renderHook(() => usePlaceSearch(dispatch))
    act(() => result.current('P'))
    expect(dispatch).toHaveBeenLastCalledWith({ type: 'results', search: [] })
    expect(places).not.toHaveBeenCalled()
    act(() => result.current('Pune'))
    await act(() => vi.advanceTimersByTimeAsync(300))
    expect(dispatch).toHaveBeenLastCalledWith({ type: 'results', search: [] })
  })

  it('unmounting cancels a pending search', async () => {
    const dispatch = vi.fn()
    const { result, unmount } = renderHook(() => usePlaceSearch(dispatch))
    act(() => result.current('Pune'))
    unmount()
    await vi.advanceTimersByTimeAsync(300)
    expect(places).not.toHaveBeenCalled()
  })
})
