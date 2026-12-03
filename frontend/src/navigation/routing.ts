export type Coordinate = [number, number]
export type WalkingGraph = {
  nodes: Record<string, Coordinate>
  edges: [string, string, number][]
  snaps: Record<string, { node: string; offsetMetres: number }>
}
export type WalkingRoute = {
  legs: { coordinates: Coordinate[]; metres: number }[]
  endpoints: { coordinates: Coordinate; offsetMetres: number; markerId: string }[]
  metres: number
}
export function distance(a: Coordinate, b: Coordinate) {
  return Math.hypot((a[0]-b[0])*111320*Math.cos(31.2549211*Math.PI/180), (a[1]-b[1])*111320)
}
type Path = { nodes: string[]; metres: number }
const edgeKey = (a: string, b: string) => a < b ? `${a}:${b}` : `${b}:${a}`

// A* with optional exclusion of a single undirected mapped edge.
// Alternatives vary one journey leg at a time; no new edges are invented.
export function calculateRouteOptions(graph: WalkingGraph, ids: string[], limit = 3): WalkingRoute[] {
  if (ids.length < 2) throw new Error('Select a start and destination.')
  const adjacency = new Map<string, { to: string; cost: number }[]>()
  for (const [a,b,cost] of graph.edges) {
    if (!adjacency.has(a)) adjacency.set(a, [])
    if (!adjacency.has(b)) adjacency.set(b, [])
    adjacency.get(a)!.push({ to:b,cost }); adjacency.get(b)!.push({ to:a,cost })
  }
  const endpoints = ids.map(markerId => {
    const snap = graph.snaps[markerId]
    if (!snap || !graph.nodes[snap.node]) throw new Error('A selected location has no mapped walking path within 80 m. Choose another location.')
    return { coordinates:graph.nodes[snap.node], offsetMetres:snap.offsetMetres, markerId, node:snap.node }
  })
  function shortest(start:string, goal:string, excluded?:string): Path | null {
    const open = new Set([start]); const g = new Map([[start,0]]); const parent = new Map<string,string>()
    while(open.size) {
      let current = ''; let best = Infinity
      for(const candidate of open) {
        const f = g.get(candidate)! + distance(graph.nodes[candidate], graph.nodes[goal])
        if(f<best) { best=f; current=candidate }
      }
      if(current===goal) {
        const path=[goal]; while(path[0]!==start) path.unshift(parent.get(path[0])!)
        return { nodes:path, metres:g.get(goal)! }
      }
      open.delete(current)
      for(const {to,cost} of adjacency.get(current)??[]) {
        if(excluded && edgeKey(current,to)===excluded) continue
        const tentative=g.get(current)!+cost
        if(tentative < (g.get(to)??Infinity)-1e-8) { g.set(to,tentative); parent.set(to,current); open.add(to) }
      }
    }
    return null
  }
  const base = endpoints.slice(1).map((end,i)=> {
    const path = shortest(endpoints[i].node,end.node)
    if (!path) throw new Error(`No connected mapped walking route for leg ${i+1}.`)
    return path
  })
  function total(paths: Path[]) { return paths.reduce((sum,p)=>sum+p.metres,0) }
  function signature(paths: Path[]) { return JSON.stringify(paths.map(p=>p.nodes)) }
  function edgeSet(paths: Path[]) {
    return new Set(paths.flatMap(p=>p.nodes.slice(1).map((n,i)=>edgeKey(p.nodes[i],n))))
  }
  function different(a: Path[], b: Path[]) {
    const aa=edgeSet(a), bb=edgeSet(b)
    const shared=[...aa].filter(e=>bb.has(e)).length
    const union=aa.size+bb.size-shared
    return union>0 && 1-shared/union >= 0.08
  }
  const candidates: Path[][]=[]
  const seen=new Set([signature(base)])
  const baseline=total(base)
  if(limit>1) base.forEach((path,i)=> {
    for(let j=1;j<path.nodes.length;j++) {
      const alternate=shortest(endpoints[i].node,endpoints[i+1].node,edgeKey(path.nodes[j-1],path.nodes[j]))
      if(!alternate) continue
      const journey=base.map((leg,k)=>k===i?alternate:leg)
      const key=signature(journey)
      if(seen.has(key)) continue
      seen.add(key)
      // Suppress excessive detours and near-identical choices.
      if(total(journey)<=baseline*1.75 && different(journey,base)) candidates.push(journey)
    }
  })
  candidates.sort((a,b)=>total(a)-total(b))
  const selected=[base]
  for(const candidate of candidates) {
    if(selected.length>=limit) break
    if(selected.every(other=>different(candidate,other))) selected.push(candidate)
  }
  return selected.map(paths=>({
    legs:paths.map(p=>({coordinates:p.nodes.map(n=>graph.nodes[n]),metres:p.metres})),
    endpoints,metres:total(paths),
  }))
}
export function calculateRoute(graph: WalkingGraph, ids: string[]): WalkingRoute {
  return calculateRouteOptions(graph, ids, 1)[0]
}
