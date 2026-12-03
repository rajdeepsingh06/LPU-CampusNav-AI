import { useEffect, useMemo, useRef, useState } from 'react'
import { MapPin, Navigation, Search, Sun, Moon, GraduationCap, Utensils, Building2, DoorOpen, Library, CalendarDays, HeartPulse, X, LocateFixed, ChevronDown, ChevronUp, Check, Link2 } from 'lucide-react'
import CampusMap from './components/CampusMap'
import CampusAssistant from './components/CampusAssistant'
import type { AiAction } from './components/CampusAssistant'
import type { Marker } from './components/BuildingLabelsExpanded'
import NavigationPanel from './components/NavigationPanel'
import { calculateRouteOptions } from './navigation/routing'
import { rankNearby } from './navigation/nearby'
import type { WalkingGraph, WalkingRoute } from './navigation/routing'
import { useGps, snapGps, GPS_ID } from './navigation/gps'
import { booleanPointInPolygon, point } from '@turf/turf'
import type { Feature, FeatureCollection, Polygon, MultiPolygon } from 'geojson'
import type { JourneyPoint } from './components/NavigationPanel'
import './campus-ui.css'

const categories = [
  { name: 'Academic Blocks', icon: GraduationCap },
  { name: 'Hostels', icon: Building2 },
  { name: 'Canteens & Mess', icon: Utensils },
  { name: 'University Gates', icon: DoorOpen },
  { name: 'Library', icon: Library },
  { name: 'Events', icon: CalendarDays },
  { name: 'Emergency', icon: HeartPulse },
] as const

type CategoryName = (typeof categories)[number]['name']

// Explicit academic IDs from the campus-plan directory; other categories use
// the existing recorded names. Do not invent missing destinations.
const academicBlocks = new Set([
  '1','3A','3B','8A','8B','8C','14','18','20','25','26','27','28',
  '31','33','34','36','38','55','56','57','58',
])
function categoryMatches(marker: Marker, category: CategoryName) {
  const name = marker.name
  switch (category) {
    case 'Academic Blocks':
      return academicBlocks.has(marker.label.replace(/^Block\s*/i, '')) ||
        /^Lovely Institute/i.test(name)
    case 'Hostels': return /\bhostel\b/i.test(name)
    case 'Canteens & Mess': return /\b(canteen|mess|cafe|cafeteria|food court)\b/i.test(name.normalize('NFKD').replace(/[\u0300-\u036f]/g, ''))
    case 'University Gates': return /\bgate\b/i.test(name)
    case 'Library': return /\blibrary\b/i.test(name)
    case 'Events': return /auditorium|unipolis|seminar hall|event venue/i.test(name)
    // Emergency routes are withheld because medical entrances are unverified.
    case 'Emergency': return false
  }
}

function CategoryDirectory({ markers, loading, error, onSelect, onDestination, selectedId, canRoute }: {
  markers: Marker[]
  loading: boolean
  error: string
  onSelect: (marker: Marker) => void
  onDestination: (marker: Marker) => void
  selectedId: string | undefined
  canRoute: (marker: Marker) => boolean
}) {
  const [openCategory, setOpenCategory] = useState<CategoryName | null>(null)
  const [filter, setFilter] = useState('')
  const externalLink = 'block rounded-lg border border-slate-500/30 px-3 py-2 text-xs font-medium text-blue-500 hover:bg-blue-500/10'
  return (
    <section aria-label="Campus categories">
      <p className="mb-3 mt-4 text-xs font-semibold uppercase tracking-widest opacity-50">Categories</p>
      <div className="space-y-2">
        {categories.map(category => {
          const open = openCategory === category.name
          const entries = markers.filter(marker => categoryMatches(marker, category.name))
            .sort((a,b) => a.label.localeCompare(b.label, undefined, { numeric: true }))
          const visible = entries.filter(marker => !normalize(filter) || normalize(`${marker.label} ${marker.name}`).includes(normalize(filter)))
          return (
            <div key={category.name} className={open ? 'rounded-xl border border-blue-500/30 bg-slate-500/5' : ''}>
              <button type="button" aria-expanded={open} onClick={() => { setOpenCategory(open ? null : category.name); setFilter('') }}
                className={`flex w-full items-center gap-3 rounded-lg p-3 text-left hover:bg-slate-500/10 ${open ? 'bg-blue-500/10' : ''}`}>
                <category.icon size={19} className="shrink-0 text-blue-500" />
                <span className="flex-1 text-sm font-medium">{category.name}</span>
                {entries.length > 0 && <span className="rounded-full bg-slate-500/15 px-2 py-0.5 text-[10px] opacity-80">{entries.length}</span>}
                {open ? <ChevronUp size={16} className="opacity-60" /> : <ChevronDown size={16} className="opacity-60" />}
              </button>
              {open && <div className="space-y-2 px-3 pb-3 pt-2">
                {loading && <p className="text-xs opacity-70">Loading campus directory…</p>}
                {error && <p role="alert" className="text-xs text-red-500">{error}</p>}
                {category.name === 'Emergency' && <>
                  <p className="text-xs opacity-80">For an urgent emergency, call for help rather than relying on approximate campus routes.</p>
                  <a href="tel:112" className="block rounded-lg bg-red-700 px-3 py-3 text-sm font-semibold text-white">Call 112 · Emergency services</a>
                  <a href="tel:+911824501227" className="block rounded-lg border border-red-500/40 p-3 text-sm font-medium">LPU Uni Health Centre <span className="block text-xs opacity-75">24-hour helpline: 01824-501227</span></a>
                  <a className={externalLink} href="https://www.lpu.in/student-services/healthcare.php/" target="_blank" rel="noreferrer">Official healthcare information ↗</a>
                  <a className={externalLink} href="https://www.lpu.in/student-services/security.php/" target="_blank" rel="noreferrer">Campus security information ↗</a>
                  <p className="text-xs text-amber-500">Hospital and security entrances are not verified. Emergency routing is not enabled.</p>
                </>}
                {category.name === 'University Gates' && <>
                  {entries.length === 0 && <div className="rounded-lg border border-slate-500/25 p-3"><p className="text-sm font-semibold">Main Gate</p><p className="mt-1 text-xs opacity-70">Location and gate numbers need verification before navigation.</p></div>}
                  <a className={externalLink} href="https://www.lpu.in/contact-us/contact-us.php/" target="_blank" rel="noreferrer">Official LPU visitor information ↗</a>
                </>}
                {category.name === 'Events' && <>
                  <p className="text-xs opacity-70">Explore known event venues. Live event schedules are not connected yet.</p>
                  <a className={externalLink} href="https://www.lpu.in/campus-life/campus-events.php/" target="_blank" rel="noreferrer">Official campus events ↗</a>
                </>}
                {category.name === 'Canteens & Mess' && <p className="text-xs text-amber-500">Only food locations already named in the campus directory are shown. Mess locations still need verification.</p>}
                {category.name === 'Hostels' && <p className="text-xs opacity-70">Outdoor directions only. Follow campus entry restrictions.</p>}
                {entries.length > 5 && <input value={filter} onChange={e => setFilter(e.target.value)} placeholder="Filter this category" aria-label={`Filter ${category.name}`} className="w-full rounded-lg border border-slate-500/30 bg-transparent px-3 py-2 text-xs outline-none focus:border-blue-500" />}
                {entries.length > 0 && <>
                  <p className="text-[10px] font-medium uppercase tracking-wide opacity-60">{visible.length} mapped locations · approximate</p>
                  {visible.length === 0 && <p className="text-xs opacity-70">No matching locations.</p>}
                  {visible.map(marker => <div key={marker.id} className={`rounded-lg border p-2.5 ${selectedId === marker.id ? 'border-blue-500 bg-blue-500/10' : 'border-slate-500/25'}`}>
                    <button type="button" onClick={() => onSelect(marker)} className="flex w-full items-start gap-2 text-left hover:text-blue-500">
                      <MapPin size={16} className="mt-0.5 shrink-0 text-blue-500" />
                      <span className="min-w-0"><span className="block text-sm font-semibold">{marker.label}</span>{marker.name !== marker.label && <span className="block text-xs opacity-75">{marker.name}</span>}</span>
                    </button>
                    <div className="mt-2 flex gap-2">
                      <button type="button" onClick={() => onSelect(marker)} className="flex-1 rounded-md border border-slate-500/30 px-2 py-1.5 text-[11px] hover:bg-slate-500/10">Show on map</button>
                      <button type="button" disabled={!canRoute(marker)} onClick={() => onDestination(marker)} className="flex-1 rounded-md bg-blue-600 px-2 py-1.5 text-[11px] font-medium text-white disabled:cursor-not-allowed disabled:opacity-40">Directions</button>
                    </div>
                    {!canRoute(marker) && <p className="mt-1 text-[10px] opacity-70">Walking connection not available.</p>}
                  </div>)}
                </>}
                {!loading && !error && entries.length === 0 && category.name !== 'Emergency' && category.name !== 'University Gates' && <p className="text-xs opacity-70">No mapped locations available in this category yet.</p>}
              </div>}
            </div>
          )
        })}
      </div>
    </section>
  )
}

