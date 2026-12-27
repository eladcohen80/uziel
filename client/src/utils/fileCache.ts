const fileCache = new Map<string, Promise<Blob>>()

export function clearFileCache(): void {
  fileCache.clear()
}

export function getCachedFile(url: string, fetchFile: (url: string) => Promise<Response> = fetch): Promise<Blob> {
  const cached = fileCache.get(url)
  if (cached) return cached

  const pending = fetchFile(url).then(async response => {
    if (!response.ok) {
      const body: { error?: unknown } = await response.json().catch(() => ({}))
      throw new Error(typeof body.error === 'string' ? body.error : `הורדת הקובץ נכשלה (שגיאה ${response.status})`)
    }
    return response.blob()
  }).catch(error => {
    if (fileCache.get(url) === pending) fileCache.delete(url)
    throw error
  })

  fileCache.set(url, pending)
  return pending
}

export function downloadCachedFile(url: string, fileName: string): Promise<void> {
  return getCachedFile(url).then(blob => {
    const objectUrl = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = objectUrl
    anchor.download = fileName
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1000)
  })
}
