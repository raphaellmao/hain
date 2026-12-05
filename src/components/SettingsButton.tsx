import { navigate, paths } from '../app/router'
import { IconGear } from './icons'

/** Zahnrad oben rechts – die Einstellungen haben keinen eigenen Reiter mehr */
export function SettingsButton({ className = '' }: { className?: string }) {
  return (
    <button
      type="button"
      onClick={() => navigate(paths.settings)}
      aria-label="Einstellungen"
      className={`flex size-11 shrink-0 items-center justify-center rounded-full text-muted transition-colors active:bg-surface-2 ${className}`}
    >
      <IconGear width={24} height={24} />
    </button>
  )
}
