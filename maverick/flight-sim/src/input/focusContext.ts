/** True when the event target is a field where typing should not drive the sim. */
export function isEventFromTextField(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target instanceof HTMLButtonElement) return true;
  if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) {
    return true;
  }
  return Boolean(target.closest('[contenteditable="true"]'));
}

export function isDocumentTextFocus(): boolean {
  return isEventFromTextField(document.activeElement);
}
