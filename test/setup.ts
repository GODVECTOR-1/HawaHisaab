import { vi } from 'vitest'

// Route handlers wrap loaders in unstable_cache; tests call the loader directly.
vi.mock('next/cache', () => ({ unstable_cache: <T>(fn: T) => fn }))
