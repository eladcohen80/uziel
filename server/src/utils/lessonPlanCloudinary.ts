export function getCloudinaryFileFromUrl(
    fileUrl: string,
    cloudName: string
): { publicId: string; type: 'upload' | 'authenticated' } | null {
    try {
        const url = new URL(fileUrl)
        const parts = url.pathname.split('/').filter(Boolean).map(decodeURIComponent)
        if (url.protocol !== 'https:' || url.hostname !== 'res.cloudinary.com' ||
            parts[0] !== cloudName || parts[1] !== 'raw' ||
            (parts[2] !== 'upload' && parts[2] !== 'authenticated')) return null

        const publicIdParts = parts.slice(3)
        if (/^v\d+$/.test(publicIdParts[0] ?? '')) publicIdParts.shift()
        const publicId = publicIdParts.join('/')
        return publicId.startsWith('lesson_plans/') ? { publicId, type: parts[2] } : null
    } catch {
        return null
    }
}
