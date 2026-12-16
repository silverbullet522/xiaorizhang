import { money } from './core.mjs'

export const privacyKey = 'hiba-private'
function readPrivacy() {
  try { return localStorage.getItem(privacyKey) === '1' } catch { return false }
}
export let masked = readPrivacy()
export function syncPrivacy() {
  const value = readPrivacy()
  if (value === masked) return false
  masked = value
  return true
}

export function setPrivacy(value) {
  if (value) localStorage.setItem(privacyKey, '1')
  else localStorage.removeItem(privacyKey)
  masked = value
}

// Mask at formatting time so labels and tooltips never contain the original numbers.
export const displayMoney = (minor, currency) => masked ? '••••' : money(minor, currency)
