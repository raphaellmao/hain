import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { useSettings } from '../db/hooks'
import { restTimer, useRestTimer } from '../lib/restTimer'
import { beep } from '../lib/beep'
import { celebrate } from '../lib/haptics'

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

/**
 * Schwebende Pausenanzeige über der Leiste: Countdown mit Ring, ±15 s, Schließen.
 * Am Ende Ton (wenn erlaubt) und „Weiter geht’s“; verschwindet nach einer Weile von selbst.
 */
export function RestTimer() {
  const rest = useRestTimer()
  const { restSound } = useSettings()
  const [now, setNow] = useState(() => Date.now())
  const signalled = useRef<number | null>(null)

  useEffect(() => {
    if (!rest) return
    const t = window.setInterval(() => setNow(Date.now()), 250)
    const wake = () => setNow(Date.now())
    document.addEventListener('visibilitychange', wake)
    return () => {
      window.clearInterval(t)
      document.removeEventListener('visibilitychange', wake)
    }
  }, [rest])

  const left = rest ? Math.max(0, Math.ceil((rest.end - now) / 1000)) : 0
  const over = !!rest && now >= rest.end

  // Einmal pro Pause signalisieren – aber nicht, wenn die App erst lange danach wieder aufgeht
  useEffect(() => {
    if (!rest || !over || signalled.current === rest.end) return
    signalled.current = rest.end
    if (now - rest.end < 5000) {
      if (restSound) beep()
      celebrate()
    }
  }, [rest, over, now, restSound])

  // 30 s nach dem Ende von selbst weg
  useEffect(() => {
    if (rest && over && now - rest.end > 30_000) restTimer.stop()
  }, [rest, over, now])

  const share = rest ? Math.min(1, Math.max(0, 1 - (rest.end - now) / (rest.total * 1000))) : 0
  const R = 16
  const C = 2 * Math.PI * R

  return (
    <AnimatePresence>
      {rest && (
        <motion.div
          key="rest"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 16 }}
          className="fixed inset-x-0 bottom-nav z-20 flex justify-center px-4 pb-3"
          role="timer"
          aria-label={over ? 'Pause vorbei' : `Pause, noch ${fmt(left)}`}
          data-rest-timer={over ? 'vorbei' : 'laeuft'}
        >
          <div className={`flex items-center gap-1 rounded-full py-1.5 pr-1.5 pl-2 shadow-lg ring-1 ring-line ${over ? 'bg-accent text-accent-ink' : 'bg-surface-2 text-ink'}`}>
            <svg viewBox="0 0 40 40" className="size-10 shrink-0 -rotate-90" aria-hidden>
              <circle cx="20" cy="20" r={R} fill="none" stroke="currentColor" strokeOpacity={0.15} strokeWidth={4} />
              <circle cx="20" cy="20" r={R} fill="none" stroke={over ? 'currentColor' : 'var(--accent)'} strokeWidth={4} strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - share)} />
            </svg>
            <div className="min-w-0 px-1.5">
              <p className="text-[19px] leading-tight font-bold tabular-nums">{over ? 'Weiter geht’s!' : fmt(left)}</p>
              <p className={`max-w-36 truncate text-[12px] leading-tight ${over ? '' : 'text-muted'}`}>{over ? `Nächster Satz: ${rest.name}` : `Pause · ${rest.name}`}</p>
            </div>
            {!over && (
              <>
                <button type="button" onClick={() => restTimer.adjust(-15)} aria-label="Pause 15 Sekunden kürzer" className="flex h-10 min-w-11 items-center justify-center rounded-full bg-surface px-2 text-[14px] font-semibold tabular-nums">
                  −15
                </button>
                <button type="button" onClick={() => restTimer.adjust(15)} aria-label="Pause 15 Sekunden länger" className="flex h-10 min-w-11 items-center justify-center rounded-full bg-surface px-2 text-[14px] font-semibold tabular-nums">
                  +15
                </button>
              </>
            )}
            <button type="button" onClick={() => restTimer.stop()} aria-label={over ? 'Schließen' : 'Pause beenden'} className="flex size-10 items-center justify-center rounded-full text-[18px]">
              ✕
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
