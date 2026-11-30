import type { Metadata } from 'next'
import type { ReactNode } from 'react'

// The page is a client component, so its title and description live here.
export const metadata: Metadata = {
  title: 'Family plan',
  description: 'A morning, afternoon and evening plan for each member, with the computed impact of every move.',
}

export default function Layout({ children }: { children: ReactNode }) {
  return children
}