const nearbyCategories = ['Canteens & Mess', 'Library', 'Hostels', 'Academic Blocks', 'Events'] as const

// Keep the location list within the sidebar instead of using the browser's
// native select popup, which can expand to the longest option's width.
function NearbyOriginPicker({ markers, value, gpsReady, onChange }: {
  markers: Marker[]
  value: string
  gpsReady: boolean
  onChange: (id: string) => void
}) {
  const [expanded, setExpanded] = useState(false)
  const [query, setQuery] = useState('')
  const triggerRef = useRef<HTMLButtonElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const selected = markers.find(marker => marker.id === value)
  const results = query.trim()
    ? markers.map(marker => ({ marker, score: searchScore(marker, query) }))
        .filter(result => result.score >= 0)
        .sort((a, b) => a.score - b.score)
        .map(result => result.marker)
    : markers

  useEffect(() => {
    if (!expanded) return
    inputRef.current?.focus({ preventScroll: true })
    function outside(event: PointerEvent) {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) {
        setExpanded(false)
      }
    }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [expanded])

  function choose(id: string) {
    onChange(id)
    setExpanded(false)
    setQuery('')
    triggerRef.current?.focus({ preventScroll: true })
  }

  return <div ref={rootRef} className="min-w-0 w-full" onKeyDown={event => {
    if (event.key === 'Escape' && expanded) {
      event.preventDefault()
      event.stopPropagation()
      setExpanded(false)
      triggerRef.current?.focus({ preventScroll: true })
    }
  }}>
    <p id="nearby-origin-label" className="mb-1.5 text-xs font-semibold">Starting location</p>
    <button ref={triggerRef} type="button" aria-expanded={expanded} aria-controls="nearby-origin-options" aria-labelledby="nearby-origin-label nearby-origin-value"
      onClick={() => { setExpanded(!expanded); setQuery('') }}
      className={`flex w-full min-w-0 items-center gap-2 rounded-lg border px-2.5 py-2 text-left transition-colors ${expanded ? 'border-blue-500 bg-blue-500/5' : 'border-slate-500/30 hover:border-blue-500/60'}`}>
      <MapPin size={16} className="shrink-0 text-blue-500" />
      <span className="min-w-0 flex-1">
        <span id="nearby-origin-value" className="block truncate text-xs font-semibold">{value === GPS_ID ? 'Current location' : selected?.label ?? 'Select starting block'}</span>
        {selected && selected.name !== selected.label && <span title={selected.name} className="mt-0.5 block truncate text-[10px] opacity-65">{selected.name}</span>}
      </span>
      {expanded ? <ChevronUp size={14} className="shrink-0 opacity-60" /> : <ChevronDown size={14} className="shrink-0 opacity-60" />}
    </button>
    {expanded && <div id="nearby-origin-options" className="mt-1.5 min-w-0 overflow-hidden rounded-lg border border-slate-500/30 bg-slate-500/5">
      <div className="flex min-w-0 items-center gap-2 border-b border-slate-500/20 px-2.5 py-2">
        <Search size={14} className="shrink-0 text-blue-500" />
        <input ref={inputRef} value={query} onChange={event => setQuery(event.target.value)}
          onKeyDown={event => { if (event.key === 'Enter' && results.length === 1) { event.preventDefault(); choose(results[0].id) } }}
          placeholder="Block no. or department" aria-label="Search starting blocks" className="w-full min-w-0 bg-transparent text-xs outline-none" />
        {query && <button type="button" aria-label="Clear starting block search" onClick={() => { setQuery(''); inputRef.current?.focus() }}><X size={13} /></button>}
      </div>
      <div className="max-h-44 overflow-y-auto overscroll-contain p-1" role="group" aria-label="Available starting locations">
        {!query.trim() && <button type="button" disabled={!gpsReady} onClick={() => choose(GPS_ID)} aria-pressed={value === GPS_ID}
          className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-xs text-blue-500 hover:bg-blue-500/10 disabled:cursor-not-allowed disabled:opacity-40">
          <LocateFixed size={14} className="shrink-0" /><span className="min-w-0 flex-1">Current location (GPS)</span>{value === GPS_ID && <Check size={13} className="shrink-0" />}
        </button>}
        {results.map(marker => <button key={marker.id} type="button" onClick={() => choose(marker.id)} aria-pressed={value === marker.id}
          className={`flex w-full min-w-0 items-center gap-2 rounded-md px-2 py-1.5 text-left hover:bg-blue-500/10 focus-visible:outline-2 focus-visible:outline-blue-500 ${value === marker.id ? 'bg-blue-500/15' : ''}`}>
          <span className="min-w-0 flex-1"><span className="block truncate text-xs font-semibold">{marker.label}</span>{marker.name !== marker.label && <span title={marker.name} className="block truncate text-[10px] opacity-65">{marker.name}</span>}</span>
          {value === marker.id && <Check size={13} className="shrink-0 text-blue-500" />}
        </button>)}
        {results.length === 0 && <p className="px-2 py-3 text-xs opacity-70">No matching blocks.</p>}
      </div>
      <p className="border-t border-slate-500/20 px-2.5 py-1.5 text-[10px] opacity-60">{results.length} {results.length === 1 ? 'location' : 'locations'} · scroll to explore</p>
    </div>}
  </div>
}

