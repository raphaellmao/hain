// Feste Testuhr: Tests, die von Wochentag oder Uhrzeit abhängen, laufen immer an einem
// Mittwochmittag – im Browser und im Testskript dieselbe Zeit, die von dort normal weiterläuft.
// (Sonst schlagen sie sonntags oder kurz nach Mitternacht fehl, ohne dass die App etwas falsch macht.)

/** Mittwoch, 9. Dezember 2026, 12:00 Uhr Ortszeit */
export const TESTZEIT = '2026-12-09T12:00:00'

const start = Date.now()
const versatz = Date.parse(TESTZEIT) - start

/** „Jetzt“ im Testskript, passend zur Uhr im Browser */
export const jetzt = () => new Date(Date.now() + versatz)

/** Browseruhr auf die Testzeit stellen – vor dem ersten page.goto aufrufen */
export async function festeUhr(page, zeit = TESTZEIT) {
  await page.evaluateOnNewDocument((zeit) => {
    const RealDate = Date
    // Der Versatz wird einmal festgelegt und gilt für alle weiteren Seitenaufrufe dieses Tabs
    let shift = Number(sessionStorage.getItem('hain.testuhr'))
    if (!sessionStorage.getItem('hain.testuhr')) {
      shift = RealDate.parse(zeit) - RealDate.now()
      sessionStorage.setItem('hain.testuhr', String(shift))
    }
    class TestDate extends RealDate {
      constructor(...a) {
        if (a.length === 0) super(RealDate.now() + shift)
        else super(...a)
      }
      static now() {
        return RealDate.now() + shift
      }
    }
    window.Date = TestDate
  }, zeit)
}
