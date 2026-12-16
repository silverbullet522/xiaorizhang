export const allowsMotion = matchMedia('(prefers-reduced-motion: no-preference)')
const active = new Map()

export function playMotion(node, keyframes, duration = 180) {
  if (!allowsMotion.matches || !node?.animate) return null
  active.get(node)?.cancel()
  const animation = node.animate(keyframes, { duration, easing: 'cubic-bezier(.2, .7, .3, 1)' })
  active.set(node, animation)
  const release = () => {
    if (active.get(node) === animation) active.delete(node)
  }
  animation.finished.then(release, release)
  return animation
}

// Keep the end state in layout while the updated ledger is being read. A plain
// animation reverts to the old height for a frame when its promise resolves.
export async function collapseEntry(row) {
  const day = row.closest('.day-card')
  const target = day && row.parentElement.childElementCount === 1 ? day : row
  const height = target.offsetHeight + 'px'
  target.style.height = '0px'
  await playMotion(target, [
    { height, opacity: 1 },
    { height: '0px', opacity: 0, transform: 'translateX(-12px)' }
  ], 155)?.finished.catch(() => {})
}

// Never grow the gap during elastic overscroll. After repeated or bulk
// deletions, keep at least half the viewport available for actual content.
export function remainingDeletionHeight(held, scrollY, viewport, bottom) {
  if (scrollY <= 0 || bottom >= viewport) return ''
  return Math.round(Math.min(held, scrollY + viewport, scrollY + bottom + viewport / 2)) + 'px'
}

allowsMotion.addEventListener?.('change', () => {
  if (!allowsMotion.matches) for (const animation of active.values()) animation.cancel()
})

export function readMeters(root) {
  if (!allowsMotion.matches) return null
  const values = new Map()
  for (const meter of root.querySelectorAll('[data-meter]')) {
    const axis = meter.dataset.axis === 'y' ? 'height' : 'width'
    const full = meter.parentElement.getBoundingClientRect()[axis]
    if (full) values.set(meter.dataset.meter, meter.getBoundingClientRect()[axis] / full)
  }
  return values
}

// Preserve only the already formatted, visible value. Never animate a privacy change.
export function readAmounts(root) {
  if (!allowsMotion.matches) return null
  return new Map(Array.from(root.querySelectorAll('[data-roll]'), node =>
    [node.dataset.roll, node.dataset.final ?? node.textContent]))
}

export function rollAmounts(root, previous) {
  if (!previous?.size || !allowsMotion.matches) return
  for (const node of root.querySelectorAll('[data-roll]')) {
    const from = previous.get(node.dataset.roll)
    const to = node.textContent
    if (!from || from === to || !/\d/.test(from) || !/\d/.test(to) || !node.animate) continue
    const digits = node.lastChild
    if (digits?.nodeType !== Node.TEXT_NODE) continue
    const wheel = document.createElement('span')
    wheel.className = 'rolling-total'
    const incoming = document.createElement('span')
    incoming.textContent = digits.data
    const outgoing = document.createElement('span')
    outgoing.textContent = from.replace(/^[^0-9]+/, '')
    outgoing.setAttribute('aria-hidden', 'true')
    wheel.append(incoming, outgoing)
    node.dataset.final = to
    digits.replaceWith(wheel)
    const shift = y => ({ transform: 'translateY(' + y + '%)', opacity: y ? 0 : 1 })
    playMotion(outgoing, [shift(0), shift(-95)], 230)
    const animation = playMotion(incoming, [shift(95), shift(0)], 245)
    const finish = () => {
      wheel.replaceWith(digits)
      delete node.dataset.final
    }
    animation.finished.then(finish, finish)
  }
}

// The database write has succeeded. A repeat entry should be immediately editable.
export async function stampSaved(form, landmark, visitor, repeat = false) {
  if (!allowsMotion.matches || !form.animate) return
  const sheet = form.closest('dialog')
  const seal = document.createElement('div')
  seal.className = 'saved-stamp'
  seal.setAttribute('aria-hidden', 'true')
  seal.innerHTML = `<span>${landmark}<svg viewBox="0 0 24 24" width="20" height="20"><path d="M5 12l5 5L20 6" stroke="currentColor" stroke-width="3.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg></span>${visitor}`
  sheet.append(seal)
  if (!repeat) form.inert = true
  const effect = playMotion(seal, [
    { opacity: 0, transform: 'scale(1.55) rotate(-21deg)' },
    { opacity: 1, transform: 'scale(.87) rotate(-12deg)', offset: .34 },
    { opacity: 1, transform: 'scale(1) rotate(-12deg)', offset: .57 },
    { opacity: 1, transform: 'scale(1) rotate(-12deg)', offset: .91 },
    { opacity: 0, transform: 'scale(.97) rotate(-12deg)' }
  ], repeat ? 400 : 300)
  await effect.finished.catch(() => {})
  seal.remove()
  if (!repeat && form.isConnected && sheet.open) {
    await playMotion(sheet, [{ opacity: 1 }, { opacity: 0, transform: 'translateY(14px)' }], 100)?.finished.catch(() => {})
  }
}

export function transitionMeters(root, previous) {
  if (!previous?.size || !allowsMotion.matches) return
  for (const meter of root.querySelectorAll('[data-meter]')) {
    const from = previous.get(meter.dataset.meter) ?? 0
    const to = Number(meter.dataset.level)
    if (Math.abs(to - from) < .004 || !meter.getClientRects().length) continue
    const scale = meter.dataset.axis === 'y' ? 'scaleY' : 'scaleX'
    playMotion(meter, [{ transform: scale + '(' + from + ')' }, { transform: scale + '(' + to + ')' }], 210)
    const train = meter.parentElement.querySelector('.budget-rail svg')
    if (train) playMotion(train, [from, to].map(value => ({ left: value * 100 + '%' })), 210)
  }
}

export function animateCategory(tile, panel) {
  if (!allowsMotion.matches) return
  const glyph = tile?.querySelector('.category-icon')
  if (glyph) {
    const style = getComputedStyle(glyph)
    playMotion(glyph, [
      { color: style.getPropertyValue('--icon-inactive').trim(), transform: 'scale(.94)' },
      { color: style.color, transform: 'scale(1.04)', offset: .65 },
      { color: style.color, transform: 'scale(1)' }
    ], 180)
  }
  playMotion(panel, [
    { clipPath: 'inset(0 0 100% 0)', opacity: .5, transform: 'translateY(-4px)' },
    { clipPath: 'inset(0)', opacity: 1, transform: 'translateY(0)' }
  ])
}
