import { useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useThree } from '@react-three/fiber'
import { OrbitControls, Line, Html }  from '@react-three/drei'
import * as THREE from 'three'
import * as turf from '@turf/turf'
import type { FeatureCollection, Feature, Polygon, MultiPolygon, Position } from 'geojson'
import BuildingLabels from './BuildingLabelsExpanded'
import type { GpsFix } from '../navigation/gps'
import type { WalkingRoute } from '../navigation/routing'
import type { Marker } from './BuildingLabelsExpanded'

const CENTER_LAT = 31.2549211
const CENTER_LON = 75.7046191
const INITIAL_TARGET: [number, number, number] = [0, 0, 0]

function project(coordinates: Position): [number, number] {
  return [
    (coordinates[0] - CENTER_LON) * 111320 * Math.cos(CENTER_LAT * Math.PI / 180),
    (coordinates[1] - CENTER_LAT) * 111320,
  ]
}
function createShape(rings: Position[][]) {
  const shape = new THREE.Shape()
  rings[0].forEach((coordinate, index) => {
    const [x, y] = project(coordinate)
    if (index === 0) shape.moveTo(x, y)
    else shape.lineTo(x, y)
  })
  shape.closePath()
  for (const ring of rings.slice(1)) {
    const hole = new THREE.Path()
    ring.forEach((coordinate, index) => {
      const [x, y] = project(coordinate)
      if (index === 0) hole.moveTo(x, y)
      else hole.lineTo(x, y)
    })
    hole.closePath()
    shape.holes.push(hole)
  }
  return shape
}
function isPolygon(feature: Feature): feature is Feature<Polygon | MultiPolygon> {
  return feature.geometry?.type === 'Polygon' || feature.geometry?.type === 'MultiPolygon'
}
function getShapes(feature: Feature<Polygon | MultiPolygon>) {
  return feature.geometry.type === 'Polygon'
    ? [createShape(feature.geometry.coordinates)]
    : feature.geometry.coordinates.map(createShape)
}

// Decorative repeating facade: dimensions are approximate, not surveyed windows.
function createFacadeTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 256
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#b99279'
  ctx.fillRect(0, 0, 256, 256)
  const bricks = ['#a65039', '#a95741', '#95452f', '#b36147', '#a34b36']
  for (let row = 0; row < 14; row++) {
    for (let col = -1; col < 5; col++) {
      const x = col * 64 + (row % 2) * 32
      ctx.fillStyle = bricks[((row * 7 + col + 5) % 5 + 5) % 5]
      ctx.fillRect(x + 1, row * 18 + 1, 62, 16)
    }
  }
  // One stylized window per repeating facade tile.
  ctx.fillStyle = '#d5bba0'
  ctx.fillRect(70, 48, 116, 152)
  ctx.fillStyle = '#493d37'
  ctx.fillRect(77, 55, 102, 138)
  ctx.fillStyle = '#7899ac'
  ctx.fillRect(82, 60, 92, 128)
  ctx.fillStyle = '#a9c2ce'
  ctx.fillRect(82, 60, 92, 26)
  ctx.fillStyle = '#485f71'
  ctx.fillRect(125, 60, 5, 128)
  ctx.fillRect(82, 123, 92, 5)
  ctx.fillStyle = '#d5bba0'
  ctx.fillRect(65, 194, 126, 8)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  // ExtrudeGeometry wall UVs use world units; each tile spans about 4 x 3.5 m.
  texture.repeat.set(1 / 4, 1 / 3.5)
  texture.anisotropy = 4
  return texture
}

type RoadSegment = { points: [number, number, number][]; width: number; kind: 'walk' | 'road' }

function roadWidth(highway: string) {
  if (['footway', 'path', 'steps'].includes(highway)) return 2.2
  if (highway === 'pedestrian') return 4
  if (['service', 'living_street'].includes(highway)) return 4.5
  if (['primary', 'secondary', 'tertiary'].includes(highway)) return 8
  return 5.5
}

