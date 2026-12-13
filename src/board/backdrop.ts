const outside = (dialog: HTMLDialogElement, event: MouseEvent): boolean => {
  const box = dialog.getBoundingClientRect();

  return event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom;
};

// A press that starts and ends on the backdrop closes; a text selection dragged out of the dialog does not.
export function closeOnBackdrop(dialog: HTMLDialogElement): () => void {
  let pressedOutside = false;
  const press = (event: PointerEvent): void => {
    pressedOutside = event.target === dialog && outside(dialog, event);
  };
  const click = (event: MouseEvent): void => {
    if (pressedOutside && event.target === dialog && outside(dialog, event)) dialog.close();
    pressedOutside = false;
  };

  dialog.addEventListener('pointerdown', press);
  dialog.addEventListener('click', click);

  return () => {
    dialog.removeEventListener('pointerdown', press);
    dialog.removeEventListener('click', click);
  };
}