function NearbyFinder({ markers, graph, gpsSnap, gpsIssue, startId, selectedId, onSelect, onDirections }: {
  markers: Marker[]
  graph: WalkingGraph | null
  gpsSnap: WalkingGraph['snaps'][string] | null
  gpsIssue: string
  startId: string
  selectedId?: string
  onSelect: (marker: Marker) => void
  onDirections: (originId: string, marker: Marker) => void
}) {
  const [open, setOpen] = useState(false)
  const [origin, setOrigin] = useState('')
  const [category, setCategory] = useState<(typeof nearbyCategories)[number]>('Canteens & Mess')
  const [showAll, setShowAll] = useState(false)
  const gpsNode = gpsSnap?.node
  const gpsOffset = gpsSnap?.offsetMetres
  const availableOrigins = markers.filter(m => graph?.snaps[m.id])
    .sort((a,b) => a.label.localeCompare(b.label, undefined, { numeric: true }))
  const ranked = useMemo(() => {
    if (!open || !graph || !origin) return []
    if (origin === GPS_ID && (!gpsNode || gpsOffset === undefined)) return []
    const network = origin === GPS_ID && gpsNode && gpsOffset !== undefined
      ? { ...graph, snaps: { ...graph.snaps, [GPS_ID]: {node:gpsNode, offsetMetres:gpsOffset} } }
      : graph
    if (!network.snaps[origin]) return []
    return rankNearby(network, origin, markers.filter(m => categoryMatches(m, category)).map(m => m.id))
      .flatMap(result => {
        const marker = markers.find(m => m.id === result.id)
        return marker ? [{ ...result, marker }] : []
      })
  }, [open, graph, origin, gpsNode, gpsOffset, markers, category])
  const ready = Boolean(graph && origin && (origin === GPS_ID ? gpsSnap : graph.snaps[origin]))
  return <section className="mt-4 rounded-xl border border-blue-500/30" aria-label="Nearby facilities">
    <button type="button" aria-expanded={open} onClick={() => {
      if (!open && !origin) setOrigin(startId && (startId === GPS_ID ? gpsSnap : graph?.snaps[startId]) ? startId : gpsSnap ? GPS_ID : selectedId && graph?.snaps[selectedId] ? selectedId : '')
      setOpen(!open)
    }} className="flex w-full items-center gap-3 rounded-xl bg-blue-500/10 p-3 text-left">
      <LocateFixed size={19} className="shrink-0 text-blue-500" />
      <span className="flex-1 text-sm font-semibold">Nearby facilities</span>
      {open ? <ChevronUp size={16}/> : <ChevronDown size={16}/>}
    </button>
    {open && <div className="space-y-3 p-3">
      <p className="text-xs opacity-75">Find the closest reachable location by mapped walking distance.</p>
      <NearbyOriginPicker markers={availableOrigins} value={origin} gpsReady={Boolean(gpsSnap)} onChange={id => { setOrigin(id); setShowAll(false) }} />
      {!gpsSnap && <p className="text-[10px] opacity-65">GPS: {gpsIssue} You can select a block instead.</p>}
      <div className="min-w-0" role="group" aria-label="Find nearby category">
        <p className="mb-1.5 text-xs font-semibold">Find nearby</p>
        <div className="flex flex-wrap gap-1.5">
          {nearbyCategories.map(c => <button key={c} type="button" aria-pressed={category === c} onClick={() => { setCategory(c); setShowAll(false) }}
            className={`rounded-md border px-2 py-1.5 text-[11px] font-medium transition-colors ${category === c ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-500/30 hover:border-blue-500/60'}`}>
            {c === 'Canteens & Mess' ? 'Food' : c === 'Academic Blocks' ? 'Academic' : c}
          </button>)}
        </div>
      </div>
      {!graph && <p className="text-xs opacity-70">Walking network unavailable or loading.</p>}
      {graph && !origin && <p className="text-xs opacity-70">Choose where you are starting from.</p>}
      {origin === GPS_ID && !gpsSnap && <p role="alert" className="text-xs text-amber-500">Current GPS location is unavailable. Choose a starting block.</p>}
      {ready && ranked.length === 0 && <p className="text-xs text-amber-500">No other reachable mapped locations in this category.</p>}
      {ready && ranked.length > 0 && <>
        <p className="text-xs opacity-70">{ranked.length} reachable mapped location{ranked.length === 1 ? '' : 's'} · nearest first</p>
        {ranked.slice(0, showAll ? ranked.length : 5).map(({marker,route},i) => <div key={marker.id} className="rounded-lg border border-slate-500/30 p-3">
          <div className="flex items-start justify-between gap-2"><div><p className="text-sm font-semibold">{marker.label}</p><p className="text-xs opacity-75">{marker.name}</p></div>{i===0 && <span className="rounded bg-blue-500/15 px-2 py-1 text-[10px] font-semibold text-blue-500">Nearest</span>}</div>
          <p className="mt-2 text-sm font-medium">{route.metres >= 1000 ? `${(route.metres/1000).toFixed(2)} km` : `${Math.round(route.metres)} m`} · {Math.ceil(route.metres/75)} min</p>
          <p className="text-[10px] opacity-70">Mapped path only · 4.5 km/h</p>
          <div className="mt-2 flex gap-2"><button type="button" onClick={()=>onSelect(marker)} className="flex-1 rounded-md border border-slate-500/40 px-2 py-2 text-xs">Show on map</button><button type="button" onClick={()=>onDirections(origin, marker)} className="flex-1 rounded-md bg-blue-600 px-2 py-2 text-xs font-medium text-white">Plan route</button></div>
        </div>)}
        {ranked.length > 5 && <button type="button" onClick={()=>setShowAll(!showAll)} className="w-full rounded-lg border border-slate-500/30 p-2 text-xs text-blue-500">{showAll ? 'Show fewer' : 'Show all locations'}</button>}
      </>}
      <p className="text-[11px] text-amber-500">Only recorded destinations are included. Distances exclude unmapped entrance connections; gate and emergency routing remain unverified.</p>
    </div>}
  </section>
}