// Ground-space ribbons (metres, not screen pixels) stay proportionate while zooming.
// Rounded segment ends fill visual gaps at turns; these are display geometry only.
function roadGeometry(segments: RoadSegment[], extra = 0) {
  const vertices: number[] = []
  function triangle(a: number[], b: number[], c: number[]) { vertices.push(...a, ...b, ...c) }
  for (const segment of segments) {
    const [a, b] = segment.points
    const dx = b[0] - a[0], dz = b[2] - a[2]
    const length = Math.hypot(dx, dz)
    if (length < 0.001) continue
    const r = (segment.width + extra) / 2
    const nx = -dz / length * r, nz = dx / length * r
    const y = 0
    const p = [a[0] + nx, y, a[2] + nz], q = [a[0] - nx, y, a[2] - nz]
    const t = [b[0] + nx, y, b[2] + nz], u = [b[0] - nx, y, b[2] - nz]
    triangle(p, q, t); triangle(q, u, t)
    for (const end of [a, b]) {
      for (let i = 0; i < 8; i++) {
        const angle = i * Math.PI / 4, next = (i + 1) * Math.PI / 4
        triangle([end[0], y, end[2]], [end[0] + Math.cos(angle) * r, y, end[2] + Math.sin(angle) * r], [end[0] + Math.cos(next) * r, y, end[2] + Math.sin(next) * r])
      }
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
  return geometry
}

function RoadSurface({ segments, dark }: { segments: RoadSegment[]; dark: boolean }) {
  const geometries = useMemo(() => {
    const roads = segments.filter(segment => segment.kind === 'road')
    const walks = segments.filter(segment => segment.kind === 'walk')
    return [roadGeometry(roads, 1.4), roadGeometry(roads), roadGeometry(walks, 0.6), roadGeometry(walks)]
  }, [segments])
  useEffect(() => () => geometries.forEach(geometry => geometry.dispose()), [geometries])
  const colors = dark ? ['#b0a99b', '#747b83', '#736e60', '#c6b99d'] : ['#d5cbb9', '#858b92', '#aaa18e', '#e2d4b9']
  return <group>{geometries.map((geometry, index) => (
    <mesh key={index} geometry={geometry} position={[0, 0.12 + index * 0.025, 0]}>
      <meshBasicMaterial color={colors[index]} side={THREE.DoubleSide} />
    </mesh>
  ))}</group>
}

function FacadeBuildings({ buildings, mode, highlightedId, onSelect }: {
  buildings: { id: string; name: string; levels: number; shapes: THREE.Shape[] }[]
  mode: '2D' | '3D'; highlightedId?: string | null; onSelect: (name: string) => void
}) {
  const texture = useMemo(createFacadeTexture, [])
  useEffect(() => () => texture.dispose(), [texture])
  return <group>{buildings.map(building => {
    const height = mode === '3D' ? building.levels * 3.5 : 0.5
    const active = building.id === highlightedId
    return building.shapes.map((shape, part) => (
      <mesh key={`${building.id}-${part}`} rotation={[-Math.PI / 2, 0, 0]} onClick={event => {
        event.stopPropagation()
        onSelect(building.name)
      }}>
        <extrudeGeometry args={[shape, { depth: height, bevelEnabled: false }]} />
        <meshStandardMaterial attach="material-0" color={active ? '#60a5fa' : '#d4c2a7'} roughness={0.95} />
        <meshStandardMaterial attach="material-1" color={active ? '#2563eb' : mode === '3D' ? '#ffffff' : '#a44f39'} map={!active && mode === '3D' ? texture : null} roughness={0.88} />
      </mesh>
    ))
  })}</group>
}

type LandscapeKind = 'park' | 'sport' | 'water' | 'parking' | 'plaza'
function landscapeKind(feature: Feature): LandscapeKind | null {
  const p = feature.properties ?? {}
  if (p.natural === 'water' || p.water) return 'water'
  if (p.leisure === 'pitch') return 'sport'
  if (p.leisure === 'park' || p.landuse === 'grass' || p.natural === 'grassland') return 'park'
  if (p.amenity === 'parking') return 'parking'
  if (p.highway === 'pedestrian') return 'plaza'
  return null
}

function CampusTrees({ points, mode, dark }: { points: [number, number][]; mode: '2D' | '3D'; dark: boolean }) {
  // Only tree points present in the source map. No invented tree locations.
  return <group>{points.map(([x, y], index) => (
    <group key={index} position={[x, 0, -y]}>
      {mode === '3D' ? <>
        <mesh position={[0, 1.6, 0]}>
          <cylinderGeometry args={[0.35, 0.5, 3.2, 6]} />
          <meshStandardMaterial color="#75563c" />
        </mesh>
        <mesh position={[0, 4.8, 0]} scale={[1, 1.2, 1]}>
          <icosahedronGeometry args={[2.8, 1]} />
          <meshStandardMaterial color={dark ? '#537d49' : '#709b54'} flatShading />
        </mesh>
      </> : <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.38, 0]}>
        <circleGeometry args={[2.8, 10]} />
        <meshBasicMaterial color={dark ? '#537d49' : '#709b54'} />
      </mesh>}
    </group>
  ))}</group>
}

