// ทำ PDF กระดาษทดลองที่ฝนแล้ว 10 แผ่น คละลายมือ: node tests/omr-sim/fill.mjs <ไฟล์.pdf>
import { build } from 'vite'
import { chromium } from 'playwright'
const out = await build({ configFile: false, logLevel: 'error', build: { write: false, minify: false, lib: { entry: new URL('./browser.ts', import.meta.url).pathname, formats: ['iife'], name: 'Sim' } } })
const code = (Array.isArray(out) ? out[0] : out).output[0].code
const PENS = [
  { grey: 85, cover: 0.95, mess: 0.6 },
  { grey: 65, cover: 1.02, mess: 0.7 },
  { grey: 115, cover: 0.88, mess: 0.8 },
  { grey: 25, cover: 0.9, mess: 0.7 },
  { grey: 75, cover: 0.72, mess: 1 },
]
const b = await chromium.launch()
const p = await b.newPage()
await p.setContent('<body style="margin:0"></body>')
await p.addScriptTag({ content: code + ';window.Sim=Sim' })
await p.evaluate(async (pens) => {
  for (let n = 1; n <= 10; n++) {
    const img = new Image()
    img.src = await Sim.filled(n, pens[(n - 1) % pens.length], 500 + n)
    img.style.cssText = `display:block;width:210mm;height:296.5mm;break-after:${n < 10 ? 'page' : 'auto'}`
    await img.decode()
    document.body.append(img)
  }
}, PENS)
await p.pdf({ path: process.argv[2], format: 'A4', printBackground: true, margin: { top: 0, right: 0, bottom: 0, left: 0 } })
await b.close()
