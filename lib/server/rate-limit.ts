import 'server-only'

// Per-IP limit for withRoute: a fixed 1 h window per route, per function instance (best effort; API.md).
const WINDOW_MS = 3_600_000
const MAX_KEYS = 10_000
const windows = new Map<string, { count: number; resetAt: number }>()

/** Rate-limit key: the IP, or the /64 prefix for IPv6 (one subscriber usually holds a whole /64). */
export function ipKey(ip: string | undefined): string {
  if (!ip) return 'local'
  if (!ip.includes(':')) return ip
  if (ip.includes('.')) return ip.slice(ip.lastIndexOf(':') + 1) // IPv4-mapped IPv6
  const [head = '', tail] = ip.split('::')
  const left = head ? head.split(':') : []
  const right = tail ? tail.split(':') : []
  const groups =
    tail === undefined ? left : [...left, ...Array<string>(8 - left.length - right.length).fill('0'), ...right]
  const prefix = groups.slice(0, 4).map(g => (parseInt(g, 16) || 0).toString(16))
  return `${prefix.join(':')}::/64`
}

/** Counts one request; returns the seconds until the window resets when over the limit, else 0. */
export function overLimit(key: string, perHour: number, now: number): number {
  let entry = windows.get(key)
  if (!entry || entry.resetAt <= now) {
    windows.delete(key)
    if (windows.size >= MAX_KEYS) prune(now)
    entry = { count: 0, resetAt: now + WINDOW_MS }
    windows.set(key, entry)
  }
  entry.count += 1
  return entry.count > perHour ? Math.ceil((entry.resetAt - now) / 1000) : 0
}

/** Drops expired windows; if still full, the oldest ones (a Map iterates in insertion order). */
function prune(now: number): void {
  for (const [key, entry] of windows) if (entry.resetAt <= now) windows.delete(key)
  for (const key of windows.keys()) {
    if (windows.size < MAX_KEYS) break
    windows.delete(key)
  }
}
