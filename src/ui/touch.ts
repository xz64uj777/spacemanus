import type { Action, Input } from '../engine/input'

/** Inside this radius the stick reports no thrust, so a resting thumb cannot push the ship around. */
export const STICK_DEAD_ZONE = 0.14

/** Thrust buttons driven by a tap rather than a hold: one tap engages, lifting the thumb ends it. */
export const LATCH_ACTIONS: readonly Action[] = ['jump', 'descend', 'sprint', 'brake']

/** Each group is one axis; engaging a member releases the other so the ship never fights itself. */
const LATCH_GROUPS: Partial<Record<Action, readonly Action[]>> = {
  jump: ['jump', 'descend'],
  descend: ['jump', 'descend'],
  sprint: ['sprint', 'brake'],
  brake: ['sprint', 'brake'],
}

/** Hold the pointer on `btn`, ignoring browsers that refuse capture, so the tap never gets stuck on. */
function capture(btn: HTMLElement, pointerId: number): void {
  try {
    btn.setPointerCapture(pointerId)
  } catch {
    // Some pointer origins (synthetic or already-cancelled) cannot be captured; the window release still ends the tap.
  }
}

export function isLatching(action: Action): boolean {
  return LATCH_ACTIONS.includes(action)
}

/** One latch that changed state: the button and whether it is now engaged. */
export type LatchChange = [action: Action, on: boolean]

/** Latch state behind the touch thrust buttons, kept free of the DOM so it tests on its own. */
export class TouchLatches {
  private readonly engaged = new Set<Action>()

  get(action: Action): boolean {
    return this.engaged.has(action)
  }

  /** Flip `action` and report every latch that changed, so the caller can sync input and the buttons. */
  toggle(action: Action): LatchChange[] {
    const on = !this.engaged.delete(action)
    const changes: LatchChange[] = [[action, on]]
    if (on) {
      for (const other of LATCH_GROUPS[action] ?? []) {
        if (this.engaged.delete(other)) changes.push([other, false])
      }
      this.engaged.add(action)
    }
    return changes
  }

  /** End a tap: release `action` and report which buttons were lit. */
  release(action: Action): Action[] {
    return this.engaged.delete(action) ? [action] : []
  }

  /** Release everything and report which buttons were lit. */
  clear(): Action[] {
    const was = [...this.engaged]
    this.engaged.clear()
    return was
  }
}

/**
 * Turn a raw stick offset into move intent. `x` is strafe, `y` is forward, and 1 is the ring edge.
 * The dead zone absorbs thumb jitter, and a pull that is mostly on one axis zeroes the other, so
 * pulling straight back is pure retro-thrust instead of reverse plus an accidental strafe.
 */
export function shapeStick(x: number, y: number): { x: number; y: number } {
  if (Math.hypot(x, y) < STICK_DEAD_ZONE) return { x: 0, y: 0 }
  if (Math.abs(y) > 0.5 && Math.abs(y) > Math.abs(x) * 2) return { x: 0, y }
  if (Math.abs(x) > 0.5 && Math.abs(x) > Math.abs(y) * 2) return { x, y: 0 }
  return { x, y }
}

/**
 * On-screen touch controls: a floating stick on the left half, drag-to-look on the right half,
 * and tap-only RISE / FALL / BOOST / BRAKE buttons. Enabled automatically on the first touch.
 */
export class TouchControls {
  private stickId: number | null = null
  private lookId: number | null = null
  private origin = { x: 0, y: 0 }
  private last = { x: 0, y: 0 }
  private readonly latches = new TouchLatches()
  private readonly latched = new Map<Action, HTMLElement>()
  /** Fingertips held down on a thrust button, so a release outside the button can still end it. */
  private readonly pressed = new Set<number>()
  private readonly stick: HTMLElement
  private readonly knob: HTMLElement

