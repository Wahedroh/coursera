import { resizeImage } from './image'
import { fileUrl } from './upload'

const W = 794 // A4 ที่ 96 dpi (ขนาดหน้าใน MakeupSheets)
const MM = 210 / W

async function loadPhoto(key: string) {
  const res = await fetch(fileUrl(key), { credentials: 'include' })
  if (!res.ok) throw new Error('โหลดรูปหลักฐานไม่สำเร็จ')
  const jpg = await resizeImage(await res.blob(), 1300, 0.82)
  const bmp = await createImageBitmap(jpg)
  const size = { w: bmp.width, h: bmp.height }
  bmp.close()
  return { data: new Uint8Array(await jpg.arrayBuffer()), ...size }
}

/**
 * แปลงหน้า ([data-page]) เป็น PDF ในเครื่องครู
 * ข้อความวาดเป็นภาพทั้งหน้า · รูปหลักฐาน ([data-photo]) ฝังตรงลงในไฟล์ให้คมชัด · ลิงก์ ([data-href]) กดได้
 */
export async function buildMakeupPdf(root: HTMLElement, name: string, onPage: (done: number, total: number) => void): Promise<File> {
  const [{ toJpeg }, { jsPDF }] = await Promise.all([import('html-to-image'), import('jspdf')])
  await document.fonts.ready
  const pages = [...root.querySelectorAll<HTMLElement>('[data-page]')]
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true })
  for (const [i, page] of pages.entries()) {
    onPage(i, pages.length)
    if (i) pdf.addPage()
    pdf.addImage(await toJpeg(page, { pixelRatio: 2, quality: 0.9, backgroundColor: '#ffffff' }), 'JPEG', 0, 0, 210, 297)
    const box = page.getBoundingClientRect()
    const at = (el: Element) => {
      const r = el.getBoundingClientRect()
      const k = (W / box.width) * MM
      return { x: (r.left - box.left) * k, y: (r.top - box.top) * k, w: r.width * k, h: r.height * k }
    }
    for (const el of page.querySelectorAll<HTMLElement>('[data-photo]')) {
      const p = await loadPhoto(el.dataset.photo!)
      const b = at(el)
      const s = Math.min(b.w / p.w, b.h / p.h)
      pdf.addImage(p.data, 'JPEG', b.x + (b.w - p.w * s) / 2, b.y + (b.h - p.h * s) / 2, p.w * s, p.h * s)
    }
    for (const el of page.querySelectorAll<HTMLElement>('[data-href]')) {
      const b = at(el)
      pdf.link(b.x, b.y, b.w, b.h, { url: el.dataset.href! })
    }
  }
  return new File([pdf.output('blob')], name, { type: 'application/pdf' })
}
