import { useLayoutEffect, useRef, type ReactNode, type TouchEvent } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'

type Gesture = {
  x: number
  y: number
  time: number
  dragging: boolean
  table: Element | null
}

type Props = {
  children: ReactNode
  label: string
  kind: 'player' | 'play' | 'match'
  backTo: string
  returnThroughHistory: boolean
  inactive?: boolean
  onSwipeLeft?: () => void
}

export default function SwipeSheet({ children, label, kind, backTo, returnThroughHistory, inactive, onSwipeLeft }: Props) {
  const navigate = useNavigate()
  const { search } = useLocation()
  const sheet = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    if (kind === 'match' && sheet.current && !new URLSearchParams(search).has('focus')) {
      sheet.current.scrollTop = 0
    }
  }, [kind, search])
  const gesture = useRef<Gesture | null>(null)
  const closing = useRef(false)

  function close(panel: HTMLElement) {
    if (closing.current) return
    closing.current = true
    const back = () => {
      if (!panel.isConnected) return
      if (returnThroughHistory) navigate(-1)
      else navigate(backTo, { replace: true })
    }
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return back()
    const animation = panel.animate([
      { transform: getComputedStyle(panel).transform },
      { transform: 'translateX(100vw)' },
    ], { duration: 210, easing: 'ease-out', fill: 'forwards' })
    animation.onfinish = back
  }

  function cancel(panel: HTMLElement) {
    gesture.current = null
    panel.style.removeProperty('transform')
    panel.classList.remove('dragging')
  }

  function begin(event: TouchEvent<HTMLElement>) {
    const target = event.target as HTMLElement
    const finger = event.touches[0]
    // Leave the screen edge to Safari's native history gesture.
    if (closing.current || event.touches.length !== 1 || finger.clientX < 25 ||
        target.closest('input, textarea, select, .hscroll, .segmented')) {
      cancel(event.currentTarget)
      return
    }
    gesture.current = {
      x: finger.clientX, y: finger.clientY, time: event.timeStamp,
      dragging: false, table: target.closest('.table-card')
    }
  }

  function move(event: TouchEvent<HTMLElement>) {
    const start = gesture.current
    if (!start) return
    const panel = event.currentTarget
    const dx = event.touches[0].clientX - start.x
    const dy = Math.abs(event.touches[0].clientY - start.y)
    if (!start.dragging) {
      if (Math.max(Math.abs(dx), dy) < 10) return
      if (Math.abs(dx) < dy * 1.5) return cancel(panel)
      if (dx < 0) {
        if (onSwipeLeft && !start.table) return
        return cancel(panel)
      }
      if (start.table && start.table.scrollLeft > 0) return cancel(panel)
      start.dragging = true
      panel.classList.add('dragging')
    }
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      panel.style.transform = 'translateX(' + Math.max(0, dx) + 'px)'
    }
  }

  function end(event: TouchEvent<HTMLElement>) {
    const start = gesture.current
    gesture.current = null
    if (!start) return
    const distance = event.changedTouches[0].clientX - start.x
    if (!start.dragging) {
      if (distance < -65 && Math.abs(event.changedTouches[0].clientY - start.y) < -distance * 0.5) {
        onSwipeLeft?.()
      }
      return
    }
    const speed = distance / Math.max(1, event.timeStamp - start.time)
    const panel = event.currentTarget
    if (distance > panel.clientWidth * 0.3 || (distance > 60 && speed > 0.5)) close(panel)
    else cancel(panel)
  }

  return <section ref={sheet} className={`swipe-sheet ${kind}-sheet`} aria-label={label} inert={inactive}
    onTouchStart={begin} onTouchMove={move} onTouchEnd={end}
    onTouchCancel={event => cancel(event.currentTarget)}
    onClickCapture={event => {
      if (!(event.target as HTMLElement).closest(kind === 'play' ? 'a.return' : 'a.back')) return
      event.preventDefault()
      event.stopPropagation()
      close(event.currentTarget)
    }}>
    <div className="sheet-content">{children}</div>
  </section>
}