function normalize(value: string) {
  return value.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '')
}
function searchScore(marker: Marker, query: string): number {
  const q = normalize(query)
  if (!q) return -1
  const label = normalize(marker.label)
  const number = label.replace(/^block/, '')
  const name = normalize(marker.name)
  const numberQuery = q.replace(/^block/, '')
  if (label === q || number === q || name === q) return 0
  // Numeric input should find exact block or suffixes (e.g. 2A, 2B), not 12 or 21.
  if (/^\d+[a-z]?$/.test(numberQuery)) {
    return /^\d+[a-z]$/.test(number) && number.replace(/[a-z]$/, '') === numberQuery ? 1 : -1
  }
  if (label.startsWith(q) || name.startsWith(q)) return 1
  if (label.includes(q) || name.includes(q)) return 2
  return -1
}

// Share only a public campus destination ID, never the user's GPS or chat.
function destinationLink(id: string) {
  const url = new URL(window.location.pathname, window.location.origin)
  url.searchParams.set('destination', id)
  return url.toString()
}

function ShareDestination({ marker }: { marker: Marker }) {
  const [expanded, setExpanded] = useState(false)
  const [copied, setCopied] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const link = destinationLink(marker.id)
  const localOnly = ['localhost', '127.0.0.1', '[::1]', '0.0.0.0'].includes(window.location.hostname)
  async function copyLink() {
    setExpanded(true)
    setCopied(false)
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable')
      await navigator.clipboard.writeText(link)
      setCopied(true)
    } catch {
      // Keep the link visible for manual copying on insecure origins or if denied.
      requestAnimationFrame(() => { inputRef.current?.focus(); inputRef.current?.select() })
    }
  }
  return <div className="mt-2 space-y-2">
    <button type="button" onClick={copyLink} className="flex w-full items-center justify-center gap-2 rounded-lg border border-blue-500/40 px-3 py-2 text-xs font-semibold text-blue-500 hover:bg-blue-500/10 focus-visible:outline-2 focus-visible:outline-blue-500">
      {copied ? <Check size={15}/> : <Link2 size={15}/>}{copied ? 'Link copied!' : 'Share destination'}
    </button>
    {expanded && <div className="min-w-0 space-y-1 rounded-lg border border-slate-500/25 p-2">
      <input ref={inputRef} aria-label="Destination link" readOnly value={link} onFocus={e => e.currentTarget.select()} className="w-full min-w-0 rounded-md bg-slate-500/10 px-2 py-2 text-xs outline-none focus:ring-1 focus:ring-blue-500" />
      <p role="status" className="text-[11px] opacity-75">{copied ? 'Share this link with someone to open the selected destination.' : 'Select the link and press Ctrl+C to copy manually.'}</p>
      {localOnly && <p className="text-[11px] text-amber-500">Local test link only. Deploy the website before sharing with other devices.</p>}
    </div>}
  </div>
}

