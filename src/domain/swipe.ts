/** How far, as a share of the row's width, a slow drag must go before it counts. */
const FAR = 0.35
/** A hard flick counts sooner: this many pixels, at this speed (pixels per ms). */
const FLICK_PX = 56
const FLICK_SPEED = 0.7

/** Whether a drag of [dx] pixels over a row [width] wide counts as a swipe. Without [ms] only distance decides. */
export function isSwipe(dx: number, width: number, ms = Infinity): boolean {
  const d = Math.abs(dx)
  return d >= width * FAR || (d >= FLICK_PX && d / Math.max(1, ms) >= FLICK_SPEED)
}
