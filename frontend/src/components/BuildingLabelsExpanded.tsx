import { Html } from '@react-three/drei'
import { useThree } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import * as THREE from 'three'

export type Marker = {
  id: string
  label: string
  name: string
  latitude: number
  longitude: number
  status: 'approximate' | 'osm_named' | 'unidentified'
  renderHeightMetres: number
  labelLiftMetres?: number
  locationPrecision?: 'area_only' | 'approximate_plan_position'
  nearbyFootprintId?: string | null
}

type Props = {
  mode: '2D' | '3D'
  markers: Marker[]
  selectedId?: string
  onSelect: (marker: Marker) => void
}

// Render Block 1 in the WebGL scene instead of relying on its HTML overlay.
// The camera-facing sprite remains above the roof in both map modes.
function BlockOneMarker({ position, active, approximate, onClick }: {
  position: [number, number, number]
  active: boolean
  approximate: boolean
  onClick: () => void
}) {
  const height = useThree(state => state.size.height)
  const camera = useThree(state => state.camera)
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 128
    canvas.height = 128
    const ctx = canvas.getContext('2d')!
    ctx.clearRect(0, 0, 128, 128)
    ctx.beginPath()
    ctx.roundRect(10, 10, 108, 108, 25)
    ctx.fillStyle = active ? '#2563eb' : approximate ? '#78350f' : '#1e3a5f'
    ctx.fill()
    ctx.strokeStyle = active ? '#bfdbfe' : approximate ? '#fbbf24' : '#93c5fd'
    ctx.lineWidth = 4
    ctx.stroke()
    ctx.fillStyle = '#ffffff'
    ctx.font = '600 57px Arial, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('1', 64, 66)
    const result = new THREE.CanvasTexture(canvas)
    result.colorSpace = THREE.SRGBColorSpace
    return result
  }, [active, approximate])
  useEffect(() => () => texture.dispose(), [texture])

  const pixels = active ? 33 : 29
  const scale = camera instanceof THREE.PerspectiveCamera
    ? 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * pixels / Math.max(height, 1) / camera.zoom
    : camera instanceof THREE.OrthographicCamera
      ? (camera.top - camera.bottom) * pixels / Math.max(height, 1) / camera.zoom
      : 0.04

  return (
    <sprite position={position} scale={[scale, scale, 1]} renderOrder={1000}
      onPointerDown={event => event.stopPropagation()}
      onClick={event => { event.stopPropagation(); onClick() }}>
      <spriteMaterial map={texture} transparent depthTest={false} depthWrite={false}
        sizeAttenuation={false} toneMapped={false} />
    </sprite>
  )
}

export default function BuildingLabels({ mode, markers, selectedId, onSelect }: Props) {
  const labels = markers.filter(marker => /^Block\s+\d+[A-Z]?$/i.test(marker.label.trim()) || marker.id === selectedId)

  return <>
    {labels.map(marker => {
      const active = marker.id === selectedId
      const approximate = marker.status === 'approximate'
      const x = (marker.longitude - 75.7046191) * 111320 * Math.cos(31.2549211 * Math.PI / 180)
      const z = -(marker.latitude - 31.2549211) * 111320
      const y = mode === '3D' ? marker.renderHeightMetres + (marker.labelLiftMetres ?? 5) : 2
      if (marker.id === 'plan-block-1' || marker.label.trim().toLowerCase() === 'block 1') {
        return <BlockOneMarker key={marker.id} position={[x, mode === '3D' ? Math.max(y, marker.renderHeightMetres + 10) : 2, z]}
          active={active} approximate={approximate} onClick={() => onSelect(marker)} />
      }
      return (
        <Html key={marker.id} position={[x, y, z]} center zIndexRange={active ? [150, 110] : [100, 20]}>
          <button
            type="button"
            title={`${marker.label} — ${marker.name} — ${approximate ? 'Approximate location' : 'OSM name; entrance unverified'}`}
            aria-pressed={active}
            onPointerDown={event => event.stopPropagation()}
            onClick={event => { event.stopPropagation(); onSelect(marker) }}
            style={{
              background: active ? '#2563eb' : approximate ? '#78350f' : '#1e3a5f',
              border: `1px solid ${active ? '#bfdbfe' : approximate ? '#fbbf24' : '#93c5fd'}`,
              borderRadius: 6, minWidth: 22, padding: '3px 5px',
              color: '#fff', fontSize: active ? 13 : 11, fontWeight: 600,
              whiteSpace: 'nowrap', boxShadow: active ? '0 0 12px #60a5fa' : '0 2px 5px #0005',
              cursor: 'pointer',
            }}
          >{marker.label.trim().replace(/^Block\s+/i, '')}</button>
        </Html>
      )
    })}
  </>
}
