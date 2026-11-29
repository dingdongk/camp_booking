import { useState } from 'react'
import { useLoaderData, useNavigate, type LoaderFunctionArgs } from 'react-router-dom'
import { ApiError } from '../../api/client'
import { getCampsiteForm, listOwnerCampsites, saveCampsite, type CampsitePhotoInput } from '../../api/owner'
import { SiteMap } from '../../components/map/CampsiteMap'
import { VerBadge, ListingBadge } from '../../components/ui/Badges'
import { useFeedback } from '../../components/ui/Feedback'
import { vnd } from '../../utils/format'

export async function loader({ params }: LoaderFunctionArgs) {
  const [form, owned] = await Promise.all([getCampsiteForm(params.id), params.id ? Promise.resolve(null) : listOwnerCampsites()])
  return { ...form, hasExistingCampsite: !params.id && (owned?.sites.length ?? 0) > 0 }
}

const PHOTO_HUES = ['#2F5D3A', '#3E6B4F', '#6B5A38', '#2B4A5E']
const DOC_STATUS: Record<string, [string, string]> = { approved: ['bg ok', 'Approved'], pending: ['bg wa', 'Pending'], rejected: ['bg er', 'Rejected'] }
const MAX_PHOTO_BYTES = 5 * 1024 * 1024

/** A photo picked in this form, before it is ever sent to the backend: either an untouched
 * existing one (`path`/`url` already real) or a freshly-chosen local file (preview only, no
 * upload happens until Save — see save() below). */
type PhotoState = { isCover: boolean; sortOrder: number } & (
  | { kind: 'existing'; path: string; url: string }
  | { kind: 'pending'; file: File; previewUrl: string }
)

function photoKey(p: PhotoState): string {
  return p.kind === 'existing' ? p.path : p.previewUrl
}

/** Mirrors the backend's sniffMime() (sniff.ts): identifies the file by its real leading bytes,
 * never by its declared type or extension, so a renamed non-image is rejected instantly. */
