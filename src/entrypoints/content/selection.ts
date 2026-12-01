export function extractCurrentSelection(): string {
  return window.getSelection()?.toString() ?? "";
}