export default function App() {
  const [dark, setDark] = useState(true)
  const [mobilePanelOpen, setMobilePanelOpen] = useState(true)
  const [mode, setMode] = useState<'2D' | '3D'>('3D')
  const [selected, setSelected] = useState('')
  const [search, setSearch] = useState('')
  const [markers, setMarkers] = useState<Marker[]>([])
  const [loadError, setLoadError] = useState('')
  const [shareError, setShareError] = useState('')
  const [loading, setLoading] = useState(true)
  const [selectedMarker, setSelectedMarker] = useState<Marker | null>(null)
  const [focusRequest, setFocusRequest] = useState(0)
  const [tab, setTab] = useState<'explore' | 'plan'>('explore')
  const [points, setPoints] = useState<JourneyPoint[]>([{ key: 'start', markerId: '' }, { key: 'end', markerId: '' }])
  const [pickingKey, setPickingKey] = useState<string | null>(null)
  const [plannerVersion, setPlannerVersion] = useState(0)
  const nextStop = useRef(0)
  const sidebarRef = useRef<HTMLElement>(null)
  const [graph, setGraph] = useState<WalkingGraph | null>(null)
  const [graphError, setGraphError] = useState('')
  const [routeResult, setRouteResult] = useState<{ key: string; routes?: WalkingRoute[]; error?: string } | null>(null)
  const [routeIndex, setRouteIndex] = useState(0)
  const [routeFocus, setRouteFocus] = useState(0)
  const gps = useGps()
  const [gpsFocus, setGpsFocus] = useState(0)
  const [boundary, setBoundary] = useState<Feature<Polygon | MultiPolygon> | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    fetch(`${import.meta.env.BASE_URL}data/lpu-campus.geojson`, { signal: controller.signal })
      .then(res => { if (!res.ok) throw new Error('Campus boundary unavailable'); return res.json() as Promise<FeatureCollection> })
      .then(data => {
        const feature = data.features.find((f): f is Feature<Polygon | MultiPolygon> =>
          (f.geometry?.type === 'Polygon' || f.geometry?.type === 'MultiPolygon') && f.properties?.name === 'Lovely Professional University' && f.properties?.amenity === 'university')
        if (feature) setBoundary(feature)
      }).catch(() => { /* Manual routing remains available. */ })
    return () => controller.abort()
  }, [])
  const inCampus = Boolean(gps.fix && boundary && booleanPointInPolygon(point(gps.fix.coordinates), boundary))
  const gpsSnap = gps.fix && graph && inCampus && gps.fix.accuracy <= 50 ? snapGps(graph, gps.fix) : null
  const gpsIssue = !gps.fix ? 'Waiting for a fresh GPS position.' : !boundary ? 'Campus boundary unavailable.' : !inCampus ? 'GPS position is outside the mapped campus.' : gps.fix.accuracy > 50 ? 'GPS accuracy is too low. Try outdoors.' : !graph ? 'Walking network is loading.' : !gpsSnap ? 'No mapped walking node within 50 m.' : ''
  const gpsMarker: Marker = { id: GPS_ID, label: 'Current location', name: gps.fix ? `GPS accuracy: ±${Math.round(gps.fix.accuracy)} m` : 'GPS unavailable', longitude: gps.fix?.coordinates[0] ?? 0, latitude: gps.fix?.coordinates[1] ?? 0, status: 'approximate', renderHeightMetres: 0, locationPrecision: 'area_only' }
  const usingGps = points[0].markerId === GPS_ID
  const plannerMarkers = usingGps ? [...markers, gpsMarker] : markers
  function focusGps() {
    if (!gps.fix || !inCampus) return
    setSelectedMarker(null); setSelected(''); setGpsFocus(n => n+1)
  }
  function useGpsStart() {
    if (!gpsSnap) return
    setPoints(previous => previous.map((p,i) => i === 0 ? { ...p, markerId: GPS_ID } : p))
    setRouteResult(null); setPickingKey(null); setTab('plan'); focusGps()
  }
  function stopGps() {
    gps.stop()
    if (usingGps) {
      setPoints(previous => previous.map((p,i) => i === 0 ? { ...p, markerId: '' } : p))
      setRouteResult(null)
    }
  }
  const journeyKey = JSON.stringify(points.map(p => p.markerId))
  const activeResult = routeResult?.key === journeyKey && (!usingGps || Boolean(gpsSnap)) ? routeResult : null
  const routeOptions = activeResult?.routes ?? []
  const activeRoute = routeOptions[routeIndex] ?? null
  useEffect(() => {
    const controller = new AbortController()
    fetch(`${import.meta.env.BASE_URL}data/lpu-walking-graph.json`, { signal: controller.signal })
      .then(res => { if (!res.ok) throw new Error('Walking graph could not be loaded.'); return res.json() as Promise<WalkingGraph> })
      .then(setGraph)
      .catch((error: Error) => { if (error.name !== 'AbortError') setGraphError(error.message) })
    return () => controller.abort()
  }, [])
  function findRoute() {
    if (!graph) return
    try {
      if (usingGps && !gpsSnap) throw new Error(gpsIssue || 'GPS starting point unavailable.')
      const routingGraph = usingGps && gpsSnap ? { ...graph, snaps: { ...graph.snaps, [GPS_ID]: gpsSnap } } : graph
      const routes = calculateRouteOptions(routingGraph, points.map(p=>p.markerId))
      setRouteIndex(0)
      setRouteResult({ key: journeyKey, routes })
      setSelectedMarker(null)
      setSelected('')
      setRouteFocus(n => n+1)
    } catch (error) {
      setRouteResult({ key: journeyKey, error: error instanceof Error ? error.message : 'Route calculation failed.' })
    }
  }


  useEffect(() => {
    const controller = new AbortController()
    fetch(`${import.meta.env.BASE_URL}data/lpu-building-labels-expanded.json`, { signal: controller.signal })
      .then(response => {
        if (!response.ok) throw new Error('Building labels could not be loaded.')
        return response.json() as Promise<{ markers: Marker[] }>
      })
      .then(data => {
        if (!Array.isArray(data.markers)) throw new Error('Invalid building label file.')
        const directory = data.markers.filter(m => Number.isFinite(m.latitude) && Number.isFinite(m.longitude) && m.status !== 'unidentified')
        setMarkers(directory)
        const destinationId = new URL(window.location.href).searchParams.get('destination')
        if (destinationId) {
          const marker = directory.find(m => m.id === destinationId)
          if (marker) {
            setSelectedMarker(marker)
            setSelected('')
            setPoints([{ key: 'start', markerId: '' }, { key: 'end', markerId: marker.id }])
            setTab('plan')
            setFocusRequest(n => n + 1)
          } else {
            setShareError('This shared destination is not in the current campus directory. Search for a building instead.')
          }
        }
        setLoading(false)
      })
      .catch((error: Error) => {
        if (error.name !== 'AbortError') { setLoadError(error.message); setLoading(false) }
      })
    return () => controller.abort()
  }, [])

  const results = markers.map(marker => ({ marker, score: searchScore(marker, search) }))
    .filter(result => result.score >= 0).sort((a, b) => a.score - b.score || a.marker.label.localeCompare(b.marker.label, undefined, { numeric: true }))
  const hasQuery = Boolean(normalize(search))
  function selectMarker(marker: Marker) {
    if (marker.id === GPS_ID) { focusGps(); return }
    setMobilePanelOpen(true)
    setSelectedMarker(marker)
    setSelected('')
    setSearch('')
    setFocusRequest(previous => previous + 1)
  }
  function applyAiAction(action: AiAction): string {
    if (action.action === 'answer') return ''
    const chosen = action.locationIds.map(id => markers.find(marker => marker.id === id))
    if (!chosen.length || chosen.some(marker => !marker)) return 'No matching campus record. Try manual search.'
    const known = chosen as Marker[]
    if (action.action === 'locate') {
      if (known.length !== 1) return 'Please choose one building.'
      setTab('explore'); setPickingKey(null); setRouteResult(null); selectMarker(known[0])
      return `Map focused: ${known[0].label} — ${known[0].name}. Location is approximate.`
    }
    if (action.action !== 'route') return 'Unsupported action.'
    const ids = known.map(marker => marker.id)
    if (ids.length === 1) {
      setPoints([{key:'start',markerId:''},{key:'end',markerId:ids[0]}]); setPlannerVersion(n=>n+1)
      setRouteResult(null); setPickingKey(null); setTab('plan'); selectMarker(known[0])
      return `Destination selected: ${known[0].label}. Choose a starting location in Plan route, then find walking routes.`
    }
    const newPoints = ids.map((markerId,i) => ({key:i===0?'start':i===ids.length-1?'end':`stop-${++nextStop.current}`,markerId}))
    setMobilePanelOpen(true)
    setPoints(newPoints); setPlannerVersion(n=>n+1); setTab('plan'); setPickingKey(null); setRouteIndex(0)
    const key = JSON.stringify(ids)
    if (!graph) { setRouteResult(null); return 'Journey selected. Walking network is not ready yet; use Find walking routes once loaded.' }
    try {
      const routes = calculateRouteOptions(graph, ids)
      if (!routes.length) throw new Error('No mapped route found.')
      setRouteResult({key,routes}); setSelectedMarker(null); setSelected(''); setRouteFocus(n=>n+1)
      return `Mapped route: ${known.map(m=>m.label).join(' → ')}. ${Math.round(routes[0].metres)} m · about ${Math.ceil(routes[0].metres/75)} min at 4.5 km/h. Entrances are not verified.`
    } catch (error) {
      const message = error instanceof Error ? error.message : 'No mapped route found.'
      setRouteResult({key,error:message}); return `Journey selected, but route unavailable: ${message}`
    }
  }
  function chooseJourneyPoint(key: string, marker: Marker) {
    setPoints(previous => previous.map(point => point.key === key ? { ...point, markerId: marker.id } : point))
    setPickingKey(null)
    setTab('plan')
    selectMarker(marker)
  }
  function handleMapMarker(marker: Marker) {
    if (tab === 'plan' && pickingKey) chooseJourneyPoint(pickingKey, marker)
    else selectMarker(marker)
  }
  function addStop() {
    const key = `stop-${++nextStop.current}`
    setPoints(previous => [...previous.slice(0, -1), { key, markerId: '' }, previous[previous.length - 1]])
  }
  function moveStop(index: number, direction: -1 | 1) {
    setPoints(previous => {
      const next = index + direction
      if (index <= 0 || index >= previous.length - 1 || next <= 0 || next >= previous.length - 1) return previous
      const updated = [...previous]
      ;[updated[index], updated[next]] = [updated[next], updated[index]]
      return updated
    })
  }
  function reverseJourney() {
    if (usingGps) return
    setPickingKey(null)
    setPoints(previous => [
      { key: 'start', markerId: previous[previous.length - 1].markerId },
      ...previous.slice(1, -1).reverse(),
      { key: 'end', markerId: previous[0].markerId },
    ])
  }
  function selectBuilding(name: string) {
    setMobilePanelOpen(true)
    setSelectedMarker(null)
    setSelected(name)
  }
  function clearSelection() {
    setSelectedMarker(null)
    setSelected('')
  }

  return (
    <div data-theme={dark ? 'dark' : 'light'} className={`campus-shell flex h-dvh w-full flex-col ${dark ? 'bg-slate-950 text-white' : 'bg-slate-100 text-slate-900'}`}>
      <header className="campus-header flex shrink-0 items-center justify-between gap-3 border-b">
        <div className="flex min-w-0 items-center gap-3">
          <div className="campus-logo shrink-0 rounded-xl bg-blue-600 p-2.5 text-white"><Navigation size={23} /></div>
          <div className="min-w-0"><h1 className="truncate text-base font-bold tracking-tight sm:text-lg">LPU CampusNav AI</h1><p className="truncate text-[11px] opacity-70 sm:text-xs">Lovely Professional University</p></div>
        </div>
        <div className="flex shrink-0 items-center gap-3">
          <span className="campus-header-status hidden items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium lg:flex"><span className={`h-2 w-2 rounded-full ${graph ? 'bg-emerald-500' : 'bg-amber-500'}`}/>{graph ? 'Walking map ready' : 'Walking map unavailable'}</span>
          <button type="button" onClick={() => setDark(!dark)} className="campus-theme-button rounded-xl border p-2.5" aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'} title={dark ? 'Light mode' : 'Dark mode'}>{dark ? <Sun size={19} /> : <Moon size={19} />}</button>
        </div>
      </header>
      <div className="relative flex min-h-0 flex-1 flex-col md:flex-row">
        <aside ref={sidebarRef} className={`campus-sidebar order-2 w-full shrink-0 overflow-y-auto md:order-1 ${mobilePanelOpen ? 'campus-panel-open' : 'campus-panel-closed'}`}>
          <div className="campus-sidebar-heading flex items-center justify-between gap-2">
            <div className="min-w-0"><p className="hidden text-[10px] font-semibold uppercase tracking-widest text-blue-500 md:block">Campus directory</p><h2 className="text-lg font-bold tracking-tight">{tab === 'plan' ? 'Plan your walk' : 'Explore campus'}</h2></div>
            <button type="button" className="campus-mobile-toggle flex items-center gap-1 rounded-lg border px-2.5 py-2 text-xs font-medium md:hidden" aria-expanded={mobilePanelOpen} aria-controls="campus-sidebar-content" onClick={() => setMobilePanelOpen(v => !v)}>{mobilePanelOpen ? 'Hide' : 'Expand'}{mobilePanelOpen ? <ChevronDown size={15}/> : <ChevronUp size={15}/>}</button>
          </div>
          <div id="campus-sidebar-content" className="campus-sidebar-content">
          {shareError && <div role="alert" className="mb-3 flex items-start gap-2 rounded-lg border border-amber-500/40 p-3 text-xs text-amber-500"><span className="flex-1">{shareError}</span><button type="button" aria-label="Dismiss shared link message" onClick={() => setShareError('')}><X size={15}/></button></div>}
          <div className="campus-tabs mb-4 flex gap-1 rounded-xl bg-slate-500/10 p-1">
            {(['explore', 'plan'] as const).map(view => <button type="button" key={view} aria-pressed={tab === view} onClick={() => { setTab(view); setPickingKey(null) }} className={`flex-1 rounded-lg py-2 text-sm font-medium ${tab === view ? 'bg-blue-600 text-white' : 'opacity-75'}`}>{view === 'explore' ? 'Explore' : 'Plan route'}</button>)}
          </div>
          {tab === 'plan' && loading && <p className="mb-2 text-xs opacity-60">Loading building directory…</p>}
          {tab === 'plan' && loadError && <p role="alert" className="mb-2 text-sm text-red-500">{loadError}</p>}
          {tab === 'plan' && <NavigationPanel key={plannerVersion} points={points} markers={plannerMarkers} pickingKey={pickingKey} score={searchScore}
            gpsReady={Boolean(gpsSnap)} usingGps={usingGps} gpsIssue={gpsIssue} onGpsStart={useGpsStart}
            onChoose={chooseJourneyPoint}
            onClear={key => { setPoints(previous => previous.map(point => point.key === key ? { ...point, markerId: '' } : point)); setPickingKey(null) }}
            onPick={key => setPickingKey(previous => previous === key ? null : key)}
            onAdd={addStop} onRemove={key => { setPoints(previous => previous.filter(point => point.key !== key)); setPickingKey(null) }}
            onMove={moveStop} onReverse={reverseJourney}
            onReset={() => { setRouteResult(null); setPlannerVersion(n => n + 1); setPoints([{ key: 'start', markerId: '' }, { key: 'end', markerId: '' }]); setPickingKey(null); clearSelection() }}
            onFocus={selectMarker} graphReady={Boolean(graph) && (!usingGps || Boolean(gpsSnap))} graphError={graphError} route={activeRoute} routeOptions={routeOptions} routeIndex={routeIndex} onSelectRoute={index => { setRouteIndex(index); setSelectedMarker(null); setSelected(''); setRouteFocus(n => n+1) }} routeError={activeResult?.error ?? ''} onCalculate={findRoute} onClearRoute={() => setRouteResult(null)} onShowRoute={() => { setSelectedMarker(null); setRouteFocus(n=>n+1) }} />}
          {tab === 'explore' && <>
          <form className="campus-search mb-2 flex items-center gap-2 rounded-xl border border-slate-500/30 p-3 focus-within:border-blue-500" onSubmit={event => {
            event.preventDefault()
            const exact = results.filter(result => result.score === 0)
            if (exact.length === 1) selectMarker(exact[0].marker)
            else if (results.length === 1) selectMarker(results[0].marker)
          }}>
            <Search size={18} className="shrink-0 opacity-60" />
            <input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search block or department" aria-label="Search block or department" className="w-full min-w-0 bg-transparent text-sm outline-none" />
            {search && <button type="button" onClick={() => setSearch('')} aria-label="Clear search"><X size={16} /></button>}
          </form>
          {loading && <p className="mb-3 text-xs opacity-60">Loading building directory…</p>}
          {loadError && <p role="alert" className="mb-3 text-sm text-red-500">{loadError}</p>}
          {hasQuery && !loading && !loadError && (
            <div className="mb-5 space-y-1">
              <p className="px-1 py-1 text-xs opacity-60">{results.length} matching locations</p>
              {results.length === 0 && <p className="px-1 py-2 text-sm opacity-70">No mapped location found. Try another block number or department.</p>}
              {results.map(({ marker }) => (
                <button key={marker.id} type="button" onClick={() => selectMarker(marker)} className="flex w-full items-start gap-3 rounded-lg border border-slate-500/20 p-3 text-left hover:border-blue-500 hover:bg-blue-500/10">
                  <MapPin size={19} className="mt-0.5 shrink-0 text-blue-500" />
                  <div className="min-w-0"><p className="text-sm font-semibold">{marker.label}</p><p className="text-xs opacity-70">{marker.name}</p></div>
                </button>
              ))}
            </div>
          )}
          </>}
          {(selectedMarker || selected) && (
            <div className="campus-selected mb-5 mt-4 rounded-xl border border-blue-500/40 p-4">
              <div className="mb-2 flex items-center justify-between"><MapPin className="text-blue-500" size={22} /><button onClick={clearSelection} aria-label="Clear selected building"><X size={18} /></button></div>
              <h3 className="font-semibold">{selectedMarker?.label ?? selected}</h3>
              {selectedMarker && selectedMarker.name !== selectedMarker.label && <p className="mt-1 text-sm opacity-80">{selectedMarker.name}</p>}
              {selectedMarker ? <>
                <p className="mt-2 text-xs text-amber-500">{selectedMarker.status === 'approximate' ? 'Approximate campus-plan location; verify on campus.' : 'OpenStreetMap name; entrance not verified.'}</p>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => chooseJourneyPoint('start', selectedMarker)} className="rounded-lg border border-blue-500/40 p-2 text-xs font-medium text-blue-500">Use as start</button>
                  <button type="button" onClick={() => chooseJourneyPoint('end', selectedMarker)} className="rounded-lg border border-blue-500/40 p-2 text-xs font-medium text-blue-500">Set destination</button>
                </div>
                <button onClick={() => setFocusRequest(n => n + 1)} className="mt-3 w-full rounded-lg bg-blue-600 px-3 py-2 text-sm font-semibold text-white">Focus on map</button>
                <ShareDestination key={selectedMarker.id} marker={selectedMarker} />
              </> : <p className="mt-2 text-xs opacity-60">Selected campus building</p>}
            </div>
          )}
          {tab === 'explore' && <NearbyFinder markers={markers} graph={graph} gpsSnap={gpsSnap} gpsIssue={gpsIssue} startId={points[0].markerId} selectedId={selectedMarker?.id}
            onSelect={marker => { setRouteResult(null); selectMarker(marker) }}
            onDirections={(originId, marker) => {
              if (originId === GPS_ID && !gpsSnap) return
              setPoints([{key:'start', markerId:originId}, {key:'end', markerId:marker.id}]); setRouteResult(null); setPlannerVersion(n=>n+1); setPickingKey(null); setTab('plan'); selectMarker(marker); sidebarRef.current?.scrollTo({top:0})
            }} />}
          {tab === 'explore' && <CategoryDirectory markers={markers} loading={loading} error={loadError}
            selectedId={selectedMarker?.id} onSelect={marker => { setRouteResult(null); selectMarker(marker) }}
            onDestination={marker => { setRouteResult(null); chooseJourneyPoint('end', marker); setPlannerVersion(n => n + 1); sidebarRef.current?.scrollTo({ top: 0 }) }}
            canRoute={marker => Boolean(graph?.snaps[marker.id])} />}
          </div>
        </aside>
        <main className="campus-map-area relative order-1 min-h-0 min-w-0 flex-1 md:order-2">
          <div className="absolute inset-0 z-0 isolate overflow-hidden">
            <CampusMap dark={dark} mode={mode} onSelect={selectBuilding} markers={markers} selectedMarker={selectedMarker} focusRequest={focusRequest} onMarkerSelect={handleMapMarker} route={activeRoute} routeFocus={routeFocus} gpsFix={inCampus ? gps.fix : null} gpsFocus={gpsFocus} />
          </div>
          <div className="campus-view-switch absolute left-4 top-4 z-10 flex rounded-xl bg-slate-900 p-1 text-white shadow-lg">
            {(['2D', '3D'] as const).map(view => <button key={view} onClick={() => setMode(view)} aria-pressed={mode === view} className={`rounded-lg px-4 py-2 text-sm font-semibold ${mode === view ? 'bg-blue-600' : ''}`}>{view}</button>)}
          </div>
          <div className="campus-map-legend absolute right-4 top-4 z-10 rounded-xl bg-slate-900/90 px-3 py-2 text-white shadow-lg">
            <h3 className="text-xs font-bold">LPU block numbers</h3><p className="campus-legend-description mt-1 text-[11px] text-slate-300">Click a number for details.</p><div className="mt-2 space-y-1 text-[10px]"><p className="flex items-center gap-1.5"><span className="h-2 w-2 shrink-0 rounded-full bg-amber-400"/> Approximate location</p><p className="flex items-center gap-1.5"><span className="h-2 w-2 shrink-0 rounded-full bg-blue-400"/> Selected location</p></div>
          </div>
          <div className="campus-gps absolute bottom-10 left-3 z-10 max-w-[165px] md:bottom-12 md:max-w-[220px] space-y-2 rounded-xl bg-slate-900/95 p-3 text-white shadow-xl">
            <div className="flex items-center gap-2 text-xs font-semibold"><LocateFixed size={16} className="text-blue-400"/> Live location</div>
            {!gps.tracking ? <button type="button" onClick={gps.start} className="w-full rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold">Enable GPS</button> : <>
              <p className="text-xs text-slate-300">{gps.fix ? `Accuracy ±${Math.round(gps.fix.accuracy)} m` : 'Waiting for location…'}</p>
              {gpsIssue && <p className="text-xs text-amber-300">{gpsIssue}</p>}
              <div className="flex gap-2"><button type="button" disabled={!gps.fix || !inCampus} onClick={focusGps} className="rounded bg-blue-600 px-2 py-1 text-xs disabled:opacity-50">Locate me</button><button type="button" onClick={stopGps} className="rounded border border-slate-500 px-2 py-1 text-xs">Stop GPS</button></div>
            </>}
            {gps.error && <p role="alert" className="text-xs text-amber-300">{gps.error}</p>}
          </div>
          {tab === 'plan' && pickingKey && <div className="pointer-events-none absolute left-1/2 top-24 z-10 -translate-x-1/2 rounded-lg bg-blue-700 px-3 py-2 text-center text-xs font-semibold text-white shadow-lg">Select a numbered building on the map</div>}
          <CampusAssistant startId={usingGps ? '' : points[0].markerId} selectedId={selectedMarker?.id ?? ''} onAction={applyAiAction} />
          <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer" className="absolute bottom-2 right-3 rounded bg-slate-900/80 px-2 py-1 text-[10px] text-white">© OpenStreetMap contributors</a>
        </main>
      </div>
    </div>
  )
}