// Focus only when the user selects a search result or map label.
// Keeps the current viewing angle and existing OrbitControls settings.
function CameraFocus({ marker, request }: { marker: Marker | null; request: number }) {
  const camera = useThree(state => state.camera)
  const controls = useThree(state => state.controls) as unknown as { target: THREE.Vector3; update: () => void } | null
  useEffect(() => {
    if (!marker || !controls) return
    const [x, y] = project([marker.longitude, marker.latitude])
    const target = new THREE.Vector3(x, 0, -y)
    const direction = camera.position.clone().sub(controls.target)
    if (direction.lengthSq() < 0.001) direction.set(0, 1, 1)
    const distance = Math.max(150, marker.renderHeightMetres * 5)
    direction.normalize().multiplyScalar(distance)
    controls.target.copy(target)
    camera.position.copy(target).add(direction)
    controls.update()
  }, [camera, controls, marker, request])
  return null
}

function RouteLayer({ route }: { route: WalkingRoute }) {
  return <group>
    {route.legs.map((leg,i) => {
      const positions = leg.coordinates.map(c => { const [x,y] = project(c); return [x,0.8,-y] as [number,number,number] })
      if (positions.length < 2) return null
      return <group key={i}><Line points={positions} color="#ffffff" lineWidth={8} /><Line points={positions.map(([x,y,z])=>[x,y+0.15,z] as [number,number,number])} color="#2563eb" lineWidth={5} /></group>
    })}
    {route.endpoints.map((end,i)=>{ const [x,y]=project(end.coordinates); return <mesh key={i} position={[x,1.2,-y]} rotation={[-Math.PI/2,0,0]}><circleGeometry args={[3.5,24]} /><meshBasicMaterial color={i===0?'#22c55e':i===route.endpoints.length-1?'#ef4444':'#f59e0b'} side={THREE.DoubleSide} /></mesh> })}
  </group>
}
function RouteFocus({ route, request, mode }: { route: WalkingRoute | null; request:number; mode:'2D'|'3D' }) {
  const camera=useThree(state=>state.camera)
  const controls=useThree(state=>state.controls) as unknown as { target:THREE.Vector3; update:()=>void } | null
  useEffect(()=>{
    if(!route||!controls) return
    const points=route.legs.flatMap(l=>l.coordinates).map(c=>{const [x,y]=project(c);return new THREE.Vector3(x,0,-y)})
    if(!points.length) return
    const box=new THREE.Box3().setFromPoints(points); const center=box.getCenter(new THREE.Vector3()); const extent=box.getSize(new THREE.Vector3()).length()
    const direction=mode==='2D'?new THREE.Vector3(0,1,0.001):camera.position.clone().sub(controls.target).normalize()
    const aspect=(camera as THREE.PerspectiveCamera).aspect || 1
    const distance=Math.min(4800,Math.max(150,extent*1.65/Math.min(1,aspect)))
    controls.target.copy(center); camera.position.copy(center).addScaledVector(direction,distance); controls.update()
  },[route,request,mode,camera,controls])
  return null
}

