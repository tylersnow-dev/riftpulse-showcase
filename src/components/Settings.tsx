import { useEffect, useRef, useState } from 'react'
import type { FilterPos } from '../useWide'

const OPTIONS: { value: FilterPos; label: string }[] = [
  { value: 'left', label: 'Left' },
  { value: 'top', label: 'Top' },
  { value: 'right', label: 'Right' },
]

/** Gear button in the header that opens a small settings panel. */
export default function Settings({ pos, setPos }: { pos: FilterPos; setPos: (p: FilterPos) => void }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const close = (e: Event) => { if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', close)
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', close) }
  }, [open])
  return (
    <div className="settings" ref={ref}>
      <button className="gear" aria-label="Settings" aria-expanded={open} onClick={() => setOpen(o => !o)}>
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden><path fill="currentColor" d="M19.4 13a7.5 7.5 0 0 0 0-2l2.1-1.6-2-3.4-2.5 1a7.4 7.4 0 0 0-1.7-1L15 3.3h-4L10.6 6a7.4 7.4 0 0 0-1.7 1l-2.5-1-2 3.4L6.6 11a7.5 7.5 0 0 0 0 2l-2.1 1.6 2 3.4 2.5-1c.5.4 1.1.7 1.7 1l.4 2.7h4l.4-2.7c.6-.3 1.2-.6 1.7-1l2.5 1 2-3.4zM13 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7z" transform="translate(-1 0)" /></svg>
      </button>
      {open && (
        <div className="settings-panel" role="dialog" aria-label="Settings">
          <h3>Settings</h3>
          <div className="setting">
            <span>Leagues and dates</span>
            <div className="segmented" role="radiogroup">
              {OPTIONS.map(o => (
                <button key={o.value} role="radio" aria-checked={pos === o.value} className={pos === o.value ? 'on' : ''} onClick={() => setPos(o.value)}>{o.label}</button>
              ))}
            </div>
            <p className="muted small">On a phone or narrow window they always sit at the top.</p>
          </div>
        </div>
      )}
    </div>
  )
}
