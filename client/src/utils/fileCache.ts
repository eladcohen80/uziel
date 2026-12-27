const fileCache = new Map<string, Promise<Blob>>()

export function getCachedFile(url: string, fetchFile: (url: string) => Promise<Response> = fetch): Promise<Blob> {
  const cached = fileCache.get(url)
  if (cached) return cached

  const pending = fetchFile(url).then(response => {
    if (!response.ok) throw new Error(`הורדת הקובץ נכשלה (שגיאה ${response.status})`)
    return response.blob()
  }).catch(error => {
    fileCache.delete(url)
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
