import { type RefObject, useEffect } from 'react'

/** Pressing "/" anywhere puts the cursor in the page's main field. */
export function useSlashKey(ref: RefObject<HTMLElement>) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement).closest?.('input, textarea, select, [role=dialog]')) return
      e.preventDefault()
      ref.current?.focus()
    }
    addEventListener('keydown', h)
    return () => removeEventListener('keydown', h)
  }, [ref])
}
