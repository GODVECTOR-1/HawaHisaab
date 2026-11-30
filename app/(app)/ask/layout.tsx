import type { Metadata } from 'next'
import type { ReactNode } from 'react'

// The page is a client component, so its title and description live here.
export const metadata: Metadata = {
  title: 'Ask',
  description: "Questions about today's air and your family, answered from live data.",
}

export default function Layout({ children }: { children: ReactNode }) {
  return children
}
