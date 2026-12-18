import { lazy, Suspense } from 'react'

const LocationMap = lazy(() => import('./LocationMap.jsx'))

export default function LocationMapView(props) {
  return <Suspense fallback={<div className={`ridesharex-map ridesharex-map-loading ${props.className || ''}`} role="status">Loading map…</div>}><LocationMap {...props} /></Suspense>
}
