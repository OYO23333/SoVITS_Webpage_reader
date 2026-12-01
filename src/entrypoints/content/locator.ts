import { locateAndHighlight } from "./highlighter";

export function scrollToText(text: string): boolean {
  return locateAndHighlight(text, true);
}
