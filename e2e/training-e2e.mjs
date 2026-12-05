// Trainingstagebuch: Übung wählen, Sätze eintragen, Vergleich mit dem letzten Mal, Rekorde, Verlauf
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
const browser = await puppeteer.launch({ executablePath: EDGE, headless: 'new', userDataDir: mkdtempSync(join(tmpdir(), 'hain-gym-')), args: ['--no-first-run'] })
const page = await browser.newPage()
await page.emulate({ viewport: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36' })
// Uhr vorspulbar machen (für den Tageswechsel bei offener App)
await page.evaluateOnNewDocument(() => {
  const RealDate = Date
  let shift = 0
  window.__spulen = (ms) => {
    shift += ms
  }
  class SpulDate extends RealDate {
    constructor(...a) {
      if (a.length === 0) super(RealDate.now() + shift)
      else super(...a)
    }
    static now() {
      return RealDate.now() + shift
    }
  }
  window.Date = SpulDate
})
const errors = []
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
page.on('console', (m) => {
  if (m.type() === 'error' && !/favicon|404/.test(m.text())) errors.push(`console: ${m.text()}`)
})
const shot = (name) => page.screenshot({ path: join(OUT, `${name}.png`) })
// textContent statt innerText: unabhängig von CSS-Großschreibung
const body = () => page.evaluate(() => document.body.textContent)
const tap = async (text, sel = 'button, a') => {
  const ok = await page.evaluate(
    (t, s) => {
      const el = [...document.querySelectorAll(s)].find((x) => !x.disabled && (x.getAttribute('aria-label') === t || x.textContent.trim() === t || x.textContent.trim().includes(t)))
      el?.click()
      return !!el
    },
    text,
    sel,
  )
  if (!ok) throw new Error(`Nicht gefunden: ${text}`)
  await sleep(350)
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
/** Sätze einer Übungskarte: Text und Vergleich */
const rows = (name) =>
  page.evaluate(
    (n) =>
      [...(document.querySelector(`[data-exercise="${n}"]`)?.querySelectorAll('[data-set]') ?? [])].map((r) => r.textContent.replace('×', 'x').replace(/\s+/g, ' ').trim()),
    name,
  )

await page.goto(`${BASE}/#/training`, { waitUntil: 'networkidle0' })
await sleep(500)
check('Leeres Training mit Erklärung', (await body()).includes('Beim nächsten Mal siehst du sofort'))

// ── Übung anlegen ────────────────────────────────────────────────────────────────
await tap('Übung hinzufügen')
await fill('input[aria-label="Übung suchen"]', 'Bank')
await sleep(200)
check('Suche zeigt Vorschläge und „neu anlegen“', (await body()).includes('„Bank“ neu anlegen') && (await body()).includes('Schrägbankdrücken'))
await tap('Bankdrücken', '[role=dialog] button')
await sleep(500)
check('Karte Bankdrücken: zum ersten Mal', (await body()).includes('Zum ersten Mal'))

// Ein früheres Training (vor 3 Tagen) – direkt in die Datenbank
await page.evaluate(async () => {
  const { db } = await import('/src/db/schema.ts')
  const { addDays, logicalToday } = await import('/src/domain/dates.ts')
  const ex = (await db.exercises.toArray())[0]
  const date = addDays(logicalToday(new Date(), 0), -3)
  const now = Date.now()
  await db.workoutSets.bulkAdd(
    [[57.5, 10], [57.5, 10], [57.5, 8]].map(([w, r], i) => ({ id: `alt-${i}`, exerciseId: ex.id, date, weight: w, reps: r, deleted: false, createdAt: now - 1e6 + i, updatedAt: now })),
  )
})
await sleep(500)
const last = await page.evaluate(() => document.querySelector('[data-exercise="Bankdrücken"] [data-last-time]')?.textContent ?? '')
check('Zeigt, was letztes Mal ging', last.includes('57,5 × 10 · 57,5 × 10 · 57,5 × 8'), last)
const suggested = await page.evaluate(() => [document.querySelector('input[aria-label="Gewicht"]').value, document.querySelector('input[aria-label="Wiederholungen"]').value])
check('Vorschlag: wie der erste Satz vom letzten Mal', suggested.join('/') === '57,5/10', suggested.join('/'))

// Satz 1: +2,5 kg → Rekord
await tap('Gewicht mehr')
await tap('Satz 1 eintragen')
await sleep(500)
let r = await rows('Bankdrücken')
check('Satz 1: 60 × 10, +2,5 kg, Rekord', r[0]?.includes('60 x 10') && r[0]?.includes('+2,5 kg') && (await page.$('[data-set="1"] [aria-label="Rekord"]')) !== null, r[0])
check('Meldung „Neuer Rekord“', (await body()).includes('Neuer Rekord'))

// Satz 2: gleiches Gewicht, 2 Wdh weniger
await tap('Wiederholungen weniger')
await tap('Wiederholungen weniger')
await tap('Satz 2 eintragen')
await sleep(400)
r = await rows('Bankdrücken')
check('Satz 2: +2,5 kg und −2 Wdh', r[1]?.includes('+2,5 kg') && r[1]?.includes('−2 Wdh'), r[1])

// Satz 3 mit Komma
await fill('input[aria-label="Gewicht"]', '62,5')
await tap('Satz 3 eintragen')
await sleep(400)
r = await rows('Bankdrücken')
check('Satz 3: Eingabe mit Komma (62,5 × 8)', r[2]?.includes('62,5 x 8'), r[2])
check('Vergleich Volumen und Kraft', (await page.$('[data-exercise="Bankdrücken"] [data-compare]')) !== null && (await body()).includes('Veränderung gegenüber dem letzten Training'))
check('Tagesübersicht: 1 Übung · 3 Sätze', (await body()).includes('1 Übung · 3 Sätze'))

// Falsche Eingabe sperrt den Knopf
await fill('input[aria-label="Gewicht"]', 'abc')
await sleep(200)
check('Unsinniges Gewicht: Eintragen gesperrt', await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.textContent.includes('Satz 4 eintragen'))?.disabled === true))

// Satz löschen
await tap('Satz 3 löschen')
await sleep(500)
check('Satz 3 gelöscht', (await rows('Bankdrücken')).length === 2)
await shot('training-heute')

// ── Klimmzüge mit Körpergewicht ──────────────────────────────────────────────────
await tap('Übung hinzufügen')
await tap('Klimmzüge', '[role=dialog] button')
await sleep(500)
check('Körpergewicht: Zusatzgewicht 0', await page.evaluate(() => document.querySelector('input[aria-label="Zusatzgewicht"]')?.value === '0'))
await tap('Satz 1 eintragen')
await sleep(400)
check('Satz ohne Zusatzgewicht: KG × 10', (await rows('Klimmzüge'))[0]?.includes('KG x 10'))

// ── Verlauf einer Übung ──────────────────────────────────────────────────────────
await page.evaluate(() => document.querySelector('[data-exercise="Bankdrücken"] button').click())
await sleep(600)
const t = await body()
check('Übungsseite: Bestwerte', t.includes('Höchstes Gewicht') && t.includes('60 kg'))
check('Übungsseite: Kurve und 2 Trainings', (await page.$('[aria-label="Verlauf"] svg')) !== null && (await page.$$('[data-session]')).length === 2)
await shot('training-verlauf')

// Umbenennen
await tap('Bankdrücken umbenennen')
await fill('input[aria-label="Name der Übung"]', 'Bankdrücken (Langhantel)')
await tap('OK')
await sleep(300)
check('Umbenannt', (await body()).includes('Bankdrücken (Langhantel)'))

// Notiz zur Übung
await page.type('textarea[aria-label="Notiz zur Übung"]', 'Bank Stufe 3, Griff 2 Finger breiter')
await sleep(1200)
const note = await page.evaluate(async () => {
  const { db } = await import('/src/db/schema.ts')
  return (await db.exercises.toArray()).find((e) => e.name.startsWith('Bankdrücken'))?.note
})
check('Notiz gespeichert (beim Tippen)', note === 'Bank Stufe 3, Griff 2 Finger breiter', String(note))

// ── Tag wechseln: Nachtragen ─────────────────────────────────────────────────────
await page.goto(`${BASE}/#/training`, { waitUntil: 'networkidle0' })
await sleep(500)
check('Letzte Trainings: der Tag vor 3 Tagen', (await page.$$('main section li')).length >= 1 && (await body()).includes('Letzte Trainings'))
for (let i = 0; i < 3; i++) await tap('Tag davor')
await sleep(300)
check('Vor 3 Tagen: Nachtragen mit 3 Sätzen', (await body()).includes('Nachtragen') && (await rows('Bankdrücken (Langhantel)')).length === 3)
check('Notiz steht auf der Trainingskarte', (await page.evaluate(() => document.querySelector('[data-exercise="Bankdrücken (Langhantel)"] [data-note]')?.textContent ?? '')).includes('Bank Stufe 3'))

// ── Tageswechsel bei offener App: Training springt auf den neuen Tag ─────────────
await page.goto(`${BASE}/#/training`, { waitUntil: 'networkidle0' })
await sleep(500)
// vom Nachtragen zurück auf heute (Tipp auf das Datum)
await page.evaluate(() => document.querySelector('header button:not([aria-label])').click())
await sleep(300)
const dayBefore = await page.evaluate(() => document.querySelector('header button:not([aria-label])')?.textContent)
await page.evaluate(() => {
  window.__spulen(24 * 3_600_000)
  document.dispatchEvent(new Event('visibilitychange'))
})
await sleep(600)
const after = await page.evaluate(() => ({ head: document.querySelector('header p')?.textContent ?? '', day: document.querySelector('header button:not([aria-label])')?.textContent }))
check('Nach Mitternacht: Training zeigt den neuen Tag, nicht „Nachtragen“', dayBefore === 'Heute' && after.day === 'Heute' && !after.head.includes('Nachtragen'), JSON.stringify({ dayBefore, ...after }))

// ── Erfolg ───────────────────────────────────────────────────────────────────────
await page.goto(`${BASE}/#/erfolge`, { waitUntil: 'networkidle0' })
await sleep(700)
const earned = await page.evaluate(() => [...document.querySelectorAll('.badge-earned')].map((b) => b.textContent))
check('Erfolge „Erstes Training“ und „Neuer Rekord“', ['Erstes Training', 'Neuer Rekord'].every((n) => earned.some((e) => e.includes(n))))

check('Keine Fehler in der Konsole', errors.length === 0, errors.join(' / '))
await browser.close()
console.log(fails ? `${fails} FEHLER` : 'ALLES OK')
process.exit(fails ? 1 : 0)
