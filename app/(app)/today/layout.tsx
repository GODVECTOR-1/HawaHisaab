import type { Metadata } from 'next'
import type { ReactNode } from 'react'

// The page is a client component, so its title and description live here.
export const metadata: Metadata = {
  title: 'Today',
  description: "Today's air where you live, each member's best move, and the cleaner hours ahead.",
}

export default function Layout({ children }: { children: ReactNode }) {
  return children
}
