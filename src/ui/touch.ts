import { shapeStick, STICK_DEAD_ZONE } from '../engine/control'
import type { Action, Input } from '../engine/input'

export { shapeStick, STICK_DEAD_ZONE }

/** Mode toggles: one tap engages, the next tap releases. Thrust buttons stay as holds. */
export const LATCH_ACTIONS: readonly Action[] = ['precision', 'pulse']

/** Each group is one axis; engaging a member releases the other so the ship never fights itself. */
const LATCH_GROUPS: Partial<Record<Action, readonly Action[]>> = {
  jump: ['jump', 'descend'],
  descend: ['jump', 'descend'],
  sprint: ['sprint', 'brake'],
  brake: ['sprint', 'brake'],
  precision: ['precision'],
  pulse: ['pulse'],
}

/** Hold the pointer on `btn`, ignoring browsers that refuse capture, so the tap never gets stuck on. */
function capture(btn: HTMLElement, pointerId: number): void {
  try {
    btn.setPointerCapture(pointerId)
  } catch {
    // Some pointer origins (synthetic or already-cancelled) cannot be captured; the window release still ends the tap.
  }
}

function haptic(ms = 12): void {
  try {
    navigator.vibrate?.(ms)
  } catch {
    // Vibration is optional; some browsers throw when the user has not tapped yet.
  }
}

export function isLatching(action: Action): boolean {
  return LATCH_ACTIONS.includes(action)
}

/** One latch that changed state: the button and whether it is now engaged. */
export type LatchChange = [action: Action, on: boolean]

/** Latch state behind the touch mode buttons, kept free of the DOM so it tests on its own. */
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
        if (other !== action && this.engaged.delete(other)) changes.push([other, false])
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

type StickKind = 'move' | 'look'

type Stick = {
  kind: StickKind
  root: HTMLElement
  knob: HTMLElement
  id: number | null
  origin: { x: number; y: number }
}

const MODE_LABEL = {
  fly: 'FLY',
  precision: 'PRECISION',
  pulse: 'PULSE',
  both: 'PRECISION · PULSE',
}

/**
 * On-screen touch controls: dual virtual sticks (left translation, right attitude), rise/fall,
 * roll, boost/brake, and precision/pulse toggles. Enabled automatically on the first touch.
 */
export class TouchControls {
  private readonly sticks: Record<StickKind, Stick>
  private readonly latches = new TouchLatches()
  private readonly latched = new Map<Action, HTMLElement>()
  /** Fingertips held down on a hold button, so a release outside the button can still end it. */
  private readonly pressed = new Map<number, Action>()
  private readonly modeReadout: HTMLElement | null
  private readonly hint: HTMLElement | null

  constructor(root: HTMLElement, private readonly input: Input, private readonly active: () => boolean) {
    const layer = root.querySelector<HTMLElement>('.touch-controls')!
    this.modeReadout = layer.querySelector('.touch-mode')
    this.hint = layer.querySelector('.touch-hint')
    this.sticks = {
      move: this.makeStick(layer, 'move'),
      look: this.makeStick(layer, 'look'),
    }

    const enable = () => document.body.classList.add('has-touch')
    if (matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0) enable()
    window.addEventListener('touchstart', enable, { once: true, passive: true })
    // Any touch switches hints/prompts to touch, even taps on menu buttons.
    window.addEventListener('pointerdown', e => {
      if (e.pointerType === 'touch') this.input.method = 'touch'
    }, { capture: true })

    for (const stick of Object.values(this.sticks)) {
      stick.root.addEventListener('pointerdown', e => this.onStickDown(stick, e))
    }
    window.addEventListener('pointermove', e => this.onStickMove(e))
    window.addEventListener('pointerup', e => this.onPointerEnd(e))
    window.addEventListener('pointercancel', e => this.onPointerEnd(e))

    for (const btn of layer.querySelectorAll<HTMLElement>('[data-touch]')) {
      const action = btn.dataset.touch as Action
      if (isLatching(action)) {
        this.latched.set(action, btn)
        btn.setAttribute('aria-pressed', 'false')
        btn.addEventListener('pointerdown', e => {
          e.preventDefault()
          e.stopPropagation()
          capture(btn, e.pointerId)
          this.toggleMode(action)
        })
        continue
      }
      // Hold buttons stay engaged only while the thumb is down.
      btn.addEventListener('pointerdown', e => {
        e.preventDefault()
        e.stopPropagation()
        capture(btn, e.pointerId)
        this.pressed.set(e.pointerId, action)
        btn.classList.add('is-down')
        this.input.setTouchButton(action, true)
        haptic(8)
      })
      const up = (e: PointerEvent) => {
        if (this.pressed.get(e.pointerId) !== action) return
        this.pressed.delete(e.pointerId)
        btn.classList.remove('is-down')
        this.input.setTouchButton(action, false)
      }
      btn.addEventListener('pointerup', up)
      btn.addEventListener('pointercancel', up)
    }
    this.sync()
  }

