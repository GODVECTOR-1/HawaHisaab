// @vitest-environment jsdom
import { fireEvent, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { BreathRing } from '@/components/hh/BreathRing'
import { HourStrip } from '@/components/hh/HourStrip'
import { ImpactChip } from '@/components/hh/ImpactChip'
import { PlanStatusChip } from '@/components/hh/PlanStatusChip'
import { WeatherLine } from '@/components/hh/WeatherLine'
import type { FallbackReason, Impact } from '@/lib/core/schemas'
import { renderIn } from './render'

const impact = (over: Partial<Impact> = {}): Impact => ({
  deltaCig: -0.6,
  deltaPct: -12,
  deltaUg: -90,
  exposureQuantified: true,
  co2Mode: 'none',
  deltaCo2g: null,
  co2Direction: null,
  ...over,
})

describe('BreathRing', () => {
  it('shows cigarettes to one decimal, and the WHO multiple in the fallback mode', () => {
    const { rerender } = renderIn(
      <BreathRing value={2.34} mode="cigarettes" max={4} label="Riya" interactive={false} />,
    )
    expect(screen.getByText('2.3')).toBeTruthy()
    expect(screen.getByText('cigarettes today')).toBeTruthy()
    rerender(<BreathRing value={3.5} mode="who" max={4} label="Riya" interactive={false} />)
    expect(screen.getByText('× WHO daily guideline')).toBeTruthy()
    expect(screen.queryByText('cigarettes today')).toBeNull()
  })

  it('shows a dash, never 0, when there is no value', () => {
    renderIn(<BreathRing value={null} mode="cigarettes" max={4} label="Riya" interactive={false} />)
    expect(screen.getByText('—')).toBeTruthy()
  })
})

describe('ImpactChip', () => {
  it("co2Mode 'number': the grams", () => {
    renderIn(<ImpactChip impact={impact({ co2Mode: 'number', deltaCo2g: -420 })} />)
    expect(screen.getByText('−0.6 cigarettes · −12%')).toBeTruthy()
    expect(screen.getByText('−420 g CO₂')).toBeTruthy()
  })

  it("co2Mode 'qualitative': lower or higher, labelled an estimate", () => {
    const { rerender } = renderIn(<ImpactChip impact={impact({ co2Mode: 'qualitative', co2Direction: 'lower' })} />)
    expect(screen.getByText('Lower CO₂ (estimate)')).toBeTruthy()
    rerender(<ImpactChip impact={impact({ co2Mode: 'qualitative', co2Direction: 'higher' })} />)
    expect(screen.getByText('Higher CO₂ (estimate)')).toBeTruthy()
  })

  it("co2Mode 'none': no CO₂ chip; an unquantified action says so", () => {
    const { container, rerender } = renderIn(<ImpactChip impact={impact()} />)
    expect(container.textContent).not.toContain('CO₂')
    rerender(<ImpactChip impact={impact({ exposureQuantified: false, deltaCig: null, deltaPct: null })} />)
    expect(screen.getByText('Not quantified')).toBeTruthy()
  })
})

describe('HourStrip', () => {
  it('has a table fallback with every hour for screen readers', () => {
    const points = [
      { time: '14:00', pm25: 96, band: 'poor' as const },
      { time: '15:00', pm25: 99, band: 'poor' as const },
      { time: '16:00', pm25: 112, band: 'poor' as const },
    ]
    renderIn(<HourStrip points={points} windows={[{ start: 0, end: 2, leastBad: true }]} now={0} />)
    const rows = screen.getAllByRole('row')
    expect(rows).toHaveLength(4) // header + 3 hours
    expect(rows[1]?.textContent).toContain('14:00')
    expect(rows[1]?.textContent).toContain('96')
    expect(screen.getByRole('table').querySelector('caption')?.textContent).toBe('Hourly PM2.5 forecast · model')
  })
})

describe('PlanStatusChip', () => {
  const reasons: FallbackReason[] = [
    'timeout',
    'upstream',
    'upstream_busy',
    'unavailable',
    'invalid_output',
    'safety',
    'limit',
    'cap',
  ]
  it.each(reasons)('Retry with AI only for timeout, upstream and invalid_output: %s', reason => {
    const onRetry = vi.fn()
    renderIn(
      <PlanStatusChip generatedBy="rules" fallbackReason={reason} aiAvailable pending={false} onRetry={onRetry} />,
    )
    const retry = screen.queryByRole('button', { name: /Retry with AI/ })
    expect(Boolean(retry)).toBe(['timeout', 'upstream', 'invalid_output'].includes(reason))
    if (retry) {
      fireEvent.click(retry)
      expect(onRetry).toHaveBeenCalledOnce()
    }
  })

  it('no Retry when AI is unavailable; disabled while pending; busy copy for the limits', () => {
    const { rerender } = renderIn(
      <PlanStatusChip
        generatedBy="rules"
        fallbackReason="timeout"
        aiAvailable={false}
        pending={false}
        onRetry={() => {}}
      />,
    )
    expect(screen.queryByRole('button')).toBeNull()
    rerender(<PlanStatusChip generatedBy="rules" fallbackReason="timeout" aiAvailable pending onRetry={() => {}} />)
    expect((screen.getByRole('button') as HTMLButtonElement).disabled).toBe(true)
    rerender(<PlanStatusChip generatedBy="rules" fallbackReason="cap" aiAvailable pending={false} />)
    expect(screen.getByText('AI is busy, try later')).toBeTruthy()
  })
})

describe('WeatherLine', () => {
  it('renders nothing when weather is null', () => {
    const { container } = renderIn(<WeatherLine weather={null} />)
    expect(container.textContent).toBe('')
  })

  it('shows temperature, humidity and wind when present', () => {
    renderIn(
      <WeatherLine
        weather={{
          temperature: 22,
          humidity: 63,
          wind: 2,
          direction: 'SW',
          source: 'Open-Meteo',
          condition: 'clear',
          isDay: true,
        }}
      />,
    )
    expect(screen.getByText('22°C')).toBeTruthy()
    expect(screen.getByText('Humidity 63%')).toBeTruthy()
    expect(screen.getByText('Wind 2 km/h SW')).toBeTruthy()
  })
})
