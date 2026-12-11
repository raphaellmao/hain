// Ziele: Wochen-/Monatsziele, großes Ziel mit Claude-Plan, Auftrag als To-do – über die echte Oberfläche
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
const browser = await puppeteer.launch({ executablePath: EDGE, headless: 'new', userDataDir: mkdtempSync(join(tmpdir(), 'hain-ziele-')), args: ['--no-first-run'] })
const page = await browser.newPage()
await page.emulate({ viewport: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36' })
const errors = []
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
page.on('console', (m) => {
  if (m.type() === 'error' && !/favicon|404/.test(m.text())) errors.push(`console: ${m.text()}`)
})
const shot = (name) => page.screenshot({ path: join(OUT, `${name}.png`) })
// textContent statt innerText: unabhängig von CSS-Großschreibung
const body = () => page.evaluate(() => document.body.textContent)
/** Knopf (oder anderes Element) mit diesem Text bzw. aria-label antippen */
const tap = async (text, sel = 'button, a') => {
  const ok = await page.evaluate(
    (t, s) => {
      const el = [...document.querySelectorAll(s)].find((x) => !x.disabled && (x.getAttribute('aria-label') === t || x.textContent.trim().includes(t)))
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
      const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, v)
      el.dispatchEvent(new Event('input', { bubbles: true }))
    },
    sel,
    value,
  )

await page.goto(`${BASE}/`, { waitUntil: 'networkidle0' })
await sleep(500)

// ── Navigation ────────────────────────────────────────────────────────────────
const tabs = await page.evaluate(() => [...document.querySelectorAll('nav button')].map((b) => b.textContent.trim()))
check('Reiter: Heute, To-dos, Ziele, Training, Garten, Erfolge', tabs.join(',') === 'Heute,To-dos,Ziele,Training,Garten,Erfolge', tabs.join(','))
await tap('Einstellungen')
check('Zahnrad öffnet die Einstellungen', page.url().endsWith('#/einstellungen') && (await body()).includes('Backup'))
await tap('Zurück')
await page.goto(`${BASE}/#/ziele`, { waitUntil: 'networkidle0' })
await sleep(500)
check('Ziele: leer mit Hinweisen', (await body()).includes('Noch kein Wochenziel'))

// ── Wochenziel mit Zahl ─────────────────────────────────────────────────────────
await tap('Wochenziel hinzufügen')
await fill('input[aria-label="Ziel"]', 'Gym')
await page.evaluate(() => [...document.querySelectorAll('[role=dialog] input[type=checkbox]')][0].click())
await sleep(200)
await fill('input[aria-label="Zielzahl"]', '3')
// „Gym“ schlägt automatisches Zählen vor – hier geht es ums Zählen von Hand
check('„Gym“: Automatisch zählen vorgeschlagen', await page.evaluate(() => document.querySelector('[aria-label="Wie gezählt wird"] [aria-checked="true"]')?.textContent.includes('Training')))
await page.evaluate(() => [...document.querySelectorAll('[aria-label="Wie gezählt wird"] [role=radio]')].find((b) => b.textContent.includes('Von Hand')).click())
await sleep(100)
await tap('Ziel setzen')
await sleep(400)
check('Wochenziel „Gym“ mit 0 / 3 Mal', (await body()).includes('0 / 3 Mal'))
for (let i = 0; i < 3; i++) await tap('Gym: eins mehr')
await sleep(300)
check('Dreimal + → erreicht', (await body()).includes('3 / 3 Mal'))
check('Meldung „Wochenziel erreicht“', (await body()).includes('Wochenziel erreicht'))

// ── Monatsziel zum Abhaken ─────────────────────────────────────────────────────
await tap('Monatsziel hinzufügen')
await fill('input[aria-label="Ziel"]', 'Ein Buch lesen')
await tap('Ziel setzen')
await sleep(400)
await tap('Ein Buch lesen erreicht')
const checked = await page.evaluate(() => document.querySelector('[aria-label="Ein Buch lesen erreicht"]')?.getAttribute('aria-checked'))
check('Monatsziel abgehakt', checked === 'true', checked)

// ── Jahresziel mit Zahl (Beispiel antippen) ───────────────────────────────────
await tap('Jahresziel hinzufügen')
await sleep(300)
check('Blatt „Jahresziel“ mit drei Zeiträumen', (await page.evaluate(() => document.querySelector('[role=dialog] h2')?.textContent)) === 'Jahresziel' && (await page.$$('[role=dialog] [aria-label="Zeitraum"] button')).length === 3)
await tap('1000 km laufen', '[role=dialog] button')
await tap('Ziel setzen')
await sleep(400)
const year = await page.evaluate(() => {
  const sec = document.querySelector('section[aria-labelledby="ziele-jahr"]')
  return { head: sec?.querySelector('h2')?.textContent ?? '', text: sec?.textContent ?? '', rows: sec?.querySelectorAll('[data-period-goal]').length ?? 0 }
})
check('Jahresziel unter „Dieses Jahr“ mit 0 / 1.000 km', year.head.includes('Dieses Jahr') && year.rows === 1 && year.text.includes('0 / 1.000 km'), JSON.stringify(year))
const stored = await page.evaluate(async () => {
  const { db } = await import('/src/db/schema.ts')
  return (await db.periodGoals.toArray()).find((g) => g.scope === 'jahr')
})
check('Gespeichert: Zeitraum = 1. Januar', stored?.period === `${new Date().getFullYear()}-01-01` && stored?.target === 1000 && stored?.unit === 'km', JSON.stringify(stored))

// ── Vorausplanen (hängt vom Datum ab: Wochenende, letzte Monatswoche, Dezember) ──
const ahead = await page.evaluate(async () => {
  const { canPlanAhead, periodOf, shiftPeriod } = await import('/src/domain/periodGoals.ts')
  const { logicalToday } = await import('/src/domain/dates.ts')
  const t = logicalToday(new Date(), 0)
  return Object.fromEntries(['woche', 'monat', 'jahr'].map((s) => [s, { can: canPlanAhead(s, t), next: shiftPeriod(s, periodOf(s, t), 1) }]))
})
for (const scope of ['woche', 'monat', 'jahr']) {
  const shown = (await page.$(`[data-plan-ahead="${scope}"]`)) !== null
  check(`Planungsblock ${scope}: ${ahead[scope].can ? 'sichtbar' : 'verborgen'}`, shown === ahead[scope].can)
}
const planScope = ['jahr', 'woche', 'monat'].find((s) => ahead[s].can)
if (planScope) {
  await page.evaluate((s) => document.querySelector(`[data-plan-ahead="${s}"] button[aria-label$="planen"]`).click(), planScope)
  await sleep(400)
  const head = await page.evaluate(() => document.querySelector('[role=dialog] h2')?.textContent ?? '')
  check('Blatt „… für <nächster Zeitraum>“ ohne Zeitraum-Umschalter', head.includes(' für ') && (await page.$$('[role=dialog] [aria-label="Zeitraum"] button')).length === 0, head)
  await fill('input[aria-label="Ziel"]', 'Vorausgeplant')
  await tap('Ziel setzen')
  await sleep(400)
  const planned = await page.evaluate(async () => {
    const { db } = await import('/src/db/schema.ts')
    return (await db.periodGoals.toArray()).find((g) => g.title === 'Vorausgeplant')
  })
  check('Gespeichert für den nächsten Zeitraum', planned?.scope === planScope && planned?.period === ahead[planScope].next, JSON.stringify(planned))
  check('Steht im Planungsblock, nicht bei den aktuellen', (await page.$(`[data-plan-ahead="${planScope}"] [data-upcoming-goal="Vorausgeplant"]`)) !== null && (await page.$('[data-period-goal="Vorausgeplant"]')) === null)
  await shot('ziele-vorausplanen')
} else console.log('     (heute ist kein Zeitraum zum Vorausplanen – übersprungen)')

// Vorwoche mit offenem Ziel → übernehmen
await page.evaluate(async () => {
  const { periodOf, shiftPeriod } = await import('/src/domain/periodGoals.ts')
  const { logicalToday } = await import('/src/domain/dates.ts')
  const prev = shiftPeriod('woche', periodOf('woche', logicalToday(new Date(), 0)), -1)
  await (await import('/src/db/goalsRepo.ts')).savePeriodGoal({ title: 'Arzttermin machen', scope: 'woche', period: prev })
})
await sleep(500)
check('Vorwoche: 0 von 1 erreicht', (await body()).includes('Letzte Woche: 0 von 1 erreicht'))
await tap('Offenes übernehmen')
await sleep(400)
check('Offenes Ziel in diese Woche übernommen', (await page.$$('[data-period-goal="Arzttermin machen"]')).length === 1)
await shot('ziele-uebersicht')

// ── Großes Ziel ─────────────────────────────────────────────────────────────────
await tap('Großes Ziel anlegen')
await sleep(300)
check('Formular für ein großes Ziel', (await body()).includes('Was willst du erreichen?'))
await fill('input[aria-label="Ziel"]', 'Halbmarathon laufen')
await tap('in 6 Monate')
await fill('textarea[aria-label="Ausgangslage"]', 'Ich laufe 5 km.')
await tap('3 Stunden')
await tap('Weiter: Plan erarbeiten')
await sleep(700)
check('Danach öffnet sich gleich das Planen mit Claude', (await body()).includes('Plan mit Claude erarbeiten'))
await tap('Anfrage ansehen')
const prompt = await page.evaluate(() => document.querySelector('[role=dialog] pre')?.textContent ?? '')
check('Anfrage enthält Ziel, Ausgangslage, Zeit und Format', ['Ziel: Halbmarathon laufen', 'Wo ich gerade stehe: Ich laufe 5 km.', 'Zeit pro Woche: 3 Stunden', 'HAIN-PLAN', 'Rückfragen'].every((t) => prompt.includes(t)))
await shot('ziele-claude-blatt')
const ANSWER = `Klasse, hier dein Plan:

\`\`\`
HAIN-PLAN
## Basis legen | bis 2027-02-28
- Laufschuhe kaufen
- **Dreimal** pro Woche 30 Minuten laufen
- Lauftreff ausprobieren
## Aufbau | bis 2027-05-31
- Langen Lauf auf 15 km steigern
- Testlauf über 18 km
\`\`\``
await fill('textarea[aria-label="Antwort von Claude"]', ANSWER)
await sleep(300)
check('Vorschau: 2 Etappen · 5 Aufträge erkannt', (await body()).includes('2 Etappen · 5 Aufträge erkannt'))
await tap('Plan übernehmen (5 Aufträge)')
await sleep(600)
const ms = await page.evaluate(() => [...document.querySelectorAll('[data-milestone]')].map((m) => `${m.dataset.milestone}:${m.querySelectorAll('[data-task]').length}`))
check('Plan steht: Basis legen (3), Aufbau (2)', ms.join(',') === 'Basis legen:3,Aufbau:2', ms.join(','))
check('Markdown-Fettdruck entfernt', (await body()).includes('Dreimal pro Woche 30 Minuten laufen'))
check('Fortschritt 0 %', (await body()).includes('0 von 5 Aufträgen erledigt'))

// Auftrag in die Woche legen und dort abhaken
await tap('Laufschuhe kaufen', 'button')
await tap('Diese Woche erledigen')
await sleep(300)
check('Auftrag liegt in den To-dos dieser Woche', (await body()).includes('in den To-dos dieser Woche'))
const goalUrl = page.url()
await page.goto(`${BASE}/#/todos`, { waitUntil: 'networkidle0' })
await sleep(500)
check('To-do mit Ziel-Symbol', (await body()).includes('🎯 Laufschuhe kaufen'))
await tap('🎯 Laufschuhe kaufen erledigt')
await sleep(800)
await page.goto(goalUrl, { waitUntil: 'networkidle0' })
await sleep(500)
const taskDone = await page.evaluate(() => document.querySelector('[aria-label="Laufschuhe kaufen erledigt"]')?.getAttribute('aria-checked'))
check('To-do abgehakt → Auftrag erledigt', taskDone === 'true', taskDone)
check('Fortschritt 20 %', (await body()).includes('1 von 5 Aufträgen erledigt'))

// Auftrag direkt abhaken; Etappe fertig
await tap('Dreimal pro Woche 30 Minuten laufen erledigt')
await tap('Lauftreff ausprobieren erledigt')
await sleep(300)
check('Etappe geschafft', (await body()).includes('Etappe geschafft: Basis legen'))
await shot('ziele-detail')

// Überarbeiten: Erledigtes geht mit [x] in die Anfrage
await tap('✨ Plan mit Claude überarbeiten')
await tap('Anfrage ansehen')
const revise = await page.evaluate(() => document.querySelector('[role=dialog] pre')?.textContent ?? '')
check('Überarbeiten: Plan mit [x] und Fortschritt', revise.includes('- [x] Laufschuhe kaufen') && revise.includes('3 von 5 Aufträgen'))
await page.keyboard.press('Escape')
await sleep(400)

// Selbst bearbeiten: Text ändern
await tap('Plan als Text bearbeiten')
const text = await page.evaluate(() => document.querySelector('textarea[aria-label="Plan"]').value)
await fill('textarea[aria-label="Plan"]', `${text}\n## Wettkampf\n- Halbmarathon anmelden`)
await tap('Speichern')
await sleep(500)
check('Von Hand ergänzte Etappe', (await page.$$('[data-milestone="Wettkampf"]')).length === 1)
check('Erledigtes bleibt erledigt', (await body()).includes('3 von 6 Aufträgen erledigt'))

// Ziel erreicht
await page.evaluate(async (id) => {
  const { db } = await import('/src/db/schema.ts')
  const g = await db.bigGoals.get(id)
  await db.bigGoals.update(id, { milestones: g.milestones.map((m) => ({ ...m, tasks: m.tasks.map((t) => ({ ...t, done: true })) })) })
}, goalUrl.split('/').pop())
await sleep(500)
await tap('🏔️ Ziel erreicht!')
await sleep(400)
check('Ziel als erreicht markiert', (await body()).includes('Erreicht am'))
await page.goto(`${BASE}/#/ziele`, { waitUntil: 'networkidle0' })
await sleep(500)
check('Erreichte Ziele zugeklappt', (await body()).includes('Erreicht (1)'))

// ── Erfolge ─────────────────────────────────────────────────────────────────────
await page.goto(`${BASE}/#/erfolge`, { waitUntil: 'networkidle0' })
await sleep(700)
const t = await body()
check('Erfolge: Kategorie Ziele & Training', t.toUpperCase().includes('ZIELE & TRAINING'))
const earned = await page.evaluate(() => [...document.querySelectorAll('.badge-earned')].map((b) => b.textContent))
check('Erfolge Gipfel, Volltreffer?, Etappe freigeschaltet', ['Gipfel', 'Etappe geschafft', 'Großer Plan'].every((n) => earned.some((e) => e.includes(n))), earned.filter((e) => /Gipfel|Etappe|Plan/.test(e)).join(' | '))

check('Keine Fehler in der Konsole', errors.length === 0, errors.join(' / '))
await browser.close()
console.log(fails ? `${fails} FEHLER` : 'ALLES OK')
process.exit(fails ? 1 : 0)