function GpsLayer({ fix, request }: { fix: GpsFix | null; request: number }) {
  const camera = useThree(state => state.camera)
  const controls = useThree(state => state.controls) as unknown as { target: THREE.Vector3; update: () => void } | null
  const lastRequest = useRef(request)
  useEffect(() => {
    if (!fix || !controls || request === 0 || lastRequest.current === request) return
    lastRequest.current = request
    const [x,y] = project(fix.coordinates)
    const target = new THREE.Vector3(x,0,-y)
    const direction = camera.position.clone().sub(controls.target)
    if (direction.lengthSq() < 0.001) direction.set(0,1,1)
    controls.target.copy(target)
    camera.position.copy(target).add(direction.normalize().multiplyScalar(180))
    controls.update()
  }, [fix, request, camera, controls])
  if (!fix) return null
  const [x,y] = project(fix.coordinates)
  const radius = Math.max(1, Math.min(150,fix.accuracy))
  return <group position={[x,1.5,-y]}>
    {fix.accuracy <= 150 && <mesh rotation={[-Math.PI/2,0,0]}><circleGeometry args={[radius,48]}/><meshBasicMaterial color="#3b82f6" transparent opacity={0.22} depthWrite={false} side={THREE.DoubleSide}/></mesh>}
    <Html center zIndexRange={[180,160]} style={{pointerEvents:'none'}}>
      <div title={`GPS accuracy ±${Math.round(fix.accuracy)} m`} style={{width:18,height:18,border:'3px solid white',borderRadius:'50%',background:'#2563eb',boxShadow:'0 0 0 5px #3b82f655,0 2px 8px #0008'}} />
    </Html>
  </group>
}

type MapProps = {
  dark: boolean
  mode: '2D' | '3D'
  onSelect: (name: string) => void
  markers: Marker[]
  selectedMarker: Marker | null
  focusRequest: number
  onMarkerSelect: (marker: Marker) => void
  route: WalkingRoute | null
  routeFocus: number
  gpsFix: GpsFix | null
  gpsFocus: number
}

