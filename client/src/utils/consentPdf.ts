import type { ConsentData } from '../types/ConsentForm'
import templateUrl from '../assets/consent-template.pdf'

const width = 595.2
const height = 841.92
const resolution = 3

type Slot = { label: string; value: string; x: number; y: number; width: number; height: number; lines?: number; fontSize?: number }

function drawText(context: CanvasRenderingContext2D, slot: Slot) {
  const text = slot.value.trim()
  if (!text) return
  const maxLines = slot.lines ?? 1
  for (let size = slot.fontSize ?? 11; size >= 7; size -= 0.5) {
    context.font = `${size}px Arial, sans-serif`
    const lines: string[] = []
    let current = ''
    for (const char of Array.from(text)) {
      const next = current + char
      if (current && context.measureText(next).width > slot.width) {
        lines.push(current)
        current = char
      } else {
        current = next
      }
    }
    if (current) lines.push(current)
    if (lines.length > maxLines || lines.length * size * 1.15 > slot.height ||
        lines.some(line => context.measureText(line).width > slot.width)) continue
    context.textAlign = 'right'
    context.textBaseline = 'middle'
    context.direction = 'rtl'
    lines.forEach((line, index) => {
      context.fillText(line, slot.x + slot.width, slot.y + (slot.height - lines.length * size * 1.15) / 2 + size * 1.15 * (index + 0.5))
    })
    return
  }
  throw new Error(`הערך בשדה "${slot.label}" ארוך מדי למקום המיועד בטופס. יש לקצר אותו לפני הייצוא.`)
}

function formatDate(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  return match ? `${match[3]}/${match[2]}/${match[1]}` : value
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('לא ניתן לטעון את תמונת החתימה'))
    image.src = src
  })
}

export async function drawSignature(context: CanvasRenderingContext2D, signature: string, x: number, y: number, width: number, height: number) {
  if (!signature) return
  const image = await loadImage(signature)
  const source = document.createElement('canvas')
  source.width = image.naturalWidth
  source.height = image.naturalHeight
  const sourceContext = source.getContext('2d')
  if (!sourceContext) throw new Error('לא ניתן להציג את החתימה')
  sourceContext.drawImage(image, 0, 0)
  const pixels = sourceContext.getImageData(0, 0, source.width, source.height).data
  let left = source.width, top = source.height, right = -1, bottom = -1
  for (let row = 0; row < source.height; row++) {
    for (let col = 0; col < source.width; col++) {
      if (pixels[(row * source.width + col) * 4 + 3] === 0) continue
      left = Math.min(left, col)
      right = Math.max(right, col)
      top = Math.min(top, row)
      bottom = Math.max(bottom, row)
    }
  }
  if (right < left || bottom < top) throw new Error('החתימה ריקה')
  const w = right - left + 1
  const h = bottom - top + 1
  const scale = Math.min(width / w, height / h)
  context.drawImage(source, left, top, w, h, x + (width - w * scale) / 2, y + height - h * scale, w * scale, h * scale)
}

export async function renderConsentOverlay(data: ConsentData): Promise<HTMLCanvasElement> {
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(width * resolution)
  canvas.height = Math.round(height * resolution)
  const context = canvas.getContext('2d')
  if (!context) throw new Error('לא ניתן ליצור תצוגת טופס')
  context.scale(resolution, resolution)
  context.fillStyle = '#111'
  const slots: Slot[] = [
    { label: 'תאריך', value: formatDate(data.date), x: 90, y: 91, width: 84, height: 13 },
    { label: 'שם התלמיד/ה', value: data.pupilName, x: 320, y: 196, width: 184, height: 23, lines: 2 },
    { label: 'תעודת זהות', value: data.identityNumber, x: 47, y: 196, width: 208, height: 23, lines: 2 },
    { label: 'תאריך לידה', value: formatDate(data.birthDate), x: 320, y: 222, width: 154, height: 23, lines: 2 },
    { label: 'שמות ההורים', value: data.parentNames, x: 47, y: 222, width: 165, height: 23, lines: 2 },
    { label: 'כיתה / גן', value: data.className, x: 320, y: 247, width: 153, height: 23, lines: 2 },
    { label: 'כתובת', value: data.address, x: 47, y: 247, width: 200, height: 23, lines: 2 },
    { label: 'בית הספר', value: data.school, x: 320, y: 273, width: 164, height: 23, lines: 2 },
    { label: 'שם המחנכת / גננת', value: data.educator, x: 47, y: 273, width: 133, height: 23, lines: 2 },
    { label: 'שם הפסיכולוג/ית', value: data.psychologist, x: 264, y: 337, width: 117, height: 15 },
    { label: 'שם האם', value: data.motherName, x: 312, y: 445, width: 140, height: 15 },
    { label: 'שם האב', value: data.fatherName, x: 312, y: 466, width: 140, height: 15 },
    { label: 'פירוט מצב משפחתי', value: data.familyStatus === 'אחר' ? data.familyStatusOther : '', x: 110, y: 507, width: 70, height: 15 }
  ]
  slots.forEach(slot => drawText(context, slot))

  const checkbox: Record<string, number> = { 'נשואים': 398.8, 'פרודים': 352.7, 'גרושים': 308.2, 'חד הורי': 262.9, 'אחר': 215.3 }
  const x = checkbox[data.familyStatus]
  if (x === undefined) throw new Error('מצב משפחתי לא תקין בטופס השמור')
  context.strokeStyle = '#111'
  context.lineWidth = 1.2
  context.beginPath()
  context.moveTo(x - 1.5, 520)
  context.lineTo(x + 1.5, 523.5)
  context.moveTo(x + 1.5, 520)
  context.lineTo(x - 1.5, 523.5)
  context.stroke()

  for (const [signature, y] of [[data.motherSignature, 443], [data.fatherSignature, 464]] as const) {
    await drawSignature(context, signature, 117, y + 1, 112, 18)
  }
  return canvas
}

export async function exportConsentPdf(data: ConsentData) {
  const [canvas, { PDFDocument }, response] = await Promise.all([
    renderConsentOverlay(data),
    import('pdf-lib'),
    fetch(templateUrl)
  ])
  if (!response.ok) throw new Error('לא ניתן לטעון את תבנית ה-PDF')
  const pdf = await PDFDocument.load(await response.arrayBuffer())
  if (pdf.getPageCount() !== 1) throw new Error('תבנית ה-PDF אינה תקינה')
  const page = pdf.getPage(0)
  const overlay = await pdf.embedPng(canvas.toDataURL('image/png'))
  page.drawImage(overlay, { x: 0, y: 0, width: page.getWidth(), height: page.getHeight() })
  const bytes = await pdf.save()
  const blob = new Blob([new Uint8Array(bytes)], { type: 'application/pdf' })
  const url = URL.createObjectURL(blob)
  try {
    const link = document.createElement('a')
    link.href = url
    link.download = 'consent-form.pdf'
    link.click()
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 60000)
  }
}
