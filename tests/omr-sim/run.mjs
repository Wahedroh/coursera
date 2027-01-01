// วัดความแม่นของตัวอ่านกระดาษคำตอบกับภาพถ่ายจำลอง: node tests/omr-sim/run.mjs [จำนวนแผ่นต่อแบบ] [โฟลเดอร์เก็บภาพ]
import { readFileSync, writeFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { build } from 'vite'
import { chromium } from 'playwright'
const per = Number(process.argv[2] ?? 3)
const dir = process.argv[3]
const only = process.argv[4]
const out = await build({ configFile: false, logLevel: 'error', build: { write: false, minify: false, lib: { entry: new URL('./browser.ts', import.meta.url).pathname, formats: ['iife'], name: 'Sim' } } })
const code = (Array.isArray(out) ? out[0] : out).output[0].code
const wasm = readFileSync(new URL('../../node_modules/zxing-wasm/dist/reader/zxing_reader.wasm', import.meta.url))
const b = await chromium.launch()
const open = async () => {
  const p = await b.newPage()
  p.on('pageerror', (e) => console.log('pageerror', e.message))
  await p.setContent('<body></body>')
  await p.addScriptTag({ content: code + ';window.Sim=Sim' })
  await p.evaluate((s) => Sim.init(Uint8Array.from(atob(s), (c) => c.charCodeAt(0))), wasm.toString('base64'))
  await p.evaluate((s) => Sim.setExam(s), process.env.EXAM ?? '')
  await p.evaluate((s) => Sim.setStudent(s), process.env.STUDENT ?? '')
  return p
}
const [pens, shots] = await (await open()).evaluate(() => [Object.keys(Sim.PENS), Object.keys(Sim.SHOTS)])
const jobs = []
for (const shot of shots) for (const pen of pens) for (let i = 0; i < per; i++) if (!only || only === shot || only === pen) jobs.push({ shot, pen, sheet: (i % 10) + 1, seed: 1000 + i * 37 + pens.indexOf(pen) * 7 + shots.indexOf(shot), bw: i % 2 === 1 })
// สลับลำดับให้ทุกแบบได้ทดสอบ แม้หมดเวลาก่อน
jobs.sort((a, b) => a.sheet - b.sheet || a.seed - b.seed)
const until = Date.now() + Number(process.env.SECONDS_MAX ?? 60) * 1000
const total = {}
const bad = []
await Promise.all(
  Array.from({ length: Math.max(1, availableParallelism() - 1) }, async () => {
    const p = await open()
    for (let j; Date.now() < until && (j = jobs.shift()); ) {
      const r = await p.evaluate((j) => Sim.run(j.sheet, j.pen, j.shot, 2, j.seed, j.bw), j)
      for (const k of [j.shot, j.pen, `แผ่น ${j.sheet}`, 'all']) {
        const t = (total[k] ??= { sheets: 0, read: 0, right: 0, ask: 0, wrong: 0, ms: 0, problems: {} })
        t.sheets++
        if (r.read) (t.read++, (t.ms += r.ms))
        if (r.right !== undefined) (t.right += r.right, (t.ask += r.ask), (t.wrong += r.wrong))
        for (const [q, n] of Object.entries(r.problems)) t.problems[q] = (t.problems[q] ?? 0) + n
      }
      if (r.bad?.length || !r.read) bad.push(`${j.shot}/${j.pen}/${j.sheet}/${j.seed}${j.bw ? '/bw' : ''} ${r.info} ${JSON.stringify(r.problems)}\n   ${(r.bad ?? []).join('\n   ')}`)
      if (dir && j.sheet === 1) writeFileSync(`${dir}/${j.shot}-${j.pen}.jpg`, Buffer.from(r.url.split(',')[1], 'base64'))
    }
  }),
)
if (jobs.length) console.log(`หมดเวลา เหลือ ${jobs.length} แผ่นที่ยังไม่ได้ทดสอบ`)
await b.close()
for (const [k, t] of Object.entries(total)) {
  const n = t.right + t.ask + t.wrong
  console.log(k.padEnd(9), `อ่านได้ ${t.read}/${t.sheets} แผ่น · ถูกเอง ${((t.right / n) * 100).toFixed(2)}% · ถามครู ${t.ask} · อ่านผิด ${t.wrong} จาก ${n} จุด · ${Math.round(t.ms / Math.max(1, t.read))} ms/ภาพ`, JSON.stringify(t.problems))
}
console.log(bad.slice(0, Number(process.env.SHOW ?? 12)).join('\n'))
