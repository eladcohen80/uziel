import templateUrl from '../assets/therapy-referral-template.pdf'
import { drawSignature } from './consentPdf'
import { familyFields, personalFields, questionFields, type ReferralData } from './referralFields'

const width = 595.2
const height = 841.92
const resolution = 3
type Line = { page: number; x: number; y: number; width: number }
type TextKey = Exclude<keyof ReferralData, 'family' | 'motherSignature' | 'fatherSignature'>
type Slot = { key: TextKey; lines: Line[] }
const line = (page: number, x: number, y: number, width: number): Line => ({ page, x, y, width })
const lines = (page: number, ys: number[], x = 66, width = 468): Line[] => ys.map(y => line(page, x, y, width))
const slots: Slot[] = [
  { key: 'date', lines: lines(0, [209], 348, 96) },
  { key: 'lastName', lines: lines(0, [223], 391, 90) },
  { key: 'firstName', lines: lines(0, [223], 235, 95) },
  { key: 'identityNumber', lines: lines(0, [223], 147, 66) },
  { key: 'birthDate', lines: lines(0, [237], 374, 108) },
  { key: 'birthCountry', lines: lines(0, [237], 260, 66) },
  { key: 'address', lines: lines(0, [251], 195, 306) },
  { key: 'fatherName', lines: lines(0, [265], 395, 102) },
  { key: 'fatherPhone', lines: lines(0, [265], 194, 90) },
  { key: 'motherName', lines: lines(0, [279], 389, 108) },
  { key: 'motherPhone', lines: lines(0, [279], 195, 96) },
  { key: 'school', lines: lines(0, [292], 387, 102) },
  { key: 'className', lines: lines(0, [292], 322, 30) },
  { key: 'counselor', lines: lines(0, [292], 119, 102) },
  { key: 'familyStatus', lines: lines(0, [602]) },
  { key: 'custody', lines: lines(0, [630], 279, 84) },
  { key: 'visitation', lines: lines(0, [644]) },
  { key: 'relationship', lines: [...lines(0, [713]), ...lines(1, [83, 97])] },
  { key: 'referrer', lines: lines(1, [152], 123, 411) },
  { key: 'difficulty', lines: lines(1, [221, 235, 249, 262, 276]) },
  { key: 'awareness', lines: lines(1, [318, 331, 345]) },
  { key: 'cause', lines: lines(1, [387, 401, 414, 428]) },
  { key: 'since', lines: lines(1, [469, 483, 497, 511]) },
  { key: 'intensity', lines: [...lines(1, [552, 566]), ...lines(1, [580], 234, 300)] },
  { key: 'welfare', lines: lines(1, [607], 338, 36) },
  { key: 'socialWorker', lines: lines(1, [607], 127, 156) },
  { key: 'committee', lines: lines(1, [635], 229, 86) },
  { key: 'committeeRecommendations', lines: [...lines(1, [649], 64, 420), ...lines(1, [663], 192, 342)] },
  { key: 'youthWorker', lines: lines(1, [690], 326, 48) },
  { key: 'youthWorkerReason', lines: lines(1, [704], 132, 402) },
  { key: 'peerRelations', lines: [...lines(2, [111, 124, 138]), ...lines(2, [152], 288, 246)] },
  { key: 'friends', lines: lines(2, [180], 354, 60) },
  { key: 'visitsHome', lines: lines(2, [180], 119, 137) },
  { key: 'familyChanges', lines: [...lines(2, [221, 235]), ...lines(2, [249], 234, 300)] },
  { key: 'mood', lines: [...lines(2, [290, 304, 318]), ...lines(2, [331], 288, 246)] },
  { key: 'behavior', lines: lines(2, [373, 387, 401, 414]) },
  { key: 'currentTreatment', lines: lines(2, [456, 469, 483]) },
  { key: 'pastAssessment', lines: lines(2, [525, 539, 552], 72, 462) },
  { key: 'pastTreatment', lines: lines(2, [594, 607, 621]) },
  { key: 'medications', lines: lines(2, [663, 677, 690]) },
  { key: 'health', lines: lines(3, [97, 111, 124]) },
  { key: 'treatmentType', lines: lines(3, [207, 221, 235]) },
  { key: 'treatmentFocus', lines: lines(3, [276, 290, 304]) },
  { key: 'guidanceFocus', lines: lines(3, [345, 359, 373, 387]) },
  { key: 'expectations', lines: lines(3, [428, 442, 456, 469, 483]) }
]

