import { useEffect, useRef, useState } from 'react'
import { distance } from './routing'
import type { Coordinate, WalkingGraph } from './routing'

export const GPS_ID = '__current_location__'
export type GpsFix = { coordinates: Coordinate; accuracy: number; timestamp: number }

export function snapGps(graph: WalkingGraph, fix: GpsFix) {
  let node = '', offsetMetres = Infinity
  // Only consider actual nodes belonging to mapped walking edges.
  const connected = new Set(graph.edges.flatMap(([a,b]) => [a,b]))
  for (const id of connected) {
    const coordinates = graph.nodes[id]
    if (!coordinates) continue
    const d = distance(fix.coordinates, coordinates)
    if (d < offsetMetres) { node = id; offsetMetres = d }
  }
  return node && offsetMetres <= 50 ? { node, offsetMetres } : null
}

export function useGps() {
  const [fix, setFix] = useState<GpsFix | null>(null)
  const [tracking, setTracking] = useState(false)
  const [error, setError] = useState('')
  const watch = useRef<number | null>(null)
  const generation = useRef(0)
  function stop() {
    generation.current++
    if (watch.current !== null) navigator.geolocation.clearWatch(watch.current)
    watch.current = null
    setTracking(false)
    setFix(null)
    setError('')
  }
  function start() {
    if (watch.current !== null) return
    setError('')
    setFix(null)
    if (!window.isSecureContext || !navigator.geolocation) {
      setError('Location needs a supported browser and HTTPS or localhost.'); return
    }
    setTracking(true)
    const token = ++generation.current
    watch.current = navigator.geolocation.watchPosition(position => {
      if (generation.current !== token) return
      const { longitude, latitude, accuracy } = position.coords
      if (![longitude, latitude, accuracy].every(Number.isFinite) || accuracy < 0) return
      setFix({ coordinates: [longitude, latitude], accuracy, timestamp: position.timestamp })
      setError('')
    }, err => {
      if (generation.current !== token) return
      setFix(null)
      setError(err.code === 1 ? 'Location permission denied. Allow location or choose a starting block manually.' : err.code === 2 ? 'Location unavailable. Try outdoors or choose a block manually.' : 'Location timed out. Waiting for another fix; manual selection is available.')
      if (err.code === 1) {
        if (watch.current !== null) navigator.geolocation.clearWatch(watch.current)
        watch.current = null
        setTracking(false)
      }
    }, { enableHighAccuracy: true, maximumAge: 3000, timeout: 15000 })
  }
  useEffect(() => () => {
    generation.current++
    if (watch.current !== null) navigator.geolocation.clearWatch(watch.current)
    watch.current = null
  }, [])
  // A stale position must not be offered as a fresh GPS starting point.
  useEffect(() => {
    if (!fix) return
    const timer = window.setTimeout(() => {
      setFix(current => current === fix ? null : current)
    }, Math.max(0, 30000 - (Date.now() - fix.timestamp)))
    return () => window.clearTimeout(timer)
  }, [fix])
  return { fix, tracking, error, start, stop }
}
