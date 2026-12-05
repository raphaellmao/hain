/**
 * Nach dem Anlegen eines großen Ziels soll seine Seite gleich das Planen mit
 * Claude öffnen. Die Absicht wird hier kurz abgelegt und beim Öffnen abgeholt.
 */
let pending: string | null = null

export function setPlanIntent(goalId: string) {
  pending = goalId
}

/** true, wenn für dieses Ziel gerade geplant werden soll (nur einmal) */
export function takePlanIntent(goalId: string): boolean {
  if (pending !== goalId) return false
  pending = null
  return true
}