async function sniffImageMime(file: File): Promise<string | null> {
  const head = new Uint8Array(await file.slice(0, 12).arrayBuffer())
  if (head.length >= 3 && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return 'image/jpeg'
  if (head.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((b, i) => head[i] === b)) return 'image/png'
  const ascii = (from: number, to: number) => String.fromCharCode(...head.slice(from, to))
  if (head.length >= 12 && ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp'
  return null
}

function readAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve((reader.result as string).split(',')[1] ?? '')
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
}

export default function CampsiteFormPage() {
  const { site: s, docs, options, hasExistingCampsite } = useLoaderData<typeof loader>()
  const navigate = useNavigate()
  const { toast } = useFeedback()
  const [saving, setSaving] = useState(false)
  const [c, setC] = useState({
    name: s?.name ?? '', desc: s?.description ?? '', cat: s?.category ?? options.categories[0].value, area: s ? String(s.areaHa ?? '') : '',
    prov: s?.province ?? options.provinces[0], district: s?.district ?? '', addr: s?.address ?? '',
    lat: s ? String(s.latitude) : '', lng: s ? String(s.longitude) : '',
    price: s ? String(s.basePriceVnd) : '', cap: s ? String(s.maxCapacity) : '', minN: '1',
    amenityIds: s?.amenityIds ?? ([] as number[]),
    photos: (s?.photos ?? []).map((p): PhotoState => ({ kind: 'existing', path: p.path, url: p.url, isCover: p.isCover, sortOrder: p.sortOrder })),
  })
  const set = (k: 'name' | 'desc' | 'cat' | 'area' | 'prov' | 'district' | 'addr' | 'lat' | 'lng' | 'price' | 'cap' | 'minN') =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setC({ ...c, [k]: e.target.value })
  const toggleAmenity = (id: number) =>
    setC({ ...c, amenityIds: c.amenityIds.includes(id) ? c.amenityIds.filter((x) => x !== id) : [...c.amenityIds, id] })
  const listing = s?.listingStatus ?? 'draft'
  const ver = 'none' as const
  const lat = Number(c.lat)
  const lng = Number(c.lng)
  const hasPos = !!c.lat && !!c.lng && !Number.isNaN(lat) && !Number.isNaN(lng)
  const previewPhoto = c.photos.find((p) => p.isCover) ?? c.photos[0]
  const previewSrc = previewPhoto ? (previewPhoto.kind === 'existing' ? previewPhoto.url : previewPhoto.previewUrl) : null

  // Selecting a photo never uploads anything - it only checks the file (real bytes + size) and
  // shows a local preview. The file is only read and sent when Save is pressed (see save()).
  async function addPhotos(files: FileList | null) {
    if (!files?.length) return
    const accepted: PhotoState[] = []
    const rejected: string[] = []
    for (const file of Array.from(files)) {
      if (file.size > MAX_PHOTO_BYTES) {
        rejected.push(`${file.name}: larger than 5 MB`)
        continue
      }
      const mime = await sniffImageMime(file)
      if (!mime) {
        rejected.push(`${file.name}: not a JPEG, PNG or WebP image`)
        continue
      }
      accepted.push({ kind: 'pending', file, previewUrl: URL.createObjectURL(file), isCover: false, sortOrder: 0 })
    }
    if (accepted.length) {
      setC((prev) => ({
        ...prev,
        photos: [
          ...prev.photos,
          ...accepted.map((p, i) => ({ ...p, isCover: prev.photos.length === 0 && i === 0, sortOrder: prev.photos.length + i })),
        ],
      }))
    }
    if (rejected.length) toast(`Skipped: ${rejected.join('; ')}`)
  }
  const removePhoto = (key: string) =>
    setC((prev) => {
      const removed = prev.photos.find((p) => photoKey(p) === key)
      if (removed?.kind === 'pending') URL.revokeObjectURL(removed.previewUrl)
      const photos = prev.photos.filter((p) => photoKey(p) !== key)
      if (photos.length && !photos.some((p) => p.isCover)) photos[0] = { ...photos[0], isCover: true }
      return { ...prev, photos }
    })

  function validateFields(): string | null {
    if (!c.name.trim()) return 'Campsite name is required.'
    if (!c.prov.trim()) return 'Province / city is required.'
    if (!c.addr.trim()) return 'Full address is required.'
    if (!c.lat.trim() || Number.isNaN(lat) || lat < -90 || lat > 90) return 'Latitude is required and must be between -90 and 90.'
    if (!c.lng.trim() || Number.isNaN(lng) || lng < -180 || lng > 180) return 'Longitude is required and must be between -180 and 180.'
    if (!c.price.trim() || Number.isNaN(Number(c.price)) || Number(c.price) < 0) return 'Price per night is required and must be 0 or more.'
    if (!c.cap.trim() || Number.isNaN(Number(c.cap)) || Number(c.cap) <= 0) return 'Maximum capacity is required and must be greater than 0.'
    return null
  }

  async function save(listingStatus: 'draft' | 'listed') {
    const error = validateFields()
    if (error) {
      toast(error)
      return
    }
    setSaving(true)
    try {
      const photos: CampsitePhotoInput[] = []
      for (const p of c.photos) {
        if (p.kind === 'existing') photos.push({ kind: 'existing', path: p.path, isCover: p.isCover, sortOrder: p.sortOrder })
        // Drafts never touch Storage - a pending file is only read and sent when publishing.
        else if (listingStatus === 'listed') photos.push({ kind: 'new', data: await readAsBase64(p.file), isCover: p.isCover, sortOrder: p.sortOrder })
      }
      const { skippedPhotos } = await saveCampsite(s?.id, {
        name: c.name, description: c.desc, category: c.cat, areaHa: c.area ? Number(c.area) : null,
        province: c.prov, district: c.district || null, address: c.addr,
        latitude: lat, longitude: lng,
        basePriceVnd: Number(c.price), maxCapacity: Number(c.cap), services: [],
        listingStatus, amenityIds: c.amenityIds, photos, stayOptions: [], nearbyPlaces: [],
      })
      if (skippedPhotos.length) toast(`Saved, but ${skippedPhotos.length} photo(s) could not be uploaded: ${skippedPhotos.map((p) => p.reason).join('; ')}`)
      navigate('/owner/campsites')
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Could not save the campsite. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="wrap" style={{ maxWidth: 1080 }}>
      <button className="bk" onClick={() => navigate('/owner/campsites')}>← Back to my campsites</button>
      <div className="sec" style={{ marginTop: 8 }}>
        <div><h1 style={{ fontSize: 27 }}>{s ? 'Edit campsite' : 'Create a campsite'}</h1>
          <p className="mut" style={{ marginTop: 6 }}>{s ? 'Changes go live as soon as you save. Verification is unaffected.' : 'Fill in the details, then publish or keep it as a draft.'}</p></div>
        <div className="row mla" style={{ marginLeft: 'auto' }}><ListingBadge listing={listing} /></div>
      </div>

      <div className="body" style={{ gap: 22, alignItems: 'flex-start' }}>
        <div className="main" style={{ flex: '999 1 520px' }}>
          <div className="card pad24">
            <h3>Basic information</h3>
            <div className="col" style={{ gap: 14, marginTop: 14 }}>
              <div className="fld"><span className="lbl">Campsite name *</span><input className="inp" type="text" placeholder="Pine Hill Camping — Lake View" value={c.name} onChange={set('name')} /></div>
              <div className="fld"><span className="lbl">Short description *</span><textarea className="inp" placeholder="What makes this campsite special? Terrain, views, atmosphere, nearby attractions." value={c.desc} onChange={set('desc')}></textarea></div>
              <div className="row" style={{ gap: 14 }}>
                <div className="fld" style={{ flex: 1 }}><span className="lbl">Experience type</span>
                  <select className="inp" value={c.cat} onChange={set('cat')}>{options.categories.map((x) => <option key={x.value} value={x.value}>{x.label}</option>)}</select>
                </div>
                <div className="fld" style={{ flex: 1 }}><span className="lbl">Area size</span><input className="inp" type="text" placeholder="2.4 ha" value={c.area} onChange={set('area')} /></div>
              </div>
            </div>
          </div>

          <div className="card pad24" style={{ marginTop: 18 }}>
            <h3>Location</h3>
            <div className="col" style={{ gap: 14, marginTop: 14 }}>
              <div className="row" style={{ gap: 14 }}>
                <div className="fld" style={{ flex: 1 }}><span className="lbl">Province / city *</span>
                  <select className="inp" value={c.prov} onChange={set('prov')}>{options.provinces.map((p) => <option key={p} value={p}>{p}</option>)}</select>
                </div>
                <div className="fld" style={{ flex: 1 }}><span className="lbl">District / ward</span><input className="inp" type="text" value={c.district} onChange={set('district')} /></div>
              </div>
              <div className="fld"><span className="lbl">Full address *</span><input className="inp" type="text" placeholder="Street, hamlet, commune" value={c.addr} onChange={set('addr')} /></div>
              <div className="row" style={{ gap: 14 }}>
                <div className="fld" style={{ flex: 1 }}><span className="lbl">Latitude *</span><input className="inp" type="text" placeholder="11.9404" value={c.lat} onChange={set('lat')} /></div>
                <div className="fld" style={{ flex: 1 }}><span className="lbl">Longitude *</span><input className="inp" type="text" placeholder="108.4583" value={c.lng} onChange={set('lng')} /></div>
              </div>
              <p className="mut">Coordinates place your marker on the discovery map. Campers see the area, not a driving route.</p>
              {hasPos && <SiteMap lat={lat} lng={lng} zoom={12} name={c.name || 'Your campsite name'} addr={c.addr} />}
            </div>
          </div>

          <div className="card pad24" style={{ marginTop: 18 }}>
            <h3>Pricing and capacity</h3>
            <div className="row" style={{ gap: 14, marginTop: 14 }}>
              <div className="fld" style={{ flex: 1 }}><span className="lbl">Price per night (₫) *</span><input className="inp" type="number" step="50000" min="0" value={c.price} onChange={set('price')} /></div>
              <div className="fld" style={{ flex: 1 }}><span className="lbl">Maximum capacity (guests) *</span><input className="inp" type="number" min="1" max="500" value={c.cap} onChange={set('cap')} /></div>
              <div className="fld" style={{ flex: 1 }}><span className="lbl">Minimum nights</span><input className="inp" type="number" min="1" max="14" value={c.minN} onChange={set('minN')} /></div>
            </div>
            <p className="mut" style={{ marginTop: 10 }}>Capacity is enforced per night: VietCamp blocks any request that would exceed it, including simultaneous requests.</p>
          </div>

          <div className="card pad24" style={{ marginTop: 18 }}>
            <h3>Facilities and services</h3>
            <div className="grid g3" style={{ gap: 9, marginTop: 14 }}>
              {options.amenities.facility.map((x) => (
                <label key={x.id} className="chk"><input type="checkbox" checked={c.amenityIds.includes(x.id)} onChange={() => toggleAmenity(x.id)} /><span>{x.name}</span></label>
              ))}
            </div>
            <div className="hr"></div>
            <h4>Accessibility</h4>
            <div className="grid g2" style={{ gap: 9, marginTop: 12 }}>
              {options.amenities.accessibility.map((x) => (
                <label key={x.id} className="chk"><input type="checkbox" checked={c.amenityIds.includes(x.id)} onChange={() => toggleAmenity(x.id)} /><span>{x.name}</span></label>
              ))}
            </div>
          </div>

          <div className="card pad24" style={{ marginTop: 18 }}>
            <h3>Photos</h3>
            <div className="up" style={{ marginTop: 14 }}>
              <b>Drag images here or choose files</b>
              <span className="mut">JPG, PNG or WebP, up to 10 images</span>
              <label className="btn s">
                Choose images
                <input
                  type="file" multiple accept="image/jpeg,image/png,image/webp" style={{ display: 'none' }}
                  onChange={(e) => { void addPhotos(e.target.files); e.target.value = '' }}
                />
              </label>
            </div>
            <div className="row" style={{ gap: 10, marginTop: 14 }}>
              {c.photos.map((p, i) => {
                const key = photoKey(p)
                const src = p.kind === 'existing' ? p.url : p.previewUrl
                return (
                  <span key={key} className="ph" style={{ background: PHOTO_HUES[i % 4], width: 118, height: 84, borderRadius: 9, overflow: 'hidden' }}>
                    <img src={src} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    {p.isCover && <span className="pl">Cover</span>}
                    {p.kind === 'pending' && <span className="pl" style={{ left: 'auto', right: 6 }}>Not saved yet</span>}
                    <span className="tr"><button className="fav" onClick={() => removePhoto(key)} aria-label="Remove image">×</button></span>
                  </span>
                )
              })}
            </div>
          </div>

          <div className="card pad24" style={{ marginTop: 18 }}>
            <h3>Campsite documents</h3>
            <p className="mut" style={{ marginTop: 6 }}>Business licence, land-use document, fire-safety certificate. Needed for the approved badge.</p>
            <div className="col" style={{ gap: 10, marginTop: 14 }}>
              {docs.map((d) => (
                <div key={d.name} className="doc"><span className="fi">{d.ext}</span><span style={{ flex: 1 }}><b>{d.name}</b><div className="mut">{d.meta}</div></span><span className={DOC_STATUS[d.status][0]}>{DOC_STATUS[d.status][1]}</span></div>
              ))}
            </div>
            <button className="btn" style={{ marginTop: 12 }} onClick={() => navigate('/owner/verification')}>Go to verification documents</button>
          </div>
        </div>

        <aside style={{ flex: '0 0 310px' }}>
          <div className="card pad24">
            <h3>Publish</h3>
            <div className="kv" style={{ marginTop: 12 }}>
              <span className="k">Listing status</span><span><ListingBadge listing={listing} /></span>
              <span className="k">Verification</span><span><VerBadge ver={ver} /></span>
              <span className="k">Visible on map</span><span>{listing === 'listed' ? 'Yes, as a registered campsite' : 'No, drafts are hidden'}</span>
            </div>
            <div className="col" style={{ gap: 9, marginTop: 16 }}>
              <button className="btn p w" disabled={saving || (!s && hasExistingCampsite)} onClick={() => save('listed')}>
                {s ? 'Save and publish' : 'Create and publish'}
              </button>
              {!s && hasExistingCampsite && <p className="mut">Each owner account can have one campsite. You already have one.</p>}
            </div>
            <div className="hr"></div>
            <p className="mut">Required fields: name, province, address, latitude, longitude, price and capacity.</p>
          </div>
          <div className="card pad24" style={{ marginTop: 18 }}>
            <h3>Live preview</h3>
            <div className="sc" style={{ marginTop: 12, boxShadow: 'none' }}>
              <div
                className="ph"
                style={
                  previewSrc
                    ? { height: 110, backgroundImage: `url(${previewSrc})`, backgroundSize: 'cover', backgroundPosition: 'center' }
                    : { background: PHOTO_HUES[0], height: 110 }
                }
              >
                <span className="pl">{c.prov}</span><div className="tl"><VerBadge ver={ver} /></div>
              </div>
              <div className="bd" style={{ padding: 12 }}>
                <b>{c.name || 'Your campsite name'}</b>
                <span className="mut">{c.addr || 'Address appears here'}</span>
                <div className="pr"><b>{c.price ? vnd(Number(c.price)) : '0 ₫'}</b><span className="mut">/ night · up to {c.cap || 0} guests</span></div>
              </div>
            </div>
          </div>
        </aside>
      </div>
    </div>
  )
}
