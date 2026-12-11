// Pausen-Timer, Wochenziel zählt Training automatisch, Backup-Erinnerung ohne Gewohnheiten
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
const browser = await puppeteer.launch({ executablePath: EDGE, headless: 'new', userDataDir: mkdtempSync(join(tmpdir(), 'hain-pause-')), args: ['--no-first-run'] })
const page = await browser.newPage()
await page.emulate({ viewport: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36' })
// Uhr vorspulbar (die Verschiebung überlebt das Neuladen über sessionStorage)
await page.evaluateOnNewDocument(() => {
  const RealDate = Date
  let shift = Number(sessionStorage.getItem('spulen') ?? 0)
  window.__spulen = (ms) => {
    shift += ms
    sessionStorage.setItem('spulen', String(shift))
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
const body = () => page.evaluate(() => document.body.textContent)
const tap = async (text, sel = 'button, a') => {
  const ok = await page.evaluate(
    (t, s) => {
      const all = [...document.querySelectorAll(s)].filter((x) => !x.disabled)
      const el = all.find((x) => x.getAttribute('aria-label') === t) ?? all.find((x) => x.textContent.trim() === t) ?? all.find((x) => x.textContent.trim().includes(t))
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
const timer = () => page.evaluate(() => {
  const t = document.querySelector('[data-rest-timer]')
  return t ? { state: t.getAttribute('data-rest-timer'), text: t.textContent } : null
})
const spulen = async (ms) => {
  await page.evaluate((m) => window.__spulen(m), ms)
  await sleep(600)
}
const db = (fn) =>
  page.evaluate(async (src) => {
    const { db } = await import('/src/db/schema.ts')
    return new Function('db', `return (${src})(db)`)(db)
  }, fn.toString())

// ── Backup-Hinweis: auch ohne Gewohnheiten ───────────────────────────────────────
await page.goto(`${BASE}/`, { waitUntil: 'networkidle0' })
await sleep(500)
check('Frisch: kein Backup-Hinweis', (await page.$('[data-backup-hint]')) === null)

// ── Pausen-Timer ─────────────────────────────────────────────────────────────────
await page.goto(`${BASE}/#/training`, { waitUntil: 'networkidle0' })
await sleep(400)
await tap('Übung hinzufügen')
await tap('Bankdrücken', '[role=dialog] button')
await sleep(400)
await tap('Satz 1 eintragen')
await sleep(300)
let t = await timer()
check('Nach dem Satz läuft die Pause (1:30)', t?.state === 'laeuft' && /1:(29|30)/.test(t.text) && t.text.includes('Bankdrücken'), JSON.stringify(t))
await shot('pause-timer')
await tap('Pause 15 Sekunden länger')
t = await timer()
const rest = await db(async (db) => (await db.exercises.toArray())[0].restSeconds)
check('+15 → 1:4x, Übung merkt sich 105 s', /1:4\d/.test(t?.text ?? '') && rest === 105, `${t?.text} / ${rest}`)
await spulen(110_000)
t = await timer()
check('Pause vorbei: „Weiter geht’s!“', t?.state === 'vorbei' && t.text.includes('Weiter geht’s'), JSON.stringify(t))
await shot('pause-vorbei')
await spulen(31_000)
check('30 s nach dem Ende von selbst weg', (await timer()) === null)

await tap('Satz 2 eintragen')
await sleep(300)
t = await timer()
check('Nächster Satz: gemerkte Pause 1:45', /1:4[45]/.test(t?.text ?? ''), t?.text)
// Neu laden (wie wenn iOS die App beendet): der Timer läuft weiter
await page.reload({ waitUntil: 'networkidle0' })
await sleep(600)
t = await timer()
check('Nach dem Neuladen läuft die Pause weiter', t?.state === 'laeuft' && /1:4\d/.test(t.text), t?.text)
await tap('Pause beenden')
await sleep(400)
check('✕ beendet die Pause', (await timer()) === null)

// Nachtragen: kein Timer
await tap('Tag davor')
await sleep(300)
await tap('Übung hinzufügen')
await tap('Kniebeugen', '[role=dialog] button')
await sleep(400)
await tap('Satz 1 eintragen')
await sleep(300)
check('Beim Nachtragen keine Pause', (await timer()) === null)

// In den Einstellungen ausschalten
await page.goto(`${BASE}/#/einstellungen`, { waitUntil: 'networkidle0' })
await sleep(400)
await page.evaluate(() => [...document.querySelectorAll('label')].find((l) => l.textContent.includes('Pausen-Timer nach jedem Satz')).querySelector('input').click())
await sleep(300)
await page.goto(`${BASE}/#/training`, { waitUntil: 'networkidle0' })
await sleep(400)
await tap('Satz 3 eintragen')
await sleep(300)
check('Ausgeschaltet: keine Pause', (await timer()) === null)

// ── Wochenziel zählt Training ────────────────────────────────────────────────────
await page.goto(`${BASE}/#/ziele`, { waitUntil: 'networkidle0' })
await sleep(400)
await tap('Wochenziel hinzufügen')
await fill('input[aria-label="Ziel"]', 'Gym')
await page.evaluate(() => [...document.querySelectorAll('[role=dialog] label')].find((l) => l.textContent.includes('Mit Zahl')).querySelector('input').click())
await sleep(200)
const autoOn = await page.evaluate(() => document.querySelector('[aria-label="Wie gezählt wird"] [aria-checked="true"]')?.textContent.includes('Training'))
check('Titel „Gym“ schlägt automatisches Zählen vor', autoOn === true)
await tap('Ziel setzen')
await sleep(500)
const row = await page.evaluate(() => document.querySelector('[data-period-goal="Gym"]')?.textContent ?? '')
const trainedThisWeek = await page.evaluate(async () => {
  const { db } = await import('/src/db/schema.ts')
  const { startOfWeek, logicalToday, addDays } = await import('/src/domain/dates.ts')
  const mon = startOfWeek(logicalToday(new Date(), 0))
  return new Set((await db.workoutSets.toArray()).filter((s) => s.date >= mon && s.date <= addDays(mon, 6)).map((s) => s.date)).size
})
check(`Zählt die Trainingstage dieser Woche (${trainedThisWeek} / 3)`, row.includes(`${trainedThisWeek} / 3 Mal`) && row.includes('automatisch') && (await page.$('[data-period-goal="Gym"] [data-auto-goal]')) !== null, row)
check('Keine +/− für automatische Ziele', (await page.$('[aria-label="Gym: eins mehr"]')) === null)
const stored = await db(async (db) => (await db.periodGoals.toArray()).find((g) => g.title === 'Gym'))
check('Gespeichert ohne Zahl, nur mit Kennzeichen', stored?.auto === 'training' && stored.amount === undefined, JSON.stringify(stored))
await shot('pause-autoziel')

// ── Backup-Hinweis nach 15 Tagen Nutzung, ohne eine einzige Gewohnheit ──────────
await db(async (db) => {
  const old = Date.now() - 15 * 86_400_000
  await db.exercises.toCollection().modify({ createdAt: old })
})
await page.goto(`${BASE}/`, { waitUntil: 'networkidle0' })
await sleep(600)
check('Backup-Hinweis auch nur mit Training', (await page.$('[data-backup-hint]')) !== null && (await body()).includes('Du hast noch kein Backup'))

check('Keine Fehler in der Konsole', errors.length === 0, errors.join(' / '))
await browser.close()
console.log(fails ? `${fails} FEHLER` : 'ALLES OK')
process.exit(fails ? 1 : 0)
