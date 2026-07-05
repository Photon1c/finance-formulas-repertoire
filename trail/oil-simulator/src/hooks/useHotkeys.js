import { useEffect } from 'react'

/**
 * Hook for handling global keyboard shortcuts
 * Ignores keypresses when user is typing in input fields
 */
export function useHotkeys(map) {
  useEffect(() => {
    const onKeyDown = (e) => {
      // Ignore typing in inputs/textareas
      const el = e.target
      const tag = el?.tagName?.toLowerCase()
      if (tag === 'input' || tag === 'textarea' || el?.isContentEditable) {
        return
      }

      const key = e.key.toLowerCase()
      if (map[key]) {
        e.preventDefault()
        map[key](e)
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [map])
}
