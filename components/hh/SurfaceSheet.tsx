import type { ReactNode } from 'react'
export function SurfaceSheet({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={`relative z-10 mx-auto w-full glass rounded-t-[var(--radius-sheet)] px-5 pb-[max(2rem,env(safe-area-inset-bottom))] pt-8 text-ink sm:px-8 lg:px-12 ${className}`}
    >
      {children}
    </div>
  )
}
export function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="py-6 sm:py-8">
      <div className="mb-5 flex min-h-11 items-center justify-between gap-3">
        <h2 className="text-lg font-extrabold tracking-tight sm:text-xl">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  )
}
