import { vi } from 'vitest'

// Route handlers wrap loaders in unstable_cache; tests call the loader directly.
vi.mock('next/cache', () => ({ unstable_cache: <T>(fn: T) => fn }))

// lib/server files import 'server-only', whose default export throws outside a React Server bundle.
vi.mock('server-only', () => ({}))
