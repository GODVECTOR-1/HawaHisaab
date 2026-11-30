import type { Metadata } from 'next'
import type { ReactNode } from 'react'

// The page is a client component, so its title and description live here.
export const metadata: Metadata = {
  title: 'Room Coach',
  description: 'Indoor PM2.5 per room, when it gets safe, and when to air it.',
}

export default function Layout({ children }: { children: ReactNode }) {
  return children
}
