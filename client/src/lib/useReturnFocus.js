import { useEffect, useRef, useState } from 'react'

// When a window or side panel closes, put the keyboard focus back on what opened it (a card,
// a button), so a keyboard or screen-reader user does not land back at the top of the page.
// The opener is noted on the first render, before the window moves the focus into itself.
// The focus moves back a moment after closing, and only if the window really closed: in
// development React mounts every component twice, and that must not pull the focus out early.
export function useReturnFocus() {
  const [opener] = useState(() => (typeof document === 'undefined' ? null : document.activeElement))
  const open = useRef(false)

  useEffect(() => {
    open.current = true
    return () => {
      open.current = false
      setTimeout(() => {
        if (open.current) return // mounted again: still open
        if (opener && opener !== document.body && opener.isConnected && typeof opener.focus === 'function') opener.focus()
      }, 0)
    }
  }, [opener])
}
