// @vitest-environment jsdom
import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import type { AnchorHTMLAttributes, ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AirResponse } from '@/lib/core/schemas'
import { renderIn, stubMatchMedia } from './render'

// Page-level flows with the app data and the Next router mocked; the components themselves are real.

const nav = vi.hoisted(() => ({
  replace: vi.fn(),
  push: vi.fn(),
  prefetch: vi.fn(),
  params: { memberId: 'm1' },
  pathname: '/today',
}))
vi.mock('next/navigation', () => ({
  useRouter: () => nav,
  useParams: () => nav.params,
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => nav.pathname,
  notFound: () => {
    throw new Error('notFound')
  },
}))
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { children: ReactNode }) => (
    <a href={String(href)} {...rest}>
      {children}
    </a>
  ),
}))
vi.mock('next/image', () => ({ default: (props: Record<string, unknown>) => <span data-image={String(props.src)} /> }))
vi.mock('next/dynamic', () => ({ default: () => () => null }))
vi.mock('@/components/hh/JellyRadio', () => ({ default: () => null }))
vi.mock('@/lib/supabase/client', () => ({
  supabase: () => ({ from: () => ({ update: () => ({ eq: async () => ({ error: null }) }) }) }),
}))
const edit = vi.hoisted(() => ({ deleteHousehold: vi.fn() }))
vi.mock('@/lib/household-edit', () => edit)

const DAY = [
  215, 222, 228, 224, 210, 196, 188, 199, 207, 192, 170, 148, 126, 108, 96, 99, 112, 134, 162, 189, 206, 218, 226, 220,
]
const source = {
  kind: 'cpcb_station' as const,
  name: 'CPCB · Anand Vihar',
  distanceKm: 0.5,
  observedAt: '2026-11-29T11:00:00+05:30',
  stale: false,
}
const air: AirResponse = {
  location: { lat: 28.65, lon: 77.32, label: 'Delhi' },
  now: { aqi: 312, band: 'very_poor', dominant: 'pm25', pm25: 137, source },
  outlook: [],
  cleanWindows: [],
  weather: null,
  today: DAY,
  updatedAt: '2026-11-29T12:30:00+05:30',
}
const household = {
  id: 'h1',
  lat: 28.65,
  lon: 77.32,
  placeLabel: 'Delhi',
  lang: 'en' as const,
  cookingFuel: 'lpg_png' as const,
  indoorSources: [],
  members: [
    {
      id: 'm1',
      nickname: 'Riya',
      avatar: '👩',
      ageGroup: '18_59' as const,
      conditions: [],
      commuteMode: 'auto' as const,
      commuteStart: '08:30',
      commuteMinutes: 45,
      commuteKm: 8,
      activity: 'none' as const,
      activityStart: null,
      activityMinutes: null,
      daytimeIndoors: 'office' as const,
    },
  ],
  rooms: [
    {
      id: 'r1',
      name: 'Bedroom',
      kind: 'bedroom' as const,
      areaM2: 12,
      heightM: 2.8,
      purifierCadr: 180,
      windowHabit: 'mostly_closed' as const,
    },
  ],
}
vi.mock('@/lib/app-data', () => ({
  useAppData: () => ({ household, air, plan: null, reloadHousehold: vi.fn() }),
  memberOf: (h: typeof household | null, id: string) => h?.members.find(m => m.id === id),
}))

beforeEach(() => {
  stubMatchMedia()
  vi.clearAllMocks()
})

describe('What-If (Budget)', () => {
  it('announces the new estimate in an aria-live region when a choice changes', async () => {
    const { default: BudgetPage } = await import('@/app/(app)/budget/[memberId]/page')
    renderIn(<BudgetPage />)
    const live = screen.getByText(/^Today’s estimate:/)
    expect(live.getAttribute('aria-live')).toBe('polite')
    const before = live.textContent
    fireEvent.click(screen.getByRole('radio', { name: 'Metro' }))
    expect(live.textContent).not.toBe(before)
    const [, to = '', from = ''] =
      /estimate: (\d+(?:\.\d+)?) cigarettes, was (\d+(?:\.\d+)?)/.exec(live.textContent ?? '') ?? []
    expect(Number(to)).toBeLessThan(Number(from))
  })
})

describe('Delete my data (Settings)', () => {
  it('asks to confirm, deletes the household, then goes to Welcome with the toast', async () => {
    edit.deleteHousehold.mockResolvedValue(undefined)
    const { default: SettingsPage } = await import('@/app/(app)/settings/page')
    renderIn(<SettingsPage />)
    fireEvent.click(screen.getByRole('button', { name: 'Delete my data' }))
    expect(screen.getByRole('alertdialog', { name: 'Delete your household data?' })).toBeTruthy()
    expect(edit.deleteHousehold).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Delete data' }))
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith('/?toast=data-deleted'))
    expect(edit.deleteHousehold).toHaveBeenCalledWith('h1')
  })

  it('keeps the dialog open with the error when the delete fails', async () => {
    edit.deleteHousehold.mockRejectedValue(new Error('offline'))
    const { default: SettingsPage } = await import('@/app/(app)/settings/page')
    renderIn(<SettingsPage />)
    fireEvent.click(screen.getByRole('button', { name: 'Delete my data' }))
    fireEvent.click(screen.getByRole('button', { name: 'Delete data' }))
    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(screen.getByRole('alertdialog')).toBeTruthy()
    expect(nav.replace).not.toHaveBeenCalled()
  })
})

describe('Share (app header)', () => {
  async function shell() {
    const { AppShell } = await import('@/components/app/AppShell')
    renderIn(
      <AppShell>
        <p>page</p>
      </AppShell>,
    )
    return screen.getAllByRole('button', { name: 'Share' })[0] as HTMLElement
  }

  it('no share sheet and no clipboard → a copy-by-hand dialog with the text', async () => {
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true })
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true })
    const button = await shell()
    await act(async () => fireEvent.click(button))
    const dialog = await screen.findByRole('dialog', { name: 'Copy to share' })
    expect((dialog.querySelector('textarea') as HTMLTextAreaElement).value).toMatch(/AQI 312.*CPCB · Anand Vihar/)
  })

  it('clipboard available → copied with a toast; a cancelled share sheet does nothing', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true })
    const button = await shell()
    await act(async () => fireEvent.click(button))
    expect(writeText).toHaveBeenCalledOnce()
    expect(screen.getByRole('status').textContent).toMatch(/Copied/)

    writeText.mockClear()
    Object.defineProperty(navigator, 'share', {
      value: vi.fn().mockRejectedValue(new DOMException('cancelled', 'AbortError')),
      configurable: true,
    })
    await act(async () => fireEvent.click(button))
    expect(writeText).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})
