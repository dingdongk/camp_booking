import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { addFavorite, removeFavorite } from '../../api/community'
import { getAccessToken } from '../../auth/session'
import type { CampsiteSummary } from '../../types/models'
import { vnd } from '../../utils/format'
import { useFeedback } from '../ui/Feedback'
import { PublicVerificationMark } from '../ui/Badges'

export function FavButton({ campsiteId, initial = false }: { campsiteId: string; initial?: boolean }) {
  const [on, setOn] = useState(initial)
  const [busy, setBusy] = useState(false)
  const { toast } = useFeedback()
  const navigate = useNavigate()

  async function handleClick() {
    if (!getAccessToken()) {
      navigate(`/login?next=${encodeURIComponent(window.location.pathname)}`)
      return
    }
    if (busy) return
    setBusy(true)
    const next = !on
    try {
      if (next) await addFavorite(campsiteId)
      else await removeFavorite(campsiteId)
      setOn(next)
      toast(next ? 'Saved to favorites' : 'Removed from favorites')
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not update favorites.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <button
      className={on ? 'fav on' : 'fav'}
      aria-label="Save to favorites"
      disabled={busy}
      onClick={() => void handleClick()}
    >
      ♥
    </button>
  )
}

interface Props {
  site: CampsiteSummary
  fav?: boolean
  variant?: 'full' | 'search' | 'compact'
  photoHeight?: number
}

export function CampsiteCard({ site: c, fav = false, variant = 'full', photoHeight }: Props) {
  const navigate = useNavigate()
  const detailed = variant !== 'compact'
  const coverPhoto = c.photos.find((photo) => photo.isCover) ?? c.photos[0]
  return (
    <div className="sc">
      <div
        className={coverPhoto ? 'ph has-photo' : 'ph'}
        style={{
          backgroundColor: c.hue,
          backgroundImage: coverPhoto ? `url(${JSON.stringify(coverPhoto.url)})` : undefined,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
          height: photoHeight,
        }}
      >
        <div className="tr"><FavButton campsiteId={c.id} initial={fav} /></div>
        <span className="pl">{c.prov}</span>
      </div>
      <div className="bd">
        <div className="nmr">
          <span className="nm">{c.name} <PublicVerificationMark ver={c.ver} /></span>
          <span className="star" style={{ marginLeft: 'auto', whiteSpace: 'nowrap' }}>
            ★ {c.rating.toFixed(1)} {detailed && <span className="mut">({c.nrev})</span>}
          </span>
        </div>
        <div className="mut">{c.addr}</div>
        {detailed && (
          <div className="row" style={{ gap: 6 }}>
            {c.fac.slice(0, 3).map((x) => <span key={x} className="pill">{x}</span>)}
          </div>
        )}
        {variant === 'search' && (
          <div className="mut">
            {c.placesLeft > 0 ? `${c.placesLeft} of ${c.cap} places free on your dates` : 'Full on your dates — try other nights'}
          </div>
        )}
        <div className="pr">
          <b>{vnd(c.price)}</b>
          <span className="mut">{detailed ? `/ night · up to ${c.cap} guests` : '/ night'}</span>
        </div>
        {variant === 'search' ? (
          <div className="row" style={{ gap: 8 }}>
            <button className="btn s" style={{ flex: 1 }} onClick={() => navigate(`/campsites/${c.id}`)}>View details</button>
            <button className="btn p s" style={{ flex: 1 }} onClick={() => navigate(`/campsites/${c.id}/book`)}>Request booking</button>
          </div>
        ) : (
          <button className="btn s w" onClick={() => navigate(`/campsites/${c.id}`)}>View details</button>
        )}
      </div>
    </div>
  )
}