function drawText(contexts: CanvasRenderingContext2D[], label: string, value: string, locations: Line[]) {
  const text = value.trim()
  if (!text) return
  for (let size = 10; size >= 7; size -= 0.5) {
    const context = contexts[0]
    context.font = `${size}px Arial, sans-serif`
    const output: string[] = []
    let remaining = text
    for (const location of locations) {
      if (!remaining) break
      let end = 0
      while (end < remaining.length && remaining[end] !== '\n' &&
        context.measureText(remaining.slice(0, end + 1)).width <= location.width - 4) end++
      if (end === 0 && remaining[0] !== '\n') break
      if (end < remaining.length && remaining[end] !== '\n') {
        const space = remaining.lastIndexOf(' ', end)
        if (space > 0) end = space
      }
      output.push(remaining.slice(0, end).trim())
      remaining = remaining.slice(end).replace(/^[ \n\r]+/, '')
    }
    if (remaining) continue
    output.forEach((value, index) => {
      const location = locations[index]
      const ctx = contexts[location.page]
      ctx.font = `${size}px Arial, sans-serif`
      ctx.direction = 'rtl'
      ctx.textAlign = 'right'
      ctx.textBaseline = 'alphabetic'
      ctx.fillText(value, location.x + location.width - 2, location.y + 9)
    })
    return
  }
  throw new Error(`הערך בשדה "${label}" ארוך מדי למקום בטופס. יש לקצר אותו לפני השליחה או הייצוא.`)
}

export async function renderReferralOverlays(data: ReferralData): Promise<HTMLCanvasElement[]> {
  const canvases = Array.from({ length: 4 }, () => {
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(width * resolution)
    canvas.height = Math.round(height * resolution)
    return canvas
  })
  const contexts = canvases.map(canvas => {
    const context = canvas.getContext('2d')
    if (!context) throw new Error('לא ניתן ליצור תצוגת טופס')
    context.scale(resolution, resolution)
    context.fillStyle = '#111'
    return context
  })
  const labels = new Map<string, string>([...personalFields, ...questionFields].map(field => [field.key, field.label]))
  labels.set('className', 'כיתה')
  labels.set('familyStatus', 'מצב משפחתי')
  for (const slot of slots) {
    const value = slot.key === 'date' || slot.key === 'birthDate'
      ? data[slot.key].replace(/^(\d{4})-(\d{2})-(\d{2})$/, '$3/$2/$1') : data[slot.key]
    drawText(contexts, labels.get(slot.key) ?? slot.key, value, slot.lines)
  }
  const columns = [
    { key: 'name', x: 418, width: 58 }, { key: 'birthYear', x: 378, width: 40 },
    { key: 'gender', x: 350, width: 28 }, { key: 'education', x: 286, width: 64 },
    { key: 'identity', x: 201, width: 85 }, { key: 'employment', x: 137, width: 64 },
    { key: 'notes', x: 90, width: 47 }
  ] as const
  data.family.forEach((member, index) => {
    const y = index < 2 ? 404 + index * 14 : 447 + (index - 2) * 14.35
    for (const column of columns) {
      const label = familyFields.find(field => field.key === column.key)?.label ?? column.key
      drawText(contexts, `${index === 0 ? 'אב' : index === 1 ? 'אם' : `אח/ות ${index - 1}`} — ${label}`,
        member[column.key], [line(0, column.x, y, column.width)])
    }
  })
  await drawSignature(contexts[3], data.motherSignature, 305, 703, 140, 18)
  await drawSignature(contexts[3], data.fatherSignature, 95, 703, 140, 18)
  return canvases
}

export async function exportReferralPdf(data: ReferralData) {
  const [canvases, { PDFDocument }, response] = await Promise.all([
    renderReferralOverlays(data), import('pdf-lib'), fetch(templateUrl)
  ])
  if (!response.ok) throw new Error('לא ניתן לטעון את תבנית ה-PDF')
  const pdf = await PDFDocument.load(await response.arrayBuffer())
  if (pdf.getPageCount() !== 4) throw new Error('תבנית ה-PDF אינה תקינה')
  for (const [index, page] of pdf.getPages().entries()) {
    const overlay = await pdf.embedPng(canvases[index].toDataURL('image/png'))
    page.drawImage(overlay, { x: 0, y: 0, width: page.getWidth(), height: page.getHeight() })
  }
  const bytes = await pdf.save()
  const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: 'application/pdf' }))
  try {
    const link = document.createElement('a')
    link.href = url
    link.download = 'therapy-referral.pdf'
    link.click()
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 60000)
  }
}
