/**
 * Kurzes haptisches Feedback.
 * - Android: Vibration API
 * - iOS 18+: Safari löst beim Umschalten eines <input type="checkbox" switch> eine
 *   Haptik aus. Wir schalten dafür ein unsichtbares Element über sein Label um.
 */
let label: HTMLLabelElement | null = null

function ensureSwitch() {
  if (label) return label
  const input = document.createElement('input')
  input.type = 'checkbox'
  input.setAttribute('switch', '')
  input.id = 'satzbuch-haptic'
  input.setAttribute('aria-hidden', 'true')
  input.tabIndex = -1
  input.style.cssText = 'position:fixed;opacity:0;pointer-events:none;width:1px;height:1px;left:-10px;top:-10px'
  label = document.createElement('label')
  label.htmlFor = input.id
  label.setAttribute('aria-hidden', 'true')
  label.style.cssText = 'position:fixed;opacity:0;pointer-events:none;width:1px;height:1px;left:-10px;top:-10px'
  document.body.append(input, label)
  return label
}

export function haptic(kind: 'light' | 'success' = 'light') {
  try {
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator && typeof navigator.vibrate === 'function') {
      navigator.vibrate(kind === 'success' ? [12, 60, 18] : 8)
      return
    }
    const l = ensureSwitch()
    l.click()
    if (kind === 'success') setTimeout(() => l.click(), 90)
  } catch {
    /* Haptik ist nur ein Extra */
  }
}
