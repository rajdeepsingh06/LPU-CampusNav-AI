import { useState } from 'react'
import { ArrowDown, ArrowUp, ArrowUpDown, MapPin, Plus, Crosshair, X, Footprints } from 'lucide-react'
import { GPS_ID } from '../navigation/gps'
import type { WalkingRoute } from '../navigation/routing'
import type { Marker } from './BuildingLabelsExpanded'

export type JourneyPoint = { key: string; markerId: string }

type PointProps = {
  point: JourneyPoint
  title: string
  markers: Marker[]
  picking: boolean
  score: (marker: Marker, query: string) => number
  onChoose: (key: string, marker: Marker) => void
  onClear: (key: string) => void
  onPick: (key: string) => void
}

function PointInput({ point, title, markers, picking, score, onChoose, onClear, onPick }: PointProps) {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const chosen = markers.find(marker => marker.id === point.markerId)
  const results = markers.filter(marker => marker.id !== GPS_ID).map(marker => ({ marker, rank: query.trim() ? score(marker, query) : 0 }))
    .filter(result => result.rank >= 0)
    .sort((a, b) => a.rank - b.rank || a.marker.label.localeCompare(b.marker.label, undefined, { numeric: true }))
  return <div className="space-y-1">
    <label htmlFor={`journey-${point.key}`} className="text-xs font-semibold opacity-75">{title}</label>
    <div className="flex items-center gap-2 rounded-lg border border-slate-500/40 p-2 focus-within:border-blue-500">
      <MapPin size={16} className={`shrink-0 ${point.key === 'start' ? 'text-blue-500' : point.key === 'end' ? 'text-rose-500' : 'text-amber-500'}`} />
      <input id={`journey-${point.key}`} value={open ? query : chosen ? chosen.label : query}
        onFocus={() => { setQuery(''); setOpen(true) }}
        onChange={event => { setQuery(event.target.value); setOpen(true) }}
        onKeyDown={event => {
          if (event.key === 'Escape') { setOpen(false); setQuery('') }
          if (event.key === 'Enter' && open && results.length) {
            const exact = results.filter(r => r.rank === 0)
            const match = exact.length === 1 ? exact[0] : results.length === 1 ? results[0] : undefined
            if (match) { onChoose(point.key, match.marker); setOpen(false); setQuery('') }
          }
        }}
        placeholder="Search block or place" autoComplete="off" className="min-w-0 flex-1 bg-transparent text-sm outline-none" />
      {chosen && <button type="button" title="Clear location" aria-label={`Clear ${title}`} onClick={() => { onClear(point.key); setQuery(''); setOpen(false) }}><X size={15} /></button>}
      <button type="button" aria-label={`Pick ${title} on map`} title="Pick on map" aria-pressed={picking} className={`rounded p-1 ${picking ? 'bg-blue-600 text-white' : 'text-blue-500 hover:bg-blue-500/10'}`} onClick={() => { setOpen(false); setQuery(''); onPick(point.key) }}><Crosshair size={18} /></button>
    </div>
    {chosen && !open && <p className="truncate pl-1 text-[11px] opacity-70">{chosen.name}</p>}
    {picking && <p className="text-xs text-blue-500">Click a numbered label on the map.</p>}
    {open && !picking && <div className="rounded-lg border border-slate-500/30">
      <div className="flex items-center justify-between px-2 py-1 text-[11px] opacity-70"><span>{results.length} locations</span><button type="button" onClick={() => { setOpen(false); setQuery('') }} className="p-1" aria-label="Close suggestions"><X size={13} /></button></div>
      <div className="max-h-40 overflow-y-auto">
        {!results.length && <p className="p-2 text-xs opacity-70">No matching mapped location.</p>}
        {results.map(({ marker }) => <button key={marker.id} type="button" className="block w-full border-t border-slate-500/10 px-3 py-2 text-left hover:bg-blue-500/10" onClick={() => { onChoose(point.key, marker); setQuery(''); setOpen(false) }}>
          <span className="block text-sm font-medium">{marker.label}</span><span className="block text-[11px] opacity-70">{marker.name}</span>
        </button>)}
      </div>
    </div>}
  </div>
}

