import templateUrl from '../assets/school-referral-template.pdf'
import { drawSignature } from './consentPdf'
import { schoolAbilities, schoolBehaviors, schoolPersonalFields, schoolQuestions, type SchoolReferralData } from './schoolReferralFields'

type Slot = { page: number; x: number; width: number; ys: number[] }
const slot = (page: number, x: number, width: number, ...ys: number[]): Slot => ({ page, x, width, ys })
const personalSlots = [
  slot(0, 250, 95, 151), slot(0, 105, 90, 151),
  slot(0, 96, 120, 191), slot(0, 350, 125, 204),
  slot(0, 96, 120, 204), slot(0, 460, 14, 217),
  slot(0, 350, 100, 217), slot(0, 350, 125, 230),
  slot(0, 350, 125, 244), slot(0, 350, 125, 257),
  slot(0, 216, 80, 230), slot(0, 96, 80, 230),
  slot(0, 216, 80, 244), slot(0, 96, 80, 244),
  slot(0, 216, 55, 257), slot(0, 96, 80, 257),
  slot(0, 216, 55, 270), slot(0, 96, 80, 270)
]
const questionSlots = [
  slot(0, 66, 465, 319, 335, 351, 368, 384),
  slot(0, 66, 465, 424, 449),
  slot(0, 66, 465, 489), slot(0, 160, 190, 514),
  slot(0, 160, 160, 538), slot(0, 66, 465, 582),
  slot(0, 66, 465, 619, 639), slot(0, 66, 465, 708, 724, 740, 756),
  slot(1, 66, 465, 96), slot(1, 66, 465, 136, 153),
  slot(1, 66, 465, 193, 209, 226),
  slot(1, 66, 100, 250), slot(1, 66, 465, 290, 307, 323, 339),
  slot(1, 66, 465, 380, 396, 412, 429),
  slot(1, 66, 465, 469, 485, 501, 518),
  slot(1, 66, 465, 558, 574, 591, 607),
  slot(1, 66, 465, 647, 664, 680), slot(1, 100, 205, 704),
  slot(2, 66, 465, 96, 113), slot(2, 66, 465, 153, 169, 185),
  slot(2, 66, 190, 235), slot(2, 66, 465, 271),
  slot(2, 66, 465, 307), slot(2, 66, 465, 343, 359),
  slot(2, 66, 465, 400, 416, 432), slot(2, 66, 465, 481, 497, 513)
]

function drawText(context: CanvasRenderingContext2D, value: string, label: string, target: Slot) {
  const text = value.trim()
  if (!text) return
  for (let size = 10; size >= 7; size -= 0.5) {
    context.font = `${size}px Arial, sans-serif`
    let remaining = text
    const output: string[] = []
    for (const _y of target.ys) {
      if (!remaining) break
      let end = 0
      while (end < remaining.length && remaining[end] !== '\n' &&
        context.measureText(remaining.slice(0, end + 1)).width <= target.width - 4) end++
      if (!end && remaining[0] !== '\n') break
      if (end < remaining.length && remaining[end] !== '\n') {
        const space = remaining.lastIndexOf(' ', end)
        if (space > 0) end = space
      }
      output.push(remaining.slice(0, end).trim())
      remaining = remaining.slice(end).replace(/^[ \r\n]+/, '')
    }
    if (remaining) continue
    context.direction = 'rtl'
    context.textAlign = 'right'
    context.textBaseline = 'alphabetic'
    output.forEach((line, index) => context.fillText(line, target.x + target.width - 2, target.ys[index] - 3))
    return
  }
  throw new Error(`הערך בשדה "${label}" ארוך מדי למקום בטופס. יש לקצר אותו לפני השמירה.`)
}

function date(value: string) {
  return value.replace(/^(\d{4})-(\d{2})-(\d{2})$/, '$3/$2/$1')
}

export async function makeSchoolReferralPdf(data: SchoolReferralData): Promise<Uint8Array> {
  const canvases = Array.from({ length: 4 }, () => {
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(595.32 * 3)
    canvas.height = Math.round(841.92 * 3)
    return canvas
  })
  const contexts = canvases.map(canvas => {
    const context = canvas.getContext('2d')
    if (!context) throw new Error('לא ניתן ליצור תצוגת טופס')
    context.scale(3, 3)
    context.fillStyle = '#111'
    return context
  })
  const put = (value: string, label: string, target: Slot) => drawText(contexts[target.page], value, label, target)
  put(data.pupilName, 'שם התלמיד/ה', slot(0, 350, 125, 191))
  put(data.className, 'כיתה', slot(0, 96, 120, 217))
  data.personal.forEach((value, i) => {
    if (i !== 5) put(i === 2 || i === 4 ? date(value) : value, schoolPersonalFields[i], personalSlots[i])
  })
  if (data.personal[5]) {
    const ctx = contexts[0]
    ctx.beginPath()
    ctx.ellipse(data.personal[5] === 'ז' ? 495 : 486, 214, 5, 6, 0, 0, Math.PI * 2)
    ctx.stroke()
  }
  put(date(data.personal[4]), 'תאריך לידה', slot(0, 350, 125, 270))
  data.answers.forEach((value, i) => {
    if (i !== 20) put(value, schoolQuestions[i], questionSlots[i])
  })
  const academicLevels = ['רמת כיתה', 'מעל רמת כיתה', 'מתחת לרמת כיתה', 'משמעותית מתחת לרמת כיתה']
  const academicIndex = academicLevels.indexOf(data.answers[20])
  if (academicIndex !== -1) put('×', schoolQuestions[20], slot(2, [468, 384, 288, 138][academicIndex], 10, 236))
  const labels = [...schoolBehaviors, ...schoolAbilities]
  data.ratings.forEach((rating, i) => {
    const page = i < 3 ? 2 : 3
    const y = i < 3 ? [710, 731, 752][i] : i < 14 ? 85 + (i - 3) * 21.3 : [415, 450, 486, 522][i - 14]
    if (rating) {
      const x = i < 14 ? [386, 365, 343, 322, 301, 279, 258][Number(rating) - 1]
        : [400, 382, 360, 339, 318, 296, 278][Number(rating) - 1]
      const ctx = contexts[page]
      ctx.font = '12px Arial, sans-serif'
      ctx.textAlign = 'center'
      ctx.fillText('×', x, y)
    }
    put(data.notes[i], `${labels[i]} — פירוט`, slot(page, 46, i < 14 ? 200 : 215, y))
  })
  put(data.otherBehavior, 'אחר', slot(3, 465, 50, 293))
  put(date(data.date), 'תאריך', slot(3, 425, 65, 576))
  put(data.personal[0], 'שם ממלא הטופס', slot(3, 325, 95, 556))
  await drawSignature(contexts[3], data.signature, 235, 540, 90, 18)
  const [response, { PDFDocument }] = await Promise.all([fetch(templateUrl), import('pdf-lib')])
  if (!response.ok) throw new Error('לא ניתן לטעון את תבנית ה-PDF')
  const pdf = await PDFDocument.load(await response.arrayBuffer())
  if (pdf.getPageCount() !== 4) throw new Error('תבנית ה-PDF אינה תקינה')
  for (const [index, page] of pdf.getPages().entries()) {
    const overlay = await pdf.embedPng(canvases[index].toDataURL('image/png'))
    page.drawImage(overlay, { x: 0, y: 0, width: page.getWidth(), height: page.getHeight() })
  }
  return pdf.save()
}

export function downloadSchoolReferralPdf(bytes: Uint8Array) {
  const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: 'application/pdf' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'school-therapy-referral.pdf'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 60000)
}
