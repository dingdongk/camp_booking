import { useState, type CSSProperties } from 'react'
import { initials } from '../../utils/format'

export function AccountAvatar({ name, url, className, style }: {
  name: string
  url?: string | null
  className: string
  style?: CSSProperties
}) {
  const [failedUrl, setFailedUrl] = useState<string>()
  return (
    <span className={className} style={style} aria-hidden="true">
      {url && url !== failedUrl
        ? <img className="account-avatar-image" src={url} alt="" onError={() => setFailedUrl(url)} />
        : initials(name)}
    </span>
  )
}
