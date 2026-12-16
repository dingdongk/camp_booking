import { useState } from 'react'
import { useLoaderData, useNavigate } from 'react-router-dom'
import { getFilterOptions, listCampsites } from '../../api/campsites'
import type { SearchParams } from '../../api/campsites'
import { SearchMap } from '../../components/map/CampsiteMap'
import type { CampsiteSummary } from '../../types/models'

function readSearchParams(search: string): SearchParams {
  const query = new URLSearchParams(search)

  return {
    from: query.get('from') || '',
    to: query.get('to') || '',
    guests: Number(query.get('guests') || 4),
    province: query.get('province') || undefined,
    keyword: query.get('keyword') || undefined,
    minPrice: query.has('minPrice') ? Number(query.get('minPrice')) : undefined,
    maxPrice: query.has('maxPrice') ? Number(query.get('maxPrice')) : undefined,
    minRating: query.has('minRating') ? Number(query.get('minRating')) : undefined,
    minCapacity: query.has('minCapacity') ? Number(query.get('minCapacity')) : undefined,
    category: query.get('category') || undefined,
    verification: query.get('verification') || undefined,
    facilities: query.get('facilities')?.split(',').filter(Boolean),
    accessibility: query.get('accessibility')?.split(',').filter(Boolean),
    sort: query.get('sort') || 'rel',
  }
}

export async function loader({ request }: { request: Request }) {
  const url = new URL(request.url)
  const params = readSearchParams(url.search)

  const [points, options] = await Promise.all([
    listCampsites(params),
    getFilterOptions(),
  ])

  return { points, provinces: options.provinces, params }
}

function hasValidCoordinates(p: CampsiteSummary) {
  return Number.isFinite(p.lat)
    && Number.isFinite(p.lng)
    && p.lat >= 8
    && p.lat <= 24
    && p.lng >= 102
    && p.lng <= 110
}

export default function MapPage() {
  const { points, provinces, params } = useLoaderData<typeof loader>()
  const navigate = useNavigate()

  const [selectedId, setSelectedId] = useState<string | null>(points[0]?.id ?? null)
  const [province, setProvince] = useState(params.province || 'all')

  const selected = points.find((p) => p.id === selectedId)
  const mappedPoints = points.filter(hasValidCoordinates)
  const missingCoordinates = points.length - mappedPoints.length

  function changeProvince(value: string) {
    setProvince(value)

    const query = new URLSearchParams(window.location.search)
    if (value === 'all') {
      query.delete('province')
    } else {
      query.set('province', value)
    }

    navigate(`/map?${query.toString()}`)
  }

  function googleMaps(p: CampsiteSummary) {
    return `https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lng}`
  }

  return (
    <div className="wrap">
      <div className="sec">
        <div>
          <h1 style={{ fontSize: 27 }}>Campsite map</h1>
          <p className="mut" style={{ marginTop: 6 }}>
            {points.length} matching campsite{points.length === 1 ? '' : 's'} · {mappedPoints.length} shown on map
          </p>
        </div>

        <div className="row mla" style={{ marginLeft: 'auto' }}>
          <div className="fld" style={{ flex: '0 0 190px' }}>
            <span className="lbl">Region</span>
            <select className="inp" value={province} onChange={(e) => changeProvince(e.target.value)}>
              <option value="all">Anywhere in Vietnam</option>
              {provinces.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
          </div>

          <div className="fld" style={{ flex: '0 0 auto' }}>
            <span className="lbl">View</span>
            <div className="row" style={{ gap: 0 }}>
              <button
                className="btn s"
                style={{ borderRadius: '10px 0 0 10px' }}
                onClick={() => navigate(`/search?${new URLSearchParams(window.location.search).toString()}`)}
              >
                List
              </button>
              <button className="btn p s" style={{ borderRadius: '0 10px 10px 0', borderLeft: 0 }}>
                Map
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="body" style={{ gap: 22, alignItems: 'flex-start' }}>
        <div className="main" style={{ flex: '999 1 560px' }}>
          {mappedPoints.length > 0 ? (
            <SearchMap points={mappedPoints} selected={selectedId} onSelect={setSelectedId} />
          ) : (
            <div className="card empty">
              <h3>No campsites have map coordinates</h3>
              <p className="mut">Try another region or search filter.</p>
            </div>
          )}

          <div className="leg">
            <span><i style={{ background: '#17703F', borderColor: '#17703F' }}></i>Approved</span>
            <span><i style={{ background: '#8F4F12', borderColor: '#8F4F12' }}></i>Pending / rejected</span>
            <span><i style={{ background: '#6B7A72', borderColor: '#6B7A72' }}></i>Not verified</span>
            {missingCoordinates > 0 && (
              <span>{missingCoordinates} matching campsite(s) have no usable map coordinates.</span>
            )}
            <span>Leaflet + OpenStreetMap. Drag to pan and scroll to zoom.</span>
          </div>
        </div>

        <aside style={{ flex: '0 0 330px' }}>
          {selected && (
            <div className="card pad" style={{ marginBottom: 18 }}>
              <h3>{selected.name}</h3>
              <p className="mut" style={{ marginTop: 5 }}>{selected.addr}</p>
              <p className="mut" style={{ marginTop: 5 }}>{selected.prov}</p>
              <h3 style={{ marginTop: 12 }}>
                {selected.price.toLocaleString('vi-VN')} ₫ / night
              </h3>
              <p className="mut" style={{ marginTop: 5 }}>
                Rating: {selected.rating > 0 ? selected.rating.toFixed(1) : 'Not rated'} · {selected.placesLeft} places left
              </p>
              <div className="row" style={{ gap: 8, marginTop: 12 }}>
                <button
                  className="btn p s"
                  style={{ flex: 1 }}
                  onClick={() => navigate(`/campsites/${selected.id}`)}
                >
                  View details
                </button>
                {hasValidCoordinates(selected) && (
                  <a className="btn s" href={googleMaps(selected)} target="_blank" rel="noopener noreferrer">
                    Google Maps
                  </a>
                )}
              </div>
            </div>
          )}

          <div className="card pad">
            <h3>Matching campsites ({points.length})</h3>
            <div className="col" style={{ gap: 10, marginTop: 12 }}>
              {points.map((p) => (
                <button
                  key={p.id}
                  className="card"
                  style={{
                    display: 'flex',
                    gap: 11,
                    padding: 9,
                    textAlign: 'left',
                    cursor: 'pointer',
                    alignItems: 'center',
                    boxShadow: 'none',
                    border: selectedId === p.id ? '2px solid #17703F' : undefined,
                  }}
                  onClick={() => setSelectedId(p.id)}
                >
                  <span
                    className="ph"
                    style={{
                      background: p.hue,
                      width: 58,
                      height: 52,
                      borderRadius: 9,
                      flex: '0 0 58px',
                    }}
                  />
                  <span style={{ minWidth: 0 }}>
                    <span style={{ fontWeight: 600, fontSize: 14, display: 'block' }}>{p.name}</span>
                    <span className="mut" style={{ display: 'block' }}>{p.prov}</span>
                    <span className="mut" style={{ display: 'block' }}>
                      {p.price.toLocaleString('vi-VN')} ₫ / night
                    </span>
                  </span>
                </button>
              ))}
            </div>
          </div>
        </aside>
      </div>
    </div>
  )
}
