const ADOPTED_LOCAL_ORDERS_KEY = 'pagesOfYou.adoptedLocalOrders'

function readMap(): Record<string, string> {
  try {
    const raw = sessionStorage.getItem(ADOPTED_LOCAL_ORDERS_KEY)
    if (!raw) {
      return {}
    }
    const parsed = JSON.parse(raw) as unknown
    if (!parsed || typeof parsed !== 'object') {
      return {}
    }
    return parsed as Record<string, string>
  } catch {
    return {}
  }
}

/** Remembers which server order a guest `local-*` draft became, so returning to the old
 * address (browser Back from the profile) opens the same journal instead of a lost draft. */
export function rememberAdoptedLocalOrder(localId: string, serverId: string): void {
  try {
    const map = readMap()
    map[localId] = serverId
    sessionStorage.setItem(ADOPTED_LOCAL_ORDERS_KEY, JSON.stringify(map))
  } catch {
    // sessionStorage can be blocked. The order itself is already on the server.
  }
}

export function readAdoptedServerId(localId: string): string | null {
  const serverId = readMap()[localId]
  return typeof serverId === 'string' && serverId.trim() ? serverId : null
}
