import type { Metadata } from 'next'
import type { ReactNode } from 'react'

// The page is a client component, so its title and description live here.
export const metadata: Metadata = {
  title: 'Air budget',
  description: "One member's day as cigarette-equivalents, and a What-If for cleaner choices.",
}

export default function Layout({ children }: { children: ReactNode }) {
  return children
}
