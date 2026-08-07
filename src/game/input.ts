import type { Direction } from "./constants";

export interface InputState {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
}

const KEY_MAP: Record<string, Direction> = {
  // The Java is WASD-only; arrow keys are added here as a quality-of-life fix.
  KeyW: "up",
  KeyS: "down",
  KeyA: "left",
  KeyD: "right",
  ArrowUp: "up",
  ArrowDown: "down",
  ArrowLeft: "left",
  ArrowRight: "right",
};

const PAUSE_KEYS = new Set(["Escape", "KeyP"]);
const MAP_KEY = "KeyM";
/** Opens the cheat prompt. Not a movement key, so nothing else wants it. */
const CHEAT_KEY = "KeyG";

/**
 * True while the user is typing into a field.
 *
 * Movement keys are preventDefault'd, so without this check the question
 * modal's answer box would silently drop every W, A, S, D and P the player
 * typed -- which is most of the alphabet you need to spell PASSWORD.
 */
function isEditing(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable
  );
}

export class InputController {
  readonly state: InputState = { up: false, down: false, left: false, right: false };

  /** Held direction keys, so releasing one of two bound keys does not stick. */
  private readonly held = new Map<Direction, Set<string>>();
  private readonly touch = new Set<Direction>();

  onPause?: () => void;
  onToggleMap?: () => void;
  onCheat?: () => void;

  private readonly onKeyDown = (e: KeyboardEvent) => {
    if (isEditing(e.target)) return;
    if (PAUSE_KEYS.has(e.code)) {
      e.preventDefault();
      this.onPause?.();
      return;
    }
    if (e.code === MAP_KEY) {
      e.preventDefault();
      if (!e.repeat) this.onToggleMap?.();
      return;
    }
    if (e.code === CHEAT_KEY) {
      e.preventDefault();
      if (!e.repeat) this.onCheat?.();
      return;
    }
    const dir = KEY_MAP[e.code];
    if (!dir) return;
    e.preventDefault(); // arrow keys would otherwise scroll the page
    if (e.repeat) return;
    this.press(dir, e.code);
  };

  private readonly onKeyUp = (e: KeyboardEvent) => {
    if (isEditing(e.target)) return;
    const dir = KEY_MAP[e.code];
    if (!dir) return;
    e.preventDefault();
    this.release(dir, e.code);
  };

  /** Held keys would latch forever if the window loses focus mid-press. */
  private readonly onBlur = () => this.clear();

  attach(target: Window = window) {
    target.addEventListener("keydown", this.onKeyDown);
    target.addEventListener("keyup", this.onKeyUp);
    target.addEventListener("blur", this.onBlur);
  }

  detach(target: Window = window) {
    target.removeEventListener("keydown", this.onKeyDown);
    target.removeEventListener("keyup", this.onKeyUp);
    target.removeEventListener("blur", this.onBlur);
    this.clear();
  }

  /** On-screen d-pad for touch devices. */
  setTouch(dir: Direction, pressed: boolean) {
    if (pressed) this.touch.add(dir);
    else this.touch.delete(dir);
    this.sync();
  }

  clear() {
    this.held.clear();
    this.touch.clear();
    this.sync();
  }

  private press(dir: Direction, code: string) {
    const set = this.held.get(dir) ?? new Set<string>();
    set.add(code);
    this.held.set(dir, set);
    this.sync();
  }

  private release(dir: Direction, code: string) {
    const set = this.held.get(dir);
    if (!set) return;
    set.delete(code);
    if (set.size === 0) this.held.delete(dir);
    this.sync();
  }

  private sync() {
    for (const dir of ["up", "down", "left", "right"] as const) {
      this.state[dir] = this.touch.has(dir) || (this.held.get(dir)?.size ?? 0) > 0;
    }
  }
}
