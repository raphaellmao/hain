// Wochenplan für Workouts, Ziele zählen Gewohnheiten, Scheibenrechner – auf fester Uhr (Mittwoch)
import puppeteer from 'puppeteer-core'
import { mkdtempSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { festeUhr } from './uhr.mjs'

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
const browser = await puppeteer.launch({ executablePath: EDGE, headless: 'new', userDataDir: mkdtempSync(join(tmpdir(), 'hain-plan-')), args: ['--no-first-run'] })
const page = await browser.newPage()
await festeUhr(page)
await page.emulate({ viewport: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36' })
const errors = []
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
page.on('console', (m) => {
  if (m.type() === 'error' && !/favicon|404/.test(m.text())) errors.push(`console: ${m.text()}`)
})
const shot = (name) => page.screenshot({ path: join(OUT, `${name}.png`) })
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
const db = (fn) =>
  page.evaluate(async (src) => {
    const { db } = await import('/src/db/schema.ts')
    return new Function('db', `return (${src})(db)`)(db)
  }, fn.toString())

await page.goto(`${BASE}/#/training`, { waitUntil: 'networkidle0' })
await sleep(500)
check('Feste Uhr: Mittwoch, 9. Dezember', await page.evaluate(() => document.querySelector('header p')?.textContent.includes('9. Dezember')))

// ── Wochenplan ───────────────────────────────────────────────────────────────────
await tap('Workout anlegen')
await tap('🛡️ Brust', '[role=dialog] button')
await tap('Mi', '[aria-label="Wochenplan"] button')
await tap('Mo', '[aria-label="Wochenplan"] button')
check('Tage gewählt: Mo, Mi', (await page.$$('[aria-label="Wochenplan"] button[aria-pressed="true"]')).length === 2)
await shot('plan-workout-blatt')
await tap('Workout anlegen', '[role=dialog] button[type=submit]')
await sleep(500)
await tap('+ Neues Workout')
await tap('💪 Arme', '[role=dialog] button')
await tap('Workout anlegen', '[role=dialog] button[type=submit]')
await sleep(500)
const brust = await db(async (db) => (await db.workouts.toArray()).find((w) => w.name === 'Brust'))
check('Gespeichert: Brust an Mo und Mi', JSON.stringify(brust?.days) === '[0,2]', JSON.stringify(brust?.days))
const first = await page.evaluate(() => {
  const li = document.querySelector('[data-workout]')
  return { name: li?.getAttribute('data-workout'), text: li?.textContent ?? '' }
})
check('Heute geplantes Workout oben, markiert mit Plan', first.name === 'Brust' && first.text.includes('heute dran') && first.text.includes('Mo · Mi'), JSON.stringify(first))

// Auf „Heute“: Kachel „Heute dran“ (Arme ist genauso lang her, aber Brust ist geplant)
await page.goto(`${BASE}/`, { waitUntil: 'networkidle0' })
await sleep(700)
const tile = await page.evaluate(() => {
  const t = document.querySelector('[data-hub="training"]')
  return `${t?.getAttribute('aria-label')} | ${t?.textContent}`
})
check('Heute: „Brust“ heute dran laut Plan', tile.includes('Brust starten') && tile.includes('heute laut Plan') && tile.includes('Heute dran'), tile)

// ── Scheibenrechner ──────────────────────────────────────────────────────────────
await page.evaluate(() => document.querySelector('[data-hub="training"]').click())
await sleep(700)
const card = '[data-exercise="Bankdrücken"]'
check('Scheiben-Hinweis bei 20 kg sichtbar, zunächst eingeklappt', (await page.evaluate((c) => document.querySelector(`${c} [data-plates]`)?.textContent ?? '', card)).includes('Scheiben pro Seite zeigen'))
await page.evaluate((c) => document.querySelector(`${c} [data-plates]`).click(), card)
await sleep(200)
check('20 kg: nur Stange', (await page.evaluate((c) => document.querySelector(`${c} [data-plates]`).textContent, card)).includes('nur Stange'))
await page.evaluate((c) => {
  const i = document.querySelector(`${c} input[aria-label="Gewicht"]`)
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, '107,5')
  i.dispatchEvent(new Event('input', { bubbles: true }))
}, card)
await sleep(200)
const plates = await page.evaluate((c) => document.querySelector(`${c} [data-plates]`).textContent, card)
check('107,5 kg: pro Seite 25 + 15 + 2,5 + 1,25', plates.includes('25 + 15 + 2,5 + 1,25'), plates)
await page.evaluate(() => document.querySelector('[data-exercise="Bankdrücken"]').scrollIntoView({ block: 'center' }))
await sleep(200)
await shot('plan-scheiben')
await page.reload({ waitUntil: 'networkidle0' })
await sleep(600)
check('Bleibt für die Übung an (nach Neuladen)', (await page.evaluate((c) => document.querySelector(`${c} [data-plates]`)?.getAttribute('aria-expanded'), card)) === 'true')

// ── Ziel zählt Gewohnheit ────────────────────────────────────────────────────────
await db(async (db) => {
  const all = [0, 1, 2, 3, 4, 5, 6]
  await db.habits.put({ id: 'h-lesen', name: 'Lesen', emoji: '📖', color: 'blau', seed: 3, order: 1, startDate: '2026-11-01', schedule: [{ from: '2026-11-01', days: all }], deleted: false, createdAt: 1, updatedAt: 1 })
  // Diese Woche (ab Mo 7.12.): Mo und Di abgehakt, letzte Woche einmal
  for (const date of ['2026-12-07', '2026-12-08', '2026-12-03']) await db.checkins.put({ id: `h-lesen_${date}`, habitId: 'h-lesen', date, done: true, updatedAt: 1 })
})
await page.goto(`${BASE}/#/ziele`, { waitUntil: 'networkidle0' })
await sleep(500)
await tap('Wochenziel hinzufügen')
await fill('input[aria-label="Ziel"]', 'Lesen')
await page.evaluate(() => [...document.querySelectorAll('[role=dialog] label')].find((l) => l.textContent.includes('Mit Zahl')).querySelector('input').click())
await sleep(200)
await fill('input[aria-label="Zielzahl"]', '5')
const suggested = await page.evaluate(() => ({
  source: document.querySelector('[aria-label="Wie gezählt wird"] [aria-checked="true"]')?.textContent,
  habit: document.querySelector('[aria-label="Welche Gewohnheit"] [aria-checked="true"]')?.textContent,
}))
check('Titel „Lesen“ schlägt die Gewohnheit „Lesen“ vor', suggested.source?.includes('Gewohnheit') && suggested.habit?.includes('Lesen'), JSON.stringify(suggested))
await shot('plan-ziel-gewohnheit')
await tap('Ziel setzen')
await sleep(600)
let row = await page.evaluate(() => document.querySelector('[data-period-goal="Lesen"]')?.textContent ?? '')
check('Zählt die Haken dieser Woche: 2 / 5', row.includes('2 / 5 Mal') && row.includes('automatisch') && (await page.$('[data-period-goal="Lesen"] [data-auto-goal="habit"]')) !== null, row)
const stored = await db(async (db) => (await db.periodGoals.toArray()).find((g) => g.title === 'Lesen'))
check('Gespeichert mit Gewohnheit, ohne Zahl', stored?.auto === 'habit' && stored.habitId === 'h-lesen' && stored.amount === undefined, JSON.stringify(stored))

// Heute abhaken → zählt mit
await page.goto(`${BASE}/`, { waitUntil: 'networkidle0' })
await sleep(600)
await page.click('main li button[aria-label^="Lesen"]')
await sleep(600)
await page.goto(`${BASE}/#/ziele`, { waitUntil: 'networkidle0' })
await sleep(500)
row = await page.evaluate(() => document.querySelector('[data-period-goal="Lesen"]')?.textContent ?? '')
check('Nach dem Haken auf „Heute“: 3 / 5', row.includes('3 / 5 Mal'), row)

check('Keine Fehler in der Konsole', errors.length === 0, errors.join(' / '))
await browser.close()
console.log(fails ? `${fails} FEHLER` : 'ALLES OK')
process.exit(fails ? 1 : 0)
