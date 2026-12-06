/**
 * Kurzer Signalton ohne Audiodatei (Web Audio). Safari erlaubt Ton nur, wenn der
 * AudioContext bei einer Berührung gestartet wurde – deshalb `primeAudio()` beim
 * Eintragen des Satzes, `beep()` dann am Ende der Pause.
 */
let ctx: AudioContext | null = null

export function primeAudio() {
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AC) return
    ctx ??= new AC()
    if (ctx.state === 'suspended') void ctx.resume()
  } catch {
    ctx = null
  }
}

/** Zwei kurze, helle Töne */
export function beep() {
  if (!ctx || ctx.state !== 'running') return
  const t0 = ctx.currentTime
  for (const [i, freq] of [880, 1320].entries()) {
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.value = freq
    const t = t0 + i * 0.22
    gain.gain.setValueAtTime(0.0001, t)
    gain.gain.exponentialRampToValueAtTime(0.35, t + 0.02)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.18)
    osc.connect(gain).connect(ctx.destination)
    osc.start(t)
    osc.stop(t + 0.2)
  }
}
