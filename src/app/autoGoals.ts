/**
 * Rückmeldung, wenn ein neuer Satz ein automatisch zählendes Ziel („Gym 3 Mal“)
 * erreicht: vorher/nachher aus den Sätzen berechnen, nichts speichern.
 */
import { db } from '../db/schema'
import { isReached, SCOPE_TEXT, withAutoAmounts } from '../domain/periodGoals'
import type { WorkoutSet } from '../domain/types'
import { celebrate } from '../lib/haptics'
import { showToast } from '../lib/toast'

export async function cheerAutoGoals(added: WorkoutSet): Promise<void> {
  const goals = (await db.periodGoals.toArray()).filter((g) => !g.deleted && g.auto === 'training')
  if (goals.length === 0) return
  const sets = (await db.workoutSets.toArray()).filter((s) => !s.deleted)
  const before = withAutoAmounts(goals, sets.filter((s) => s.id !== added.id).map((s) => s.date))
  const after = withAutoAmounts(goals, sets.map((s) => s.date))
  const reached = after.filter((g, i) => isReached(g) && !isReached(before[i]))
  if (reached.length === 0) return
  celebrate()
  const g = reached[0]
  showToast(`${SCOPE_TEXT[g.scope].goal} erreicht: ${g.title}`, g.scope === 'jahr' ? '🏆' : '🎯', 3800)
}
