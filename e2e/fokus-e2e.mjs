// „Heute“ als Zentrale, Progressions-Hinweis, Satz bearbeiten, erweiterter Wochenrückblick
import puppeteer from 'puppeteer-core'
import { mkdtempSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const BASE = process.env.BASE ?? 'http://localhost:5173'
const OUT = new URL('./bilder/', import.meta.url).pathname.replace(/^\/(\w:)/, '$1')
mkdirSync(OUT, { recursive: true })
const EDGE = process.env.EDGE ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let fails = 0
const check = (name, ok, extra = '') => {
  if (!ok) fails++
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${name}${extra ? ` – ${extra}` : ''}`)
}
const browser = await puppeteer.launch({ executablePath: EDGE, headless: 'new', userDataDir: mkdtempSync(join(tmpdir(), 'hain-fokus-')), args: ['--no-first-run'] })
const page = await browser.newPage()
await page.emulate({ viewport: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36' })
const errors = []
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
page.on('console', (m) => {
  if (m.type() === 'error' && !/favicon|404/.test(m.text())) errors.push(`console: ${m.text()}`)
})
const shot = (name) => page.screenshot({ path: join(OUT, `${name}.png`) })
// Text samt Beschriftungen (die Kacheln auf „Heute“ sagen das Wichtigste im aria-label)
const text = (sel) =>
  page.evaluate((s) => {
    const el = document.querySelector(s)
    if (!el) return ''
    const labels = [el, ...el.querySelectorAll('[aria-label]')].map((x) => x.getAttribute('aria-label') ?? '')
    return `${labels.join(' | ')} | ${el.textContent}`
  }, sel)
const tapIn = async (sel, label) => {
  const ok = await page.evaluate(
    (s, t) => {
      const all = [...document.querySelectorAll(`${s} button`)].filter((x) => !x.disabled)
      const el = all.find((x) => x.getAttribute('aria-label') === t) ?? all.find((x) => x.textContent.trim() === t) ?? all.find((x) => x.textContent.includes(t) || x.getAttribute('aria-label')?.startsWith(t))
      el?.click()
      return !!el
    },
    sel,
    label,
  )
  if (!ok) throw new Error(`Nicht gefunden: ${sel} → ${label}`)
  await sleep(400)
}
const setInput = (sel, value) =>
  page.evaluate(
    (s, v) => {
      const el = document.querySelector(s)
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v)
      el.dispatchEvent(new Event('input', { bubbles: true }))
    },
    sel,
    value,
  )
const db = (fn) =>
  page.evaluate(async (src) => {
    const { db } = await import('/src/db/schema.ts')
    return new Function('db', `return (${src})(db)`)(db)
  }, fn.toString())

// Demodaten: Gewohnheiten, To-dos, Ziele, Workouts „Oberkörper“ und „Beine“ mit vier Trainings
await page.goto(`${BASE}/`, { waitUntil: 'networkidle0' })
await page.evaluate(async () => {
  const { hainDemo } = await import('/src/dev/demo.ts')
  await hainDemo()
  // Die Demo-Erinnerung klingelt abends und läge über den Bildern
  const { db } = await import('/src/db/schema.ts')
  await db.todos.update('demo-todo-2', { reminders: [] })
})
await page.goto(`${BASE}/`, { waitUntil: 'networkidle0' })
await sleep(800)

// ── Heute als Zentrale ───────────────────────────────────────────────────────────
check('Fokus-Karte auf „Heute“', (await page.$('[data-today-hub]')) !== null)
const tr = await text('[data-hub="training"]')
check('Training: nächstes Workout ist dran', tr.includes('Oberkörper starten') && tr.includes('zuletzt'), tr)
const wk = await text('[data-hub="woche"]')
check('Wochenziele 0 / 2', wk.includes('Wochenziele 0 von 2 erreicht') && wk.includes('0 / 2'), wk)
const hubHeight = await page.evaluate(() => document.querySelector('[data-today-hub]').getBoundingClientRect().height)
check('Fokus als eine Reihe Kacheln (niedrig)', hubHeight < 140, String(Math.round(hubHeight)))
const zi = await text('[data-hub="ziel"]')
check('Nächster Schritt zum großen Ziel', zi.includes('Halbmarathon') && zi.includes('3× pro Woche 30 Minuten locker laufen'), zi)
await shot('fokus-heute')
await tapIn('[data-hub="ziel"]', '3× pro Woche 30 Minuten locker laufen erledigt')
await sleep(400)
const t3 = await db(async (db) => (await db.bigGoals.get('demo-goal-1')).milestones[0].tasks.find((t) => t.id === 'demo-t3'))
check('Abgehakt direkt auf „Heute“', t3?.done === true && typeof t3.doneAt === 'number', JSON.stringify(t3))
check('… dann kommt der nächste Schritt', (await text('[data-hub="ziel"]')).includes('Ruhepuls'))

// Workout von „Heute“ aus starten
await tapIn('[data-today-hub]', 'Oberkörper starten')
await sleep(600)
check('„Starten“ führt ins Training', page.url().endsWith('#/training'), page.url())
const ober = await page.evaluate(() => [...document.querySelectorAll('[data-workout-group="Oberkörper"] [data-exercise]')].map((c) => c.getAttribute('data-exercise')))
check('Oberkörper gestartet mit beiden Übungen', ober.join() === 'Bankdrücken,Klimmzüge', ober.join())

// ── Progression ──────────────────────────────────────────────────────────────────
const bank = await page.evaluate(() => {
  const p = document.querySelector('[data-exercise="Bankdrücken"] [data-progression]')
  return { kind: p?.getAttribute('data-progression'), text: p?.textContent ?? '', w: document.querySelector('[data-exercise="Bankdrücken"] input[aria-label="Gewicht"]').value }
})
check('Bankdrücken (8 · 8 · 7): Gewicht halten', bank.kind === 'halten' && bank.text.includes('Bleib bei 77,5 kg') && bank.w === '77,5', JSON.stringify(bank))
await tapIn('[aria-label="Workout starten"]', 'Beine starten')
await sleep(400)
const knie = await page.evaluate(() => {
  const p = document.querySelector('[data-exercise="Kniebeugen"] [data-progression]')
  return { kind: p?.getAttribute('data-progression'), text: p?.textContent ?? '', w: document.querySelector('[data-exercise="Kniebeugen"] input[aria-label="Gewicht"]').value }
})
check('Kniebeugen (6 · 6 · 6 geschafft): 107,5 kg vorgeschlagen', knie.kind === 'gewicht' && knie.text.includes('heute 107,5 kg × 6') && knie.w === '107,5', JSON.stringify(knie))
await page.evaluate(() => document.querySelector('[data-exercise="Kniebeugen"]').scrollIntoView({ block: 'start' }))
await sleep(200)
await shot('fokus-progression')

// ── Satz bearbeiten ──────────────────────────────────────────────────────────────
await tapIn('[data-exercise="Kniebeugen"]', 'Satz 1 eintragen')
await sleep(300)
await tapIn('[data-exercise="Kniebeugen"]', 'Satz 1 bearbeiten')
check('Bearbeiten-Blatt öffnet', (await page.evaluate(() => document.querySelector('[role=dialog] h2')?.textContent)) === 'Satz 1 bearbeiten')
await setInput('[role=dialog] input[aria-label="Gewicht"]', '110')
await shot('fokus-satz-bearbeiten')
await tapIn('[role=dialog]', 'Speichern')
await sleep(500)
let rows = await page.evaluate(() => [...document.querySelectorAll('[data-exercise="Kniebeugen"] [data-set]')].map((r) => r.textContent.replace('×', 'x')))
check('Satz geändert: 110 × 6', rows.length === 1 && rows[0].includes('110 x 6'), rows.join(' | '))
await tapIn('[data-exercise="Kniebeugen"]', 'Satz 2 eintragen')
await sleep(300)
await tapIn('[data-exercise="Kniebeugen"]', 'Satz 2 bearbeiten')
await tapIn('[role=dialog]', 'Löschen')
await sleep(500)
rows = await page.evaluate(() => [...document.querySelectorAll('[data-exercise="Kniebeugen"] [data-set]')].length)
check('Satz im Blatt gelöscht', rows === 1, String(rows))

// ── Zurück auf „Heute“ ───────────────────────────────────────────────────────────
await page.goto(`${BASE}/`, { waitUntil: 'networkidle0' })
await sleep(600)
const done = await text('[data-hub="training"]')
check('„Heute trainiert: 🦵 Beine · 1 Satz“', done.includes('Heute trainiert') && done.includes('Beine') && done.includes('1 Satz'), done)

// ── Wochenrückblick ──────────────────────────────────────────────────────────────
const monday = await page.evaluate(async () => {
  const { startOfWeek, logicalToday } = await import('/src/domain/dates.ts')
  return startOfWeek(logicalToday(new Date(), 0))
})
await page.goto(`${BASE}/#/rueckblick/${monday}`, { waitUntil: 'networkidle0' })
await sleep(800)
const rz = await text('[data-review="ziele"]')
check('Rückblick: Ziele der Woche und erledigte Aufträge', rz.includes('0 von 2 erreicht') && rz.includes('2 / 3 Mal') && /\d+ (Auftrag|Aufträge) für große Ziele erledigt/.test(rz) && rz.includes('3× pro Woche'), rz)
const rt = await text('[data-review="training"]')
check('Rückblick: Training mit Workouts und neuem Bestwert', rt.includes('Sätze') && rt.includes('Beine') && /neue[r]? Bestwert/.test(rt) && rt.includes('Kniebeugen') && rt.includes('110 × 6'), rt)
await page.evaluate(() => document.querySelector('[data-review="ziele"]').scrollIntoView({ block: 'start' }))
await sleep(200)
await shot('fokus-rueckblick')

check('Keine Fehler in der Konsole', errors.length === 0, errors.join(' / '))
await browser.close()
console.log(fails ? `${fails} FEHLER` : 'ALLES OK')
process.exit(fails ? 1 : 0)
