import { calculateRoute } from './routing'
import type { WalkingGraph, WalkingRoute } from './routing'

export function rankNearby(graph: WalkingGraph, originId: string, destinationIds: string[]) {
  const results: { id: string; route: WalkingRoute }[] = []
  for (const id of new Set(destinationIds)) {
    if (id === originId || !graph.snaps[id]) continue
    try {
      const route = calculateRoute(graph, [originId, id])
      results.push({ id, route })
    } catch { /* A disconnected location is not a reachable result. */ }
  }
  return results.sort((a, b) => a.route.metres - b.route.metres || a.id.localeCompare(b.id))
}