  constructor(root: HTMLElement, private readonly input: Input, private readonly active: () => boolean) {
    const layer = root.querySelector<HTMLElement>('.touch-controls')!
    this.stick = layer.querySelector('.touch-stick')!
    this.knob = this.stick.querySelector('i')!
    // Re-measured on every drag so the smaller landscape stick keeps the same throw.
    let radius = 56

    const enable = () => document.body.classList.add('has-touch')
    if (matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0) enable()
    window.addEventListener('touchstart', enable, { once: true, passive: true })
    // Any touch switches hints/prompts to touch, even taps on menu buttons.
    window.addEventListener('pointerdown', e => {
      if (e.pointerType === 'touch') this.input.method = 'touch'
    }, { capture: true })

    const canvas = document.querySelector<HTMLCanvasElement>('#game')!
    canvas.addEventListener('pointerdown', e => {
      if (e.pointerType !== 'touch' || !this.active()) return
      if (e.clientX < window.innerWidth * 0.45 && this.stickId === null) {
        radius = Math.max(32, this.stick.getBoundingClientRect().width / 2 || 56)
        this.stickId = e.pointerId
        this.origin = { x: e.clientX, y: e.clientY }
        this.stick.style.left = `${e.clientX - radius}px`
        this.stick.style.top = `${e.clientY - radius}px`
        this.stick.classList.add('is-active')
      } else if (this.lookId === null) {
        this.lookId = e.pointerId
        this.last = { x: e.clientX, y: e.clientY }
      }
    })
    window.addEventListener('pointermove', e => {
      if (e.pointerId === this.stickId) {
        let dx = e.clientX - this.origin.x
        let dy = e.clientY - this.origin.y
        const len = Math.hypot(dx, dy)
        if (len > radius) {
          dx = (dx / len) * radius
          dy = (dy / len) * radius
        }
        this.knob.style.transform = `translate(${dx}px, ${dy}px)`
        const shaped = shapeStick(dx / radius, -dy / radius)
        this.input.setTouchMove(shaped.x, shaped.y)
      } else if (e.pointerId === this.lookId) {
        this.input.addTouchLook(e.clientX - this.last.x, e.clientY - this.last.y)
        this.last = { x: e.clientX, y: e.clientY }
      }
    })
    const end = (e: PointerEvent) => {
      if (e.pointerId === this.stickId) {
        this.stickId = null
        this.knob.style.transform = ''
        this.stick.classList.remove('is-active')
        this.park() // Return the ring to its resting corner instead of leaving it where the thumb lifted.
        this.input.setTouchMove(0, 0)
      }
      if (e.pointerId === this.lookId) this.lookId = null
    }
    window.addEventListener('pointerup', e => {
      end(e)
      if (this.pressed.delete(e.pointerId)) this.releaseAll()
    })
    window.addEventListener('pointercancel', e => {
      end(e)
      if (this.pressed.delete(e.pointerId)) this.releaseAll()
    })

    for (const btn of layer.querySelectorAll<HTMLElement>('[data-touch]')) {
      const action = btn.dataset.touch as Action
      if (isLatching(action)) {
        this.latched.set(action, btn)
        btn.setAttribute('aria-pressed', 'false')
        btn.addEventListener('pointerdown', e => {
          e.preventDefault()
          // Capture the finger, so a thumb that slides off the round button still reports its lift here.
          capture(btn, e.pointerId)
          this.pressed.add(e.pointerId)
          this.toggleLatch(action)
        })
        // A tap is one press and release: lifting the thumb ends the thrust, exactly as it does.
        const lift = (e: PointerEvent) => {
          this.pressed.delete(e.pointerId)
          this.releaseLatch(action)
        }
        btn.addEventListener('pointerup', lift)
        btn.addEventListener('pointercancel', lift)
        continue
      }
      // Non-latching buttons stay held for as long as the thumb is down.
      btn.addEventListener('pointerdown', e => {
        e.preventDefault()
        capture(btn, e.pointerId)
        btn.classList.add('is-down')
        this.input.setTouchButton(action, true)
      })
      const up = () => {
        btn.classList.remove('is-down')
        this.input.setTouchButton(action, false)
      }
      btn.addEventListener('pointerup', up)
      btn.addEventListener('pointercancel', up)
    }
  }

  /** Tap-to-toggle a thrust button; the next tap releases it, and its opposite releases it too. */
  private toggleLatch(action: Action): void {
    for (const [changed, on] of this.latches.toggle(action)) this.setLatch(changed, on)
  }

  private releaseLatch(action: Action): void {
    for (const changed of this.latches.release(action)) this.setLatch(changed, false)
  }

  private setLatch(action: Action, on: boolean): void {
    const button = this.latched.get(action)
    button?.classList.toggle('is-on', on)
    button?.setAttribute('aria-pressed', String(on))
    this.input.setTouchButton(action, on)
  }

  /** Release every latched thrust button, e.g. when the flight pauses or a new mission starts. */
  releaseAll(): void {
    for (const action of this.latches.clear()) this.setLatch(action, false)
  }

  /** Drop the inline drag position so the stylesheet's resting place applies again. */
  private park(): void {
    this.stick.style.left = ''
    this.stick.style.top = ''
  }
}
