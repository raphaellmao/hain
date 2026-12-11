// Körpergewicht: eintragen, Trend (7-Tage-Durchschnitt), Zielgewicht, Verlauf, ändern, löschen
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
const browser = await puppeteer.launch({ executablePath: EDGE, headless: 'new', userDataDir: mkdtempSync(join(tmpdir(), 'hain-gewicht-')), args: ['--no-first-run'] })
const page = await browser.newPage()
await page.emulate({ viewport: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36' })
const errors = []
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
page.on('console', (m) => {
  if (m.type() === 'error' && !/favicon|404/.test(m.text())) errors.push(`console: ${m.text()}`)
})
const shot = (name) => page.screenshot({ path: join(OUT, `${name}.png`) })
const text = (sel) => page.evaluate((s) => document.querySelector(s)?.textContent ?? '', sel)
const tap = async (label, sel = 'button') => {
  const ok = await page.evaluate(
    (t, s) => {
      const all = [...document.querySelectorAll(s)].filter((x) => !x.disabled)
      const el = all.find((x) => x.getAttribute('aria-label') === t) ?? all.find((x) => x.textContent.trim() === t) ?? all.find((x) => x.textContent.trim().includes(t))
      el?.click()
      return !!el
    },
    label,
    sel,
  )
  if (!ok) throw new Error(`Nicht gefunden: ${label}`)
  await sleep(400)
}
const fill = (sel, value) =>
  page.evaluate(
    (s, v) => {
      const el = document.querySelector(s)
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v)
      el.dispatchEvent(new Event('input', { bubbles: true }))
    },
    sel,
    value,
  )
const db = (fn, ...args) =>
  page.evaluate(
    async (src, args) => {
      const { db } = await import('/src/db/schema.ts')
      return new Function('db', 'args', `return (${src})(db, ...args)`)(db, args)
    },
    fn.toString(),
    args,
  )
const today = await (async () => {
  await page.goto(`${BASE}/#/training`, { waitUntil: 'networkidle0' })
  return page.evaluate(async () => {
    const { logicalToday } = await import('/src/domain/dates.ts')
    return logicalToday(new Date(), 0)
  })
})()
await sleep(400)

check('Karte im Training: noch nichts eingetragen', (await text('[data-weight-card]')).includes('Noch nichts eingetragen'))
await tap('Gewicht für heute eintragen')
check('Blatt mit Vorschlag 75,0', (await page.evaluate(() => document.querySelector('input[aria-label="Gewicht in kg"]')?.value)) === '75,0')
await fill('input[aria-label="Gewicht in kg"]', '82,4')
await tap('Speichern', '[role=dialog] button[type=submit]')
await sleep(400)
let stored = await db((db, d) => db.bodyWeights.get(d), today)
check('Gespeichert: heute 82,4 kg', stored?.kg === 82.4 && stored.date === today, JSON.stringify(stored))
check('Karte zeigt 82,4 kg', (await text('[data-weight-card]')).includes('82,4 kg'))

// Unsinn wird nicht gespeichert
await tap('Heutiges Gewicht ändern')
await fill('input[aria-label="Gewicht in kg"]', '8')
await sleep(150)
check('Unplausibel (8 kg): Speichern gesperrt', await page.evaluate(() => document.querySelector('[role=dialog] button[type=submit]').disabled))
await page.keyboard.press('Escape')
await sleep(400)

// Ältere Werte: vor 30 Tagen im Schnitt 85
await db(
  async (db, d) => {
    const { addDays } = await import('/src/domain/dates.ts')
    for (const [off, kg] of [[-33, 85.2], [-31, 84.8], [-30, 85]]) {
      const date = addDays(d, off)
      await db.bodyWeights.put({ id: date, date, kg, deleted: false, updatedAt: 1 })
    }
  },
  today,
)
await sleep(500)
check('Trend auf der Karte: −2,6 kg in 30 Tagen', (await text('[data-weight-card]')).includes('−2,6 kg in 30 Tagen'), await text('[data-weight-card]'))

// ── Gewichts-Seite ───────────────────────────────────────────────────────────────
await page.evaluate(() => document.querySelector('[data-weight-card] button').click())
await sleep(600)
check('Seite: aktueller Wert und Trend', (await text('[data-weight-now]')).includes('82,4 kg') && (await text('[data-weight-change]')).includes('−2,6 kg'), await text('[data-weight-now]'))
check('Verlauf mit Kurve', (await page.$('[aria-label="Gewichtsverlauf"] svg path')) !== null)
check('Alle Einträge: 4', (await page.$$('[data-weight-entry]')).length === 4)

await tap('Festlegen')
await fill('input[aria-label="Zielgewicht in kg"]', '78')
await tap('OK')
await sleep(400)
check('Zielgewicht: noch 4,4 kg runter', (await text('[data-weight-target]')).includes('noch 4,4 kg runter'), await text('[data-weight-target]'))
await shot('gewicht')

// Heute ändern: zweimal +0,1
await tap('Heute ändern (82,4 kg)')
await tap('0,1 kg mehr', '[role=dialog] button')
await tap('0,1 kg mehr', '[role=dialog] button')
await tap('Speichern', '[role=dialog] button[type=submit]')
await sleep(400)
stored = await db((db, d) => db.bodyWeights.get(d), today)
check('Geändert auf 82,6 kg (weiter ein Eintrag pro Tag)', stored?.kg === 82.6 && (await db((db) => db.bodyWeights.count())) === 4, JSON.stringify(stored))

// Eintrag löschen
const oldest = await page.evaluate(() => [...document.querySelectorAll('[data-weight-entry]')].at(-1).getAttribute('data-weight-entry'))
await page.evaluate(() => [...document.querySelectorAll('[data-weight-entry]')].at(-1).querySelector('button[aria-label$="löschen"]').click())
await sleep(400)
await tap('Löschen', '[role=alertdialog] button')
await sleep(500)
check('Eintrag gelöscht (als Grabstein)', (await page.$$('[data-weight-entry]')).length === 3 && (await db((db, d) => db.bodyWeights.get(d), oldest))?.deleted === true)

check('Keine Fehler in der Konsole', errors.length === 0, errors.join(' / '))
await browser.close()
console.log(fails ? `${fails} FEHLER` : 'ALLES OK')
process.exit(fails ? 1 : 0)
