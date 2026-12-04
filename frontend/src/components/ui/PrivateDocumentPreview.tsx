import { useEffect, useState } from 'react'
import { fetchPrivateFile } from '../../api/uploads'

export function PrivateDocumentPreview({ name, path, bucket, autoLoad = false }: { name: string; path: string; bucket: 'verification-docs' | 'report-evidence'; autoLoad?: boolean }) {
  const [load, setLoad] = useState(autoLoad ? 1 : 0)
  const [file, setFile] = useState<{ url: string; type: string } | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(autoLoad)

  useEffect(() => {
    if (!load) return
    let cancelled = false
    let url: string | undefined
    fetchPrivateFile(bucket, path).then((blob) => {
      if (cancelled) return
      url = URL.createObjectURL(blob)
      setFile({ url, type: blob.type })
    }).catch((err: unknown) => {
      if (!cancelled) setError(err instanceof Error ? err.message : 'Could not load the document.')
    }).finally(() => {
      if (!cancelled) setLoading(false)
    })
    return () => {
      cancelled = true
      if (url) URL.revokeObjectURL(url)
    }
  }, [load, path, bucket])

  if (file) {
    return (
      <>
        {file.type.startsWith('image/') && <img src={file.url} alt={name} style={{ maxWidth: '100%' }} />}
        {file.type === 'application/pdf' && <iframe src={file.url} title={name} style={{ width: '100%', minHeight: 320, border: 0 }} />}
        <a className="btn s" href={file.url} download={name}>{file.type.startsWith('image/') ? 'Download images' : 'Download document'}</a>
      </>
    )
  }
  return (
    <>
      {error && <p className="ermsg" role="alert">{error}</p>}
      <button className="btn s" disabled={loading} onClick={() => {
        setLoading(true)
        setError('')
        setLoad((attempt) => attempt + 1)
      }}>{loading ? 'Loading…' : 'Preview document'}</button>
    </>
  )
}
