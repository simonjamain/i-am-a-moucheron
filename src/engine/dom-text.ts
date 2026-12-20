// Text shown in the page. The HUD writes its texts at every frame, mostly the text already
// there; assigning `textContent` replaces the text node even then, and the browser lays the
// element out again.

/** What `showText` writes to: an element, or anything else holding children and a text. */
interface TextHolder {
  textContent: string | null;
  readonly firstChild?: unknown;
}

/**
 * Shows `text` in `target`, as assigning its `textContent` does, but leaves the page alone when
 * the text is already there (an empty text still empties a target that holds anything).
 */
export function showText(target: TextHolder, text: string | null): void {
  const wanted = text ?? '';
  if (wanted === '' ? target.firstChild !== null : target.textContent !== wanted)
    target.textContent = wanted;
}
