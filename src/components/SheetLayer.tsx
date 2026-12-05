import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence } from 'motion/react'

/**
 * Blätter einer Ansicht direkt in den body hängen: Die Ansicht selbst liegt im
 * Wisch-Container, dessen Verschiebung „fixed“ sonst an sich bindet.
 */
export function SheetLayer({ children }: { children: ReactNode }) {
  return createPortal(<AnimatePresence>{children}</AnimatePresence>, document.body)
}
