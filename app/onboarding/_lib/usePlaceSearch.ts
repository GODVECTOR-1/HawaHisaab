import { useEffect, useRef, type Dispatch } from 'react'
import { api } from '@/lib/api'
import type { Action } from './state'

/** City search: one /api/places call 300 ms after typing stops; a newer query cancels the older one. */
export function usePlaceSearch(dispatch: Dispatch<Action>) {
  const timer = useRef<number | null>(null)
  const pending = useRef<AbortController | null>(null)
  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current)
      pending.current?.abort()
    },
    [],
  )
  return (query: string) => {
    dispatch({ type: 'query', query })
    if (timer.current !== null) window.clearTimeout(timer.current)
    pending.current?.abort()
    const normalized = query.trim().slice(0, 64)
    if (normalized.length < 2) {
      dispatch({ type: 'results', search: [] })
      return
    }
    dispatch({ type: 'searching' })
    timer.current = window.setTimeout(() => {
      const controller = new AbortController()
      pending.current = controller
      void api
        .places(normalized, controller.signal)
        .then(result => {
          if (pending.current === controller) dispatch({ type: 'results', search: result.places })
        })
        .catch(() => {
          if (!controller.signal.aborted) dispatch({ type: 'results', search: [] })
        })
    }, 300)
  }
}
