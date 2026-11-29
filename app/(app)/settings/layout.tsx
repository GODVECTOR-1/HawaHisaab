import type { Metadata } from 'next'
import type { ReactNode } from 'react'

// The page is a client component, so its title and description live here.
export const metadata: Metadata = { title: "Settings", description: "Language, family, home, location and your data." }

export default function Layout({ children }: { children: ReactNode }) {
  return children
}