export default function CampusMap({ dark, mode, onSelect, markers, selectedMarker, focusRequest, onMarkerSelect, route, routeFocus, gpsFix, gpsFocus }: MapProps) {
  const [data, setData] = useState<FeatureCollection | null>(null)
  const [error, setError] = useState('')
  const cameraSettings = useMemo(() => ({
    position: (mode === '3D' ? [1000, 1500, 1700] : [0, 2400, 0.01]) as [number, number, number],
    fov: 48, near: 1, far: 12000,
  }), [mode])
  useEffect(() => {
    const controller = new AbortController()
    fetch(`${import.meta.env.BASE_URL}data/lpu-campus.geojson`, { signal: controller.signal })
      .then(response => {
        if (!response.ok) throw new Error('Campus data could not be loaded.')
        return response.json() as Promise<FeatureCollection>
      })
      .then(setData)
      .catch(err => { if (err.name !== 'AbortError') setError(err.message) })
    return () => controller.abort()
  }, [])

  const campus = useMemo(() => {
    if (!data) return null
    const boundary = data.features.filter(isPolygon).find(feature =>
      feature.properties?.name === 'Lovely Professional University' && feature.properties?.amenity === 'university')
    if (!boundary) return null
    const buildings = data.features.filter(isPolygon).filter(feature => feature.properties?.building)
      .filter(feature => turf.booleanPointInPolygon(turf.centerOfMass(feature), boundary))
      .map((feature, index) => ({
        id: String(feature.id ?? feature.properties?.['@id'] ?? index),
        name: String(feature.properties?.name ?? `Unnamed building (${feature.properties?.['@id'] ?? index})`),
        levels: Number(feature.properties?.['building:levels']) || 3,
        shapes: getShapes(feature),
      }))
    const roads: RoadSegment[] = data.features.flatMap(feature => {
      if (feature.geometry?.type !== 'LineString' || !feature.properties?.highway) return []
      const coordinates = feature.geometry.coordinates
      return coordinates.slice(1).flatMap((end, index) => {
        const start = coordinates[index]
        const middle = turf.point([(start[0] + end[0]) / 2, (start[1] + end[1]) / 2])
        if (!turf.booleanPointInPolygon(middle, boundary)) return []
        return [{
          points: [start, end].map(coordinate => {
            const [x, y] = project(coordinate)
            return [x, 0.2, -y] as [number, number, number]
          }),
          width: roadWidth(String(feature.properties?.highway)),
          kind: (['footway', 'path', 'pedestrian', 'steps'].includes(feature.properties?.highway) ? 'walk' : 'road') as RoadSegment['kind'],
        }]
      })
    })
    const landscapes = data.features.filter(isPolygon).flatMap(feature => {
      const kind = landscapeKind(feature)
      if (!kind || !turf.booleanPointInPolygon(turf.centerOfMass(feature), boundary)) return []
      return [{ id: String(feature.id ?? feature.properties?.['@id']), kind, shapes: getShapes(feature) }]
    })
    const trees = data.features.flatMap(feature => {
      if (feature.geometry?.type !== 'Point' || feature.properties?.natural !== 'tree') return []
      if (!turf.booleanPointInPolygon(turf.point(feature.geometry.coordinates), boundary)) return []
      return [project(feature.geometry.coordinates)]
    })
    return { ground: getShapes(boundary), buildings, roads, landscapes, trees }
  }, [data])

  if (error) return <div className="p-8 text-red-400">{error}</div>
  if (!data) return <div className="grid h-full place-items-center">Loading LPU campus...</div>
  if (!campus) return <div className="p-8">Campus boundary not found.</div>

  // A plan label can share a footprint with other blocks. Area-only entries
  // highlight their marker, never an uncertain building footprint.
  const highlightedId = selectedMarker?.locationPrecision === 'area_only'
    ? undefined
    : selectedMarker?.nearbyFootprintId ?? (selectedMarker?.status === 'osm_named' ? selectedMarker.id : undefined)

  return (
    <Canvas key={mode} dpr={[1, 1.5]} camera={cameraSettings}>
      <color attach="background" args={[dark ? '#182526' : '#dce6d5']} />
      <ambientLight intensity={1.1} />
      <hemisphereLight args={['#e9f1ff', '#817465', 0.65]} />
      <directionalLight position={[500, 1000, 500]} intensity={1.4} />
      <OrbitControls
        makeDefault
        enableDamping
        enableRotate={mode === '3D'}
        enablePan
        // Keep the orbit target on the campus ground plane while dragging.
        screenSpacePanning={false}
        mouseButtons={{
          LEFT: THREE.MOUSE.PAN,
          MIDDLE: THREE.MOUSE.DOLLY,
          RIGHT: THREE.MOUSE.ROTATE,
        }}
        minDistance={50}
        maxDistance={5000}
        // Polar angle is measured from world-up; stay above the horizon.
        maxPolarAngle={Math.PI / 2.15}
        target={INITIAL_TARGET}
      />
      <RouteFocus route={route} request={routeFocus} mode={mode} />
      <CameraFocus marker={selectedMarker} request={focusRequest} />
      <GpsLayer fix={gpsFix} request={gpsFocus} />
      {campus.ground.map((shape, index) => (
        <mesh key={index} rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.2, 0]}>
          <shapeGeometry args={[shape]} />
          <meshStandardMaterial color={dark ? '#405c42' : '#92ae76'} side={THREE.DoubleSide} />
        </mesh>
      ))}
      {campus.landscapes.map(area => {
        const colors = dark
          ? { park: '#53784a', sport: '#4d865b', water: '#326e88', parking: '#777b7b', plaza: '#a89a80' }
          : { park: '#a0bc78', sport: '#78a870', water: '#6caec5', parking: '#a6a9a6', plaza: '#d6c4a9' }
        const layer = { park: 0.02, parking: 0.04, sport: 0.06, water: 0.08, plaza: 0.10 }
        return area.shapes.map((shape, index) => (
          <mesh key={`${area.id}-${index}`} rotation={[-Math.PI / 2, 0, 0]} position={[0, layer[area.kind], 0]}>
            <shapeGeometry args={[shape]} />
            <meshBasicMaterial color={colors[area.kind]} side={THREE.DoubleSide} />
          </mesh>
        ))
      })}
      <RoadSurface segments={campus.roads} dark={dark} />
      <FacadeBuildings buildings={campus.buildings} mode={mode} highlightedId={highlightedId} onSelect={onSelect} />
      {route && <RouteLayer route={route} />}
      <CampusTrees points={campus.trees} mode={mode} dark={dark} />
      <BuildingLabels mode={mode} markers={markers} selectedId={selectedMarker?.id} onSelect={onMarkerSelect} />
    </Canvas>
  )
}
