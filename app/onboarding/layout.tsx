import type { Metadata } from 'next'
import type { ReactNode } from 'react'

// The page is a client component, so its title and description live here.
export const metadata: Metadata = {
  title: 'Set up your family',
  description: 'Add your place, your family and your home in three steps; no sign-up.',
}

export default function Layout({ children }: { children: ReactNode }) {
  return children
}