  /** Refresh mode lights and the on-screen readout from the live input flags. */
  sync(): void {
    this.setLatchVisual('precision', this.input.precisionMode)
    this.setLatchVisual('pulse', this.input.pulseMode)
    this.ensureLatch('precision', this.input.precisionMode)
    this.ensureLatch('pulse', this.input.pulseMode)
    if (!this.modeReadout) return
    const label = this.input.precisionMode && this.input.pulseMode
      ? MODE_LABEL.both
      : this.input.precisionMode
        ? MODE_LABEL.precision
        : this.input.pulseMode
          ? MODE_LABEL.pulse
          : MODE_LABEL.fly
    this.modeReadout.textContent = label
    this.modeReadout.dataset.mode = this.input.precisionMode || this.input.pulseMode ? 'on' : 'fly'
  }

  /** Release every held thrust button, e.g. when the flight pauses or a new mission starts. */
  releaseAll(): void {
    for (const action of this.pressed.values()) this.input.setTouchButton(action, false)
    this.pressed.clear()
    for (const btn of this.sticks.move.root.parentElement?.querySelectorAll('.touch-btn.is-down') ?? []) {
      btn.classList.remove('is-down')
    }
    this.endStick(this.sticks.move)
    this.endStick(this.sticks.look)
  }

  private makeStick(layer: HTMLElement, kind: StickKind): Stick {
    const root = layer.querySelector<HTMLElement>(`.touch-stick-${kind}`)!
    return { kind, root, knob: root.querySelector('i')!, id: null, origin: { x: 0, y: 0 } }
  }

  private onStickDown(stick: Stick, e: PointerEvent): void {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    if (!this.active() || stick.id !== null) return
    e.preventDefault()
    e.stopPropagation()
    capture(stick.root, e.pointerId)
    stick.id = e.pointerId
    const box = stick.root.getBoundingClientRect()
    stick.origin = { x: box.left + box.width / 2, y: box.top + box.height / 2 }
    stick.root.classList.add('is-active')
    this.hint?.classList.add('is-hidden')
    haptic(8)
    this.applyStick(stick, e.clientX, e.clientY)
  }

  private onStickMove(e: PointerEvent): void {
    for (const stick of Object.values(this.sticks)) {
      if (e.pointerId === stick.id) this.applyStick(stick, e.clientX, e.clientY)
    }
  }

  private onPointerEnd(e: PointerEvent): void {
    for (const stick of Object.values(this.sticks)) {
      if (e.pointerId === stick.id) this.endStick(stick)
    }
    const action = this.pressed.get(e.pointerId)
    if (action === undefined) return
    this.pressed.delete(e.pointerId)
    this.input.setTouchButton(action, false)
    const btn = this.sticks.move.root.parentElement?.querySelector(`[data-touch="${action}"]`)
    btn?.classList.remove('is-down')
  }

  private applyStick(stick: Stick, clientX: number, clientY: number): void {
    const radius = Math.max(32, stick.root.getBoundingClientRect().width / 2 || 56)
    let dx = clientX - stick.origin.x
    let dy = clientY - stick.origin.y
    const len = Math.hypot(dx, dy)
    if (len > radius) {
      dx = (dx / len) * radius
      dy = (dy / len) * radius
    }
    stick.knob.style.transform = `translate(${dx}px, ${dy}px)`
    const shaped = shapeStick(dx / radius, -dy / radius, this.input.deadzone)
    if (stick.kind === 'move') this.input.setTouchMove(shaped.x, shaped.y)
    else this.input.setTouchLook(shaped.x, shaped.y)
  }

  private endStick(stick: Stick): void {
    if (stick.id === null) return
    stick.id = null
    stick.knob.style.transform = ''
    stick.root.classList.remove('is-active')
    if (stick.kind === 'move') this.input.setTouchMove(0, 0)
    else this.input.setTouchLook(0, 0)
  }

  private toggleMode(action: Action): void {
    if (action === 'precision') this.input.togglePrecision()
    else if (action === 'pulse') this.input.togglePulse()
    haptic(16)
    this.sync()
  }

  private ensureLatch(action: Action, on: boolean): void {
    if (this.latches.get(action) === on) return
    if (on) this.latches.toggle(action)
    else this.latches.release(action)
  }

  private setLatchVisual(action: Action, on: boolean): void {
    const button = this.latched.get(action)
    button?.classList.toggle('is-on', on)
    button?.setAttribute('aria-pressed', String(on))
  }
}
