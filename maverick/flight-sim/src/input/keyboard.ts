import { isEventFromTextField } from '@/input/focusContext';import type { KeysHeld } from '@/sim/flightDynamics';

export function createKeyTracker(): { keys: KeysHeld; attach(): () => void } {
  const keys: KeysHeld = {
    w: false,
    s: false,
    a: false,
    d: false,
    q: false,
    e: false,
    shift: false,
    arrowUp: false,
    arrowDown: false,
    arrowLeft: false,
    arrowRight: false,
  };

  function onDown(e: KeyboardEvent): void {
    if (isEventFromTextField(e.target)) return;
    const k = e.key.toLowerCase();
    if (k === ' ') e.preventDefault();
    if (k === 'w') keys.w = true;
    if (k === 's') keys.s = true;
    if (k === 'a') keys.a = true;
    if (k === 'd') keys.d = true;
    if (k === 'q') keys.q = true;
    if (k === 'e') keys.e = true;
    if (k === 'shift') keys.shift = true;
    if (e.key === 'ArrowUp') keys.arrowUp = true;
    if (e.key === 'ArrowDown') keys.arrowDown = true;
    if (e.key === 'ArrowLeft') keys.arrowLeft = true;
    if (e.key === 'ArrowRight') keys.arrowRight = true;
  }

  function onUp(e: KeyboardEvent): void {
    if (isEventFromTextField(e.target)) return;
    const k = e.key.toLowerCase();
    if (k === 'w') keys.w = false;
    if (k === 's') keys.s = false;
    if (k === 'a') keys.a = false;
    if (k === 'd') keys.d = false;
    if (k === 'q') keys.q = false;
    if (k === 'e') keys.e = false;
    if (k === 'shift') keys.shift = false;
    if (e.key === 'ArrowUp') keys.arrowUp = false;
    if (e.key === 'ArrowDown') keys.arrowDown = false;
    if (e.key === 'ArrowLeft') keys.arrowLeft = false;
    if (e.key === 'ArrowRight') keys.arrowRight = false;
  }

  return {
    keys,
    attach(): () => void {
      window.addEventListener('keydown', onDown);
      window.addEventListener('keyup', onUp);
      return () => {
        window.removeEventListener('keydown', onDown);
        window.removeEventListener('keyup', onUp);
      };
    },
  };
}
