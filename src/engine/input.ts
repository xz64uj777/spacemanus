/**
 * Unified input: keyboard + mouse (pointer lock), gamepad and touch all feed one ControlIntent.
 * Gameplay reads `intent()`; menus can still use `move`, `look` and `pressed()/held()`.
 *
 * Call `endFrame()` once per rendered frame after gameplay consumed edge-triggered presses.
 */
import {
  PRECISION_SCALE,
  PULSE_ROTATE,
  PULSE_TRANSLATE,
  PulseGate,
  STICK_DEAD_ZONE,
  scaleIntent,
  type ControlIntent,
  type PulseCommand,
} from './control'

export type { ControlIntent } from './control'

export type Action = 'jump' | 'sprint' | 'dash' | 'pause' | 'confirm' | 'back' | 'interact' | 'brake' | 'descend' | 'rollLeft' | 'rollRight' | 'precision' | 'pulse'
export type InputMethod = 'keyboard' | 'gamepad' | 'touch'

const KEY_BINDINGS: Record<Action, string[]> = {
  jump: ['Space'],
  sprint: ['ShiftLeft', 'ShiftRight'],
  dash: ['KeyF', 'KeyJ'],
  pause: ['Escape', 'KeyP'],
  confirm: ['Enter', 'NumpadEnter'],
  brake: ['ControlLeft', 'ControlRight'],
  descend: ['KeyC'],
  rollLeft: ['KeyQ'],
  rollRight: ['KeyZ'],
  precision: ['KeyX'],
  pulse: ['KeyR'],
  // Menus handle Escape/Backspace themselves via DOM keydown; `back` is the gamepad B button.
  back: [],
  interact: ['KeyE'],
}
const MOVE_KEYS = { up: ['KeyW', 'ArrowUp'], down: ['KeyS', 'ArrowDown'], left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'] }
// Standard gamepad mapping: A=0, B=1, X=2, Y=3, LB=4, RB=5, LT=6, RT=7, Select=8, Start=9, L3=10, R3=11.
const PAD_BINDINGS: Record<Action, number[]> = {
  jump: [0], sprint: [4, 10], dash: [2, 5, 7], pause: [9], confirm: [0], back: [1], interact: [3],
  brake: [6], descend: [1], rollLeft: [], rollRight: [], precision: [11], pulse: [8],
}

/** Right-stick turn rate, in look units per second at full deflection, matching the existing pad. */
const STICK_LOOK_RATE = 2.7

export class Input {
  /** Movement intent in [-1, 1]: x = strafe right, y = forward. */
  readonly move = { x: 0, y: 0 }
  /** Camera look delta accumulated since the last `endFrame()` (radians-ish units, pre-sensitivity). */
  readonly look = { x: 0, y: 0 }
  method: InputMethod = 'keyboard'
  /** Multiplies look deltas; settings screen writes it. */
  sensitivity = 1
  invertY = false
  /** Virtual-stick dead zone; settings screen writes it. */
  deadzone = STICK_DEAD_ZONE
  /** Docking mode: cuts thrust and rotation until toggled off. */
  precisionMode = false
  /** RCS mode: a short tap gives one fixed burst instead of continuous thrust. */
  pulseMode = false

  private keys = new Set<string>()
  private held_ = new Set<Action>()
  private pressed_ = new Set<Action>()
  private touchMove = { x: 0, y: 0 }
  private touchLook = { x: 0, y: 0 }
  private touchButtons = new Set<Action>()
  private padPrev: boolean[] = []
  private padIndex = -1
  private padId = ''
  private listeners: Array<() => void> = []
  private readonly pulses = new PulseGate()
  /** Right-stick rate from touch or gamepad, in [-1, 1], used by pulse mode. */
  private lookStick = { x: 0, y: 0 }

  constructor(private readonly canvas: HTMLCanvasElement) {
    const on = <K extends keyof WindowEventMap>(target: Window | HTMLElement, type: K, fn: (e: WindowEventMap[K]) => void, opts?: AddEventListenerOptions) => {
      target.addEventListener(type, fn as EventListener, opts)
      this.listeners.push(() => target.removeEventListener(type, fn as EventListener, opts))
    }
    on(window, 'keydown', e => {
      if (e.repeat) return
      this.keys.add(e.code)
      this.method = 'keyboard'
      for (const [action, codes] of Object.entries(KEY_BINDINGS) as [Action, string[]][]) {
        if (codes.includes(e.code)) this.pressed_.add(action)
      }
      // Keep the page from scrolling, but never block typing in text fields (leaderboard name).
      const typing = (e.target as HTMLElement | null)?.matches?.('input, textarea')
      if (!typing && (e.code === 'Space' || e.code.startsWith('Arrow'))) e.preventDefault()
    })
    on(window, 'keyup', e => this.keys.delete(e.code))
    on(window, 'blur', () => this.keys.clear())
    on(window, 'gamepaddisconnected', e => {
      if (e.gamepad.index === this.padIndex) this.resetPad()
    })
    on(window, 'mousedown', e => {
      // Left click dashes while the mouse is captured for camera look.
      if (document.pointerLockElement === canvas && e.button === 0) this.pressed_.add('dash')
    })
    on(window, 'mousemove', e => {
      if (document.pointerLockElement !== canvas) return
      this.look.x += e.movementX * 0.0022
      this.look.y += e.movementY * 0.0022
    })
  }

  /** Request pointer lock for mouse look (must be called from a user gesture). */
  lockPointer(): void {
    if (this.method !== 'touch' && document.pointerLockElement !== this.canvas) {
      this.canvas.requestPointerLock?.()?.catch?.(() => undefined)
    }
  }

  unlockPointer(): void {
    if (document.pointerLockElement) document.exitPointerLock()
  }

  /** Touch controls feed these from the on-screen joystick and buttons. */
  setTouchMove(x: number, y: number): void {
    this.method = 'touch'
    this.touchMove.x = x
    this.touchMove.y = y
  }

  /** Rate-based attitude from the right virtual stick, in [-1, 1]. */
  setTouchLook(x: number, y: number): void {
    this.method = 'touch'
    this.touchLook.x = x
    this.touchLook.y = y
  }

  /** Pixel-delta look, kept for tests and any remaining drag callers. */
  addTouchLook(dx: number, dy: number): void {
    this.method = 'touch'
    this.look.x += dx * 0.006
    this.look.y += dy * 0.006
  }

  setTouchButton(action: Action, down: boolean): void {
    this.method = 'touch'
    if (down && !this.touchButtons.has(action)) this.pressed_.add(action)
    if (down) this.touchButtons.add(action)
    else this.touchButtons.delete(action)
  }

  togglePrecision(): boolean {
    this.precisionMode = !this.precisionMode
    return this.precisionMode
  }

  togglePulse(): boolean {
    this.pulseMode = !this.pulseMode
    if (this.pulseMode) this.pulses.reset()
    return this.pulseMode
  }

  private resetPad(): void {
    this.padPrev = []
    this.padIndex = -1
    this.padId = ''
  }

  /** Sample once per rendered frame; elapsed time scales continuous stick look only. */
  update(frameSeconds = 1 / 60): void {
    const k = (codes: string[]) => codes.some(code => this.keys.has(code))
    let x = (k(MOVE_KEYS.right) ? 1 : 0) - (k(MOVE_KEYS.left) ? 1 : 0)
    let y = (k(MOVE_KEYS.up) ? 1 : 0) - (k(MOVE_KEYS.down) ? 1 : 0)
    this.held_.clear()
    for (const [action, codes] of Object.entries(KEY_BINDINGS) as [Action, string[]][]) {
      if (k(codes)) this.held_.add(action)
    }
    for (const action of this.touchButtons) this.held_.add(action)
    if (this.touchMove.x !== 0 || this.touchMove.y !== 0) {
      x = this.touchMove.x
      y = this.touchMove.y
    }
    this.lookStick.x = this.touchLook.x
    this.lookStick.y = this.touchLook.y
    if (this.touchLook.x !== 0 || this.touchLook.y !== 0) {
      this.look.x += this.touchLook.x * STICK_LOOK_RATE * frameSeconds
      this.look.y += this.touchLook.y * STICK_LOOK_RATE * frameSeconds
    }
    const pad = navigator.getGamepads?.().find(p => p && p.connected)
    if (pad) {
      if (pad.index !== this.padIndex || pad.id !== this.padId) this.padPrev = []
      this.padIndex = pad.index
      this.padId = pad.id
      const dead = (v: number) => (Math.abs(v) < 0.18 ? 0 : v)
      const lx = dead(pad.axes[0] ?? 0)
      const ly = dead(pad.axes[1] ?? 0)
      const rx = dead(pad.axes[2] ?? 0)
      const ry = dead(pad.axes[3] ?? 0)
      const padActive = lx !== 0 || ly !== 0 || rx !== 0 || ry !== 0 || pad.buttons.some(b => b.pressed)
      if (padActive) this.method = 'gamepad'
      const dx = (pad.buttons[15]?.pressed ? 1 : 0) - (pad.buttons[14]?.pressed ? 1 : 0)
      const dy = (pad.buttons[12]?.pressed ? 1 : 0) - (pad.buttons[13]?.pressed ? 1 : 0)
      if (lx !== 0 || ly !== 0 || dx !== 0 || dy !== 0) {
        x = dx || lx
        y = dy || -ly
      }
      // Preserve the 60 Hz turn rate at every render frequency.
      this.look.x += rx * STICK_LOOK_RATE * frameSeconds
      this.look.y += ry * STICK_LOOK_RATE * frameSeconds
      if (rx !== 0 || ry !== 0) {
        this.lookStick.x = rx
        this.lookStick.y = ry
      }
      for (const [action, buttons] of Object.entries(PAD_BINDINGS) as [Action, number[]][]) {
        if (buttons.some(i => pad.buttons[i]?.pressed)) this.held_.add(action)
        // Alternate bindings are independent physical presses, even when another is held.
        if (buttons.some(i => pad.buttons[i]?.pressed && !this.padPrev[i])) this.pressed_.add(action)
      }
      this.padPrev = pad.buttons.map(b => b.pressed)
    } else this.resetPad()
    const len = Math.hypot(x, y)
    this.move.x = len > 1 ? x / len : x
    this.move.y = len > 1 ? y / len : y
    if (this.pressed_.delete('precision')) this.togglePrecision()
    if (this.pressed_.delete('pulse')) this.togglePulse()
  }

  held(action: Action): boolean {
    return this.held_.has(action)
  }

  /** True once per physical press. */
  pressed(action: Action): boolean {
    return this.pressed_.has(action)
  }

  /**
   * Read and clear a press. Use this inside fixed simulation steps: several steps can run in one
   * rendered frame, and a press must trigger exactly one jump/confirm.
   */
  consume(action: Action): boolean {
    return this.pressed_.delete(action)
  }

  /** Consume the look delta with sensitivity/invert applied. */
  takeLook(): { x: number; y: number } {
    const out = { x: this.look.x * this.sensitivity, y: this.look.y * this.sensitivity * (this.invertY ? -1 : 1) }
    this.look.x = 0
    this.look.y = 0
    return out
  }

  /**
   * Build the control intent for one simulation step. Look deltas are consumed here, so call this
   * once per step from the game loop and nowhere else.
   */
  intent(dt = 1 / 60): ControlIntent {
    const look = this.takeLook()
    const tz = Number(this.held('jump')) - Number(this.held('descend'))
    const roll = Number(this.held('rollRight')) - Number(this.held('rollLeft'))
    let translate = { x: this.move.x, y: this.move.y, z: tz }
    let lookOut = look
    let rollOut = roll
    if (this.pulseMode) {
      const command: PulseCommand = {
        x: this.move.x !== 0 ? Math.sign(this.move.x) * PULSE_TRANSLATE : 0,
        y: this.move.y !== 0 ? Math.sign(this.move.y) * PULSE_TRANSLATE : 0,
        z: tz !== 0 ? Math.sign(tz) * PULSE_TRANSLATE : 0,
        yaw: this.lookStick.x !== 0 ? Math.sign(this.lookStick.x) * PULSE_ROTATE : 0,
        pitch: this.lookStick.y !== 0 ? Math.sign(this.lookStick.y) * PULSE_ROTATE : 0,
        roll: roll !== 0 ? Math.sign(roll) * PULSE_ROTATE : 0,
      }
      const burst = this.pulses.sample(command, dt)
      translate = { x: burst.x, y: burst.y, z: burst.z }
      // Replace continuous stick look with a short rate burst; keep mouse deltas (no stick).
      const stickActive = this.lookStick.x !== 0 || this.lookStick.y !== 0
      if (stickActive) {
        const invert = this.invertY ? -1 : 1
        lookOut = {
          x: burst.yaw * STICK_LOOK_RATE * dt * this.sensitivity,
          y: burst.pitch * STICK_LOOK_RATE * dt * this.sensitivity * invert,
        }
      }
      rollOut = burst.roll
    }
    const raw: ControlIntent = {
      translate,
      look: lookOut,
      roll: rollOut,
      boost: this.held('sprint'),
      brake: this.held('brake'),
      precision: this.precisionMode,
      pulse: this.pulseMode,
    }
    return this.precisionMode ? scaleIntent(raw, PRECISION_SCALE) : raw
  }

  endFrame(): void {
    this.pressed_.clear()
  }

  dispose(): void {
    for (const off of this.listeners) off()
    this.listeners = []
  }
}
