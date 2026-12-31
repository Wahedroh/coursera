// รอยฝนไม่เต็มวงแต่ละแบบถูกอ่านอย่างไร: node tests/omr-sim/partial.mjs [แผ่นต่อแบบ]
import { readFileSync, writeFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { build } from 'vite'
import { chromium } from 'playwright'
const per = Number(process.argv[2] ?? 1)
const out = await build({ configFile: false, logLevel: 'error', build: { write: false, minify: false, lib: { entry: new URL('./partial.ts', import.meta.url).pathname, formats: ['iife'], name: 'Sim' } } })
const code = (Array.isArray(out) ? out[0] : out).output[0].code
const wasm = readFileSync(new URL('../../node_modules/zxing-wasm/dist/reader/zxing_reader.wasm', import.meta.url))
const b = await chromium.launch()
const jobs = []
let s = Number(process.env.SEED ?? 11)
for (let i = 0; i < per; i++)
  for (const shot of ['normal', 'tilted', 'curled', 'shadow', 'dim', 'soft'])
    for (const grey of [30, 85, 120]) jobs.push({ shot, grey, bw: (s % 2) === 0, share: 0.5, only: undefined, s: (s += 7) })
for (const only of ['half', 'small-disc', 'dot', 'tick', 'cross', 'slash', 'ring', 'scribble']) for (const grey of [30, 85]) jobs.push({ shot: 'normal', grey, bw: (s % 2) === 0, share: 0, only, s: (s += 7) })
const until = Date.now() + Number(process.env.SECONDS_MAX ?? 60) * 1000
const rows = []
let missed = 0
await Promise.all(Array.from({ length: Math.max(1, availableParallelism() - 1) }, async () => {
  const p = await b.newPage()
  p.on('pageerror', (e) => console.log('pageerror', e.message))
  await p.setContent('<body></body>')
  await p.addScriptTag({ content: code + ';window.Sim=Sim' })
  await p.evaluate((w) => Sim.init(Uint8Array.from(atob(w), (c) => c.charCodeAt(0))), wasm.toString('base64'))
  for (let j; Date.now() < until && (j = jobs.shift()); ) {
    const r = await p.evaluate((j) => Sim.partial(j.shot, j.grey, j.bw, j.share, j.s, j.only), j)
    if (!r) missed++
    else for (const x of r) rows.push({ ...x, ...j, sheet: j.only ? 'ทั้งแผ่น' : 'ปน' })
  }
}))
await b.close()
if (jobs.length) console.log(`หมดเวลา เหลือ ${jobs.length}`)
if (missed) console.log(`อ่านแผ่นไม่ได้ ${missed}`)
const none = new Set(['blank', 'erased', 'smudge', 'speck'])
for (const sheet of ['ปน', 'ทั้งแผ่น']) {
  console.log(`== ${sheet}`)
  const t = {}
  for (const r of rows.filter((r) => r.sheet === sheet)) {
    const o = (t[r.kind] ??= { n: 0, ถูกเอง: 0, ถามครู: 0, นับว่าไม่ตอบ: 0, ผิดวง: 0 })
    o.n++
    if (r.status === 'review') o.ถามครู++
    else if (r.status === 'blank') (o[none.has(r.kind) ? 'ถูกเอง' : 'นับว่าไม่ตอบ']++)
    else if (none.has(r.kind) || r.pick !== r.at) o.ผิดวง++
    else o.ถูกเอง++
  }
  console.table(t)
}
if (process.env.DUMP) writeFileSync(process.env.DUMP, JSON.stringify(rows))
