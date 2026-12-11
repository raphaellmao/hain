// Workouts: Übungen unter Überschriften („Arme“, „Brust“), starten, eintragen, bearbeiten, löschen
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
const browser = await puppeteer.launch({ executablePath: EDGE, headless: 'new', userDataDir: mkdtempSync(join(tmpdir(), 'hain-workout-')), args: ['--no-first-run'] })
const page = await browser.newPage()
await page.emulate({ viewport: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36' })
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
const items = () => page.evaluate(() => [...document.querySelectorAll('[data-workout-item]')].map((li) => li.getAttribute('data-workout-item')))
const groups = () =>
  page.evaluate(() =>
    [...document.querySelectorAll('[data-workout-group]')].map((g) => ({
      name: g.getAttribute('data-workout-group'),
      head: g.querySelector('h2')?.textContent ?? '',
      cards: [...g.querySelectorAll('[data-exercise]')].map((c) => c.getAttribute('data-exercise')),
    })),
  )
const db = (fn) =>
  page.evaluate(async (src) => {
    const { db } = await import('/src/db/schema.ts')
    return new Function('db', `return (${src})(db)`)(db)
  }, fn.toString())

await page.goto(`${BASE}/#/training`, { waitUntil: 'networkidle0' })
await sleep(500)
check('Hinweis: Training in Workouts einteilen', (await body()).includes('Teil dein Training in Workouts ein'))

// ── Workout „Arme“ aus der Vorlage, angepasst ────────────────────────────────────
await tap('Workout anlegen')
await sleep(300)
await tap('💪 Arme', '[role=dialog] button')
check('Vorlage füllt Name und vier Übungen', (await page.evaluate(() => document.querySelector('input[aria-label="Name des Workouts"]').value)) === 'Arme' && (await items()).join() === 'Bizepscurls,Hammercurls,Trizepsdrücken,French Press', (await items()).join())
await tap('Hammercurls nach oben')
await tap('French Press entfernen')
await fill('input[aria-label="Übung für das Workout"]', 'Kickbacks')
await sleep(150)
await tap('„Kickbacks“ dazunehmen')
check('Umsortiert, entfernt, eigene Übung dazu', (await items()).join() === 'Hammercurls,Bizepscurls,Trizepsdrücken,Kickbacks', (await items()).join())
await shot('workout-blatt')
await tap('Workout anlegen', '[role=dialog] button[type=submit]')
await sleep(500)
const saved = await db(async (db) => {
  const w = (await db.workouts.toArray())[0]
  const ex = await db.exercises.toArray()
  return { name: w?.name, emoji: w?.emoji, names: w?.exerciseIds.map((id) => ex.find((e) => e.id === id)?.name) }
})
check('Gespeichert mit neu angelegten Übungen', saved.name === 'Arme' && saved.emoji === '💪' && saved.names.join() === 'Hammercurls,Bizepscurls,Trizepsdrücken,Kickbacks', JSON.stringify(saved))

// ── Zweites Workout „Brust“ ──────────────────────────────────────────────────────
await tap('+ Neues Workout')
await sleep(300)
await tap('🛡️ Brust', '[role=dialog] button')
await tap('Workout anlegen', '[role=dialog] button[type=submit]')
await sleep(500)
check('Zwei Workouts zum Starten', (await page.$$('[data-workout]')).length === 2)

// ── Arme starten ─────────────────────────────────────────────────────────────────
await tap('Arme starten')
await sleep(400)
let g = await groups()
check('Überschrift „💪 Arme“ mit vier Übungen in Reihenfolge', g.length === 1 && g[0].head.includes('Arme') && g[0].head.includes('💪') && g[0].cards.join() === 'Hammercurls,Bizepscurls,Trizepsdrücken,Kickbacks', JSON.stringify(g))
check('Zähler 0 / 4 Übungen', (await body()).includes('0 / 4 Übungen'))
check('Nur noch „Brust“ zum Starten', (await page.$$('[data-workout]')).length === 1 && (await body()).includes('Noch ein Workout'))

// Satz in der ersten Übung
await page.evaluate(() => {
  const card = document.querySelector('[data-exercise="Hammercurls"]')
  const input = card.querySelector('input[aria-label="Gewicht"]')
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, '16')
  input.dispatchEvent(new Event('input', { bubbles: true }))
})
await sleep(100)
await page.evaluate(() => [...document.querySelectorAll('[data-exercise="Hammercurls"] button')].find((b) => b.textContent.includes('Satz 1 eintragen')).click())
await sleep(500)
const set = await db(async (db) => (await db.workoutSets.toArray())[0])
const armeId = await db(async (db) => (await db.workouts.toArray()).find((w) => w.name === 'Arme').id)
check('Satz gehört zum Workout', set?.workoutId === armeId && set?.weight === 16, JSON.stringify(set))
check('Zähler 1 / 4 Übungen, Tag: 1 Übung · 1 Satz', (await body()).includes('1 / 4 Übungen') && (await body()).includes('1 Übung · 1 Satz'))

// Übung heute auslassen
await page.evaluate(() => [...document.querySelectorAll('[data-exercise="Kickbacks"] button')].find((b) => b.getAttribute('aria-label') === 'Heute auslassen').click())
await sleep(400)
check('„Heute auslassen“ nimmt die Karte raus', (await groups())[0].cards.join() === 'Hammercurls,Bizepscurls,Trizepsdrücken')

// Einzelne Übung dazu → eigene Überschrift
await tap('Einzelne Übung hinzufügen')
await sleep(300)
await tap('Klimmzüge', '[role=dialog] button')
await sleep(400)
g = await groups()
check('Einzelne Übung unter „Einzelne Übungen“', g.length === 2 && g[1].name === '' && g[1].head === 'Einzelne Übungen' && g[1].cards.join() === 'Klimmzüge', JSON.stringify(g))
await shot('workout-training')

// Neu laden (wie wenn iOS die App beendet): das begonnene Workout bleibt komplett
await page.reload({ waitUntil: 'networkidle0' })
await sleep(500)
g = await groups()
check(
  'Nach dem Neuladen: alles noch da (Arme ohne die ausgelassene, Klimmzüge einzeln)',
  g.length === 2 && g[0].cards.join() === 'Hammercurls,Bizepscurls,Trizepsdrücken' && g[1].cards.join() === 'Klimmzüge',
  JSON.stringify(g),
)
check('Ausgelassene Übung als „Fehlende Übungen (1)“ zurückholbar', (await page.$('[data-workout-group="Arme"] [data-missing="1"]')) !== null)

// Ohne gemerkte Liste (älterer Stand): nur die Übung mit Satz – „Fehlende Übungen“ holt den Rest
await page.evaluate(() => localStorage.removeItem('hain.training.offen'))
await page.reload({ waitUntil: 'networkidle0' })
await sleep(500)
g = await groups()
check('Ohne Liste: Arme nur mit Hammercurls, Zähler 1 / 4', g.length === 1 && g[0].cards.join() === 'Hammercurls' && (await body()).includes('1 / 4 Übungen'), JSON.stringify(g))
await tap('Fehlende Übungen (3)', '[data-workout-group="Arme"] button')
g = await groups()
check('„Fehlende Übungen (3)“ holt den Rest in Reihenfolge', g[0]?.cards.join() === 'Hammercurls,Bizepscurls,Trizepsdrücken,Kickbacks', JSON.stringify(g))

// ── Bearbeiten und löschen ───────────────────────────────────────────────────────
await tap('Arme bearbeiten')
await sleep(300)
await fill('input[aria-label="Name des Workouts"]', 'Bizeps & Trizeps')
await tap('Symbol 🔥')
await tap('Speichern', '[role=dialog] button[type=submit]')
await sleep(500)
g = await groups()
check('Umbenannt, Überschrift folgt', g[0]?.head.includes('Bizeps & Trizeps') && g[0]?.head.includes('🔥'), JSON.stringify(g))
check('Deine Workouts listet beide', await page.evaluate(() => ['🔥 Bizeps & Trizeps', '🛡️ Brust'].every((t) => !!document.querySelector(`[data-exercise-list="${t}"]`))))

await tap('Brust bearbeiten')
await sleep(300)
await tap('Löschen', '[role=dialog] button')
await sleep(300)
await tap('Löschen', '[role=alertdialog] button')
await sleep(500)
const after = await db(async (db) => ({ workouts: (await db.workouts.toArray()).filter((w) => !w.deleted).length, exercises: (await db.exercises.toArray()).filter((e) => !e.deleted).length }))
check('Brust gelöscht, Übungen bleiben', after.workouts === 1 && after.exercises >= 8, JSON.stringify(after))

// Letzte Trainings zeigen den Namen des Workouts (Satz von vor zwei Tagen)
await db(async (db) => {
  const w = (await db.workouts.toArray()).find((x) => !x.deleted)
  const d = new Date(Date.now() - 2 * 86_400_000)
  const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  await db.workoutSets.add({ id: 'alt', exerciseId: w.exerciseIds[1], date, weight: 12, reps: 10, workoutId: w.id, deleted: false, createdAt: 1, updatedAt: 1 })
})
await sleep(500)
check('Letzte Trainings: „🔥 Bizeps & Trizeps“', (await body()).includes('🔥 Bizeps & Trizeps'))

// ── Erfolg ───────────────────────────────────────────────────────────────────────
await page.goto(`${BASE}/#/erfolge`, { waitUntil: 'networkidle0' })
await sleep(700)
const earned = await page.evaluate(() => [...document.querySelectorAll('.badge-earned')].map((b) => b.textContent))
check('Erfolg „Trainingsplan“', earned.some((e) => e.includes('Trainingsplan')))

check('Keine Fehler in der Konsole', errors.length === 0, errors.join(' / '))
await browser.close()
console.log(fails ? `${fails} FEHLER` : 'ALLES OK')
process.exit(fails ? 1 : 0)