type Props = {
  points: JourneyPoint[]
  markers: Marker[]
  pickingKey: string | null
  score: PointProps['score']
  onChoose: PointProps['onChoose']
  onClear: PointProps['onClear']
  onPick: PointProps['onPick']
  onAdd: () => void
  onRemove: (key: string) => void
  onMove: (index: number, direction: -1 | 1) => void
  onReverse: () => void
  onReset: () => void
  onFocus: (marker: Marker) => void
  gpsReady: boolean
  usingGps: boolean
  gpsIssue: string
  onGpsStart: () => void
  graphReady: boolean
  graphError: string
  route: WalkingRoute | null
  routeOptions: WalkingRoute[]
  routeIndex: number
  onSelectRoute: (index: number) => void
  routeError: string
  onCalculate: () => void
  onClearRoute: () => void
  onShowRoute: () => void
}

export default function NavigationPanel({ points, markers, pickingKey, score, onChoose, onClear, onPick, onAdd, onRemove, onMove, onReverse, onReset, onFocus, gpsReady, usingGps, gpsIssue, onGpsStart, graphReady, graphError, route, routeOptions, routeIndex, onSelectRoute, routeError, onCalculate, onClearRoute, onShowRoute }: Props) {
  const selected = points.map(point => markers.find(marker => marker.id === point.markerId))
  const complete = selected.every(Boolean)
  const consecutiveDuplicate = points.some((point, i) => i > 0 && point.markerId && point.markerId === points[i - 1].markerId)
  return <section className="mb-5 space-y-3 rounded-xl border border-slate-500/30 p-3">
    <div className="flex items-center justify-between gap-2"><h3 className="flex items-center gap-2 font-semibold"><Footprints size={17} className="text-blue-500" /> Plan your walk</h3><button type="button" className="text-xs text-blue-500 hover:underline" onClick={onReset}>Reset</button></div>
    {points.map((point, index) => <div key={point.key} className="space-y-1">
      {index > 0 && index < points.length - 1 && <div className="flex items-center justify-end gap-1">
        <button type="button" disabled={index === 1} aria-label={`Move stop ${index} up`} className="rounded p-1 disabled:opacity-25" onClick={() => onMove(index, -1)}><ArrowUp size={14} /></button>
        <button type="button" disabled={index === points.length - 2} aria-label={`Move stop ${index} down`} className="rounded p-1 disabled:opacity-25" onClick={() => onMove(index, 1)}><ArrowDown size={14} /></button>
        <button type="button" aria-label={`Remove stop ${index}`} className="rounded p-1 text-rose-500" onClick={() => onRemove(point.key)}><X size={14} /></button>
      </div>}
      <PointInput key={`${point.key}:${point.markerId}`} point={point} title={index === 0 ? 'Starting location' : index === points.length - 1 ? 'Destination' : `Stop ${index}`} markers={markers} picking={pickingKey === point.key} score={score} onChoose={onChoose} onClear={onClear} onPick={onPick} />
    </div>)}
    <button type="button" disabled={!gpsReady} onClick={onGpsStart} className="flex w-full items-center justify-center gap-2 rounded-lg border border-blue-500/40 p-2 text-xs font-semibold text-blue-500 disabled:opacity-50"><Crosshair size={16}/> Use current location as start</button>
    {!gpsReady && <p className="text-[11px] opacity-75">Enable GPS on the map. {gpsIssue}</p>}
    {usingGps && <p className="text-[11px] text-amber-500">GPS routes use the position at calculation time. Recalculate manually after moving; automatic rerouting is not enabled yet.</p>}
    <div className="flex flex-wrap gap-2">
      <button type="button" onClick={onAdd} className="flex items-center gap-1 rounded-lg border border-blue-500/40 px-2 py-2 text-xs font-medium text-blue-500"><Plus size={15} /> Add stop</button>
      <button type="button" onClick={onReverse} disabled={usingGps} className="disabled:opacity-50 flex items-center gap-1 rounded-lg border border-slate-500/30 px-2 py-2 text-xs"><ArrowUpDown size={15} /> Reverse journey</button>
    </div>
    {consecutiveDuplicate && <p role="alert" className="text-xs text-amber-500">Choose different locations for consecutive stops.</p>}
    {complete && !consecutiveDuplicate && <div className="space-y-2 rounded-lg bg-blue-500/10 p-3">
      <p className="text-sm font-semibold">Journey selected</p>
      <ol className="space-y-1 text-xs">{selected.map((marker, i) => marker && <li key={points[i].key}><button type="button" className="text-left hover:underline" onClick={() => onFocus(marker)}>{i + 1}. {marker.label} — {marker.name}</button></li>)}</ol>
      <button type="button" disabled={!graphReady} onClick={onCalculate} className="w-full rounded-lg bg-blue-600 p-2 text-sm font-semibold text-white disabled:opacity-50">{graphReady ? 'Find walking routes' : 'Waiting for walking network or GPS…'}</button>
      {graphError && <p role="alert" className="text-xs text-red-500">{graphError}</p>}
      {routeError && <p role="alert" className="text-xs text-red-500">{routeError}</p>}
      {routeOptions.length > 0 && <div className="space-y-2">
        <p className="text-xs font-semibold">{routeOptions.length} mapped route{routeOptions.length === 1 ? '' : 's'} found</p>
        {routeOptions.map((option, i) => <button key={i} type="button" aria-pressed={routeIndex === i} onClick={() => onSelectRoute(i)} className={`w-full rounded-lg border p-3 text-left ${routeIndex === i ? 'border-blue-500 bg-blue-500/15' : 'border-slate-500/30 hover:bg-slate-500/10'}`}>
          <span className="block text-sm font-semibold">{i === 0 ? 'Shortest route' : `Alternative ${i}`} {routeIndex === i ? '· Selected' : ''}</span>
          <span className="mt-1 block text-sm">{option.metres >= 1000 ? `${(option.metres/1000).toFixed(2)} km` : `${Math.round(option.metres)} m`} · {Math.max(1,Math.ceil(option.metres/75))} min</span>
          {i > 0 && <span className="block text-[11px] opacity-75">+{Math.round(option.metres-routeOptions[0].metres)} m compared with shortest</span>}
        </button>)}
        {routeOptions.length === 1 && <p className="text-xs opacity-75">No sufficiently different, reasonably short alternative was found on the mapped network.</p>}
        <p className="text-[11px] opacity-75">Select a route to show it in blue on the map.</p>
      </div>}
      {route && <div className="space-y-2 rounded-lg border border-blue-500/40 p-3">
        <p className="font-semibold text-sm">{routeIndex === 0 ? 'Shortest mapped walk' : `Alternative ${routeIndex} — mapped walk`}</p>
        <p className="text-xl font-bold">{route.metres >= 1000 ? `${(route.metres/1000).toFixed(2)} km` : `${Math.round(route.metres)} m`} · {Math.max(1,Math.ceil(route.metres/75))} min</p>
        <p className="text-[11px] opacity-75">Estimated at 4.5 km/h. Excludes walking between paths and actual entrances.</p>
        {route.legs.map((leg,i) => <p key={i} className="text-xs">{selected[i]?.label} → {selected[i+1]?.label}: {Math.round(leg.metres)} m</p>)}
        <p className="text-xs text-amber-500">Approximate endpoints. The route stops on mapped paths, not verified entrances.</p>
        {route.endpoints.map((end,i)=><p key={i} className="text-[11px] opacity-80">{selected[i]?.label}: {Math.round(end.offsetMetres)} m from its approximate marker to the route point.</p>)}
        <div className="flex gap-2"><button type="button" onClick={onShowRoute} className="flex-1 rounded-lg bg-blue-600 p-2 text-xs text-white">Show full route</button><button type="button" onClick={onClearRoute} className="rounded-lg border border-slate-500/40 p-2 text-xs">Clear</button></div>
      </div>}
    </div>}
    <p className="text-[11px] leading-relaxed opacity-65">Preview only: follow campus signs and access rules. GPS is approximate; entrances are not verified.</p>
  </section>
}
