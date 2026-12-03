import type { TextQuote } from "@/types/article";

const HIGHLIGHT_NAME = "reader-current";
const HIGHLIGHT_STYLE_ID = "gpt-sovits-reader-highlight";

interface TextIndex {
  nodes: Text[];
  starts: number[];
  text: string;
}

interface HighlightRegistryLike {
  set(name: string, highlight: unknown): void;
  delete(name: string): void;
}

let textIndex: TextIndex | null = null;
let indexObserver: MutationObserver | null = null;
let fallbackElement: HTMLElement | null = null;
let fallbackOutline = "";

function buildIndex(): TextIndex {
  const nodes: Text[] = [];
  const starts: number[] = [];
  let text = "";
  if (!document.body) return { nodes, starts, text };

  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parent = (node as Text).parentElement;
      if (!parent) return NodeFilter.FILTER_REJECT;
      if (parent.closest("script,style,noscript,textarea,select")) return NodeFilter.FILTER_REJECT;
      if (parent.closest(`#${READER_OVERLAY_HOST}`)) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  let node = walker.nextNode();
  while (node) {
    const textNode = node as Text;
    nodes.push(textNode);
    starts.push(text.length);
    text += textNode.data;
    node = walker.nextNode();
  }
  return { nodes, starts, text };
}

function getIndex(): TextIndex {
  if (!textIndex) {
    textIndex = buildIndex();
    if (!indexObserver && document.body) {
      indexObserver = new MutationObserver(() => {
        textIndex = null;
      });
      indexObserver.observe(document.body, {
        childList: true,
        subtree: true,
        characterData: true,
      });
    }
  }
  return textIndex;
}

function locatePosition(index: TextIndex, position: number): { node: Text; offset: number } | null {
  if (!index.nodes.length) return null;
  let low = 0;
  let high = index.nodes.length - 1;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (index.starts[middle]! <= position) low = middle;
    else high = middle - 1;
  }
  const node = index.nodes[low]!;
  return {
    node,
    offset: Math.max(0, Math.min(position - index.starts[low]!, node.data.length)),
  };
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

interface TextMatch {
  start: number;
  length: number;
}

function collectMatches(index: TextIndex, text: string): TextMatch[] {
  const matches: TextMatch[] = [];
  let from = 0;
  while (matches.length < 200) {
    const start = index.text.indexOf(text, from);
    if (start < 0) break;
    matches.push({ start, length: text.length });
    from = start + text.length;
  }
  if (matches.length > 0) return matches;

  // 页面保留多个空格/换行时使用弹性匹配，全局扫描而非只取第一处。
  const pattern = new RegExp(text.split(/\s+/).map(escapeRegExp).join("\\s+"), "g");
  for (const match of index.text.matchAll(pattern)) {
    matches.push({ start: match.index ?? 0, length: match[0].length });
    if (matches.length >= 200) break;
  }
  return matches;
}

function chooseMatch(
  matches: TextMatch[],
  index: TextIndex,
  locator?: HighlightLocator,
): TextMatch {
  const quote = locator?.textQuote;
  const compact = (text: string) => text.replace(/\s+/g, "");
  if (quote) {
    let bestScore = -1;
    let best = matches[0];
    for (const match of matches) {
      const before = compact(index.text.slice(Math.max(0, match.start - 80), match.start));
      const after = compact(
        index.text.slice(match.start + match.length, match.start + match.length + 80),
      );
      let score = 0;
      if (before.endsWith(compact(quote.prefix))) score += 2;
      if (after.startsWith(compact(quote.suffix))) score += 2;
      if (score > bestScore) {
        bestScore = score;
        best = match;
      }
    }
    if (bestScore > 0 && best) return best;
  }

  const occurrence = locator?.occurrenceIndex;
  if (occurrence !== undefined && occurrence >= 0 && occurrence < matches.length) {
    return matches[occurrence]!;
  }
  if (locator?.charRatio !== undefined && matches.length > 1) {
    const expected = locator.charRatio * index.text.length;
    return matches.reduce((best, match) =>
      Math.abs(match.start - expected) < Math.abs(best.start - expected) ? match : best,
    );
  }
  return matches[0]!;
}

function findRange(text: string, locator?: HighlightLocator): Range | null {
  if (!text) return null;
  const index = getIndex();
  if (!index.nodes.length) return null;
  const matches = collectMatches(index, text);
  if (matches.length === 0) return null;
  const { start, length } = chooseMatch(matches, index, locator);

  const startPosition = locatePosition(index, start);
  const endPosition = locatePosition(index, start + length);
  if (!startPosition || !endPosition) return null;

  const range = document.createRange();
  range.setStart(startPosition.node, startPosition.offset);
  range.setEnd(endPosition.node, endPosition.offset);
  return range;
}

function applyRange(range: Range): void {
  clearPrevious();
  const registry = (globalThis as unknown as { CSS?: { highlights?: HighlightRegistryLike } }).CSS
    ?.highlights;
  const HighlightCtor = (globalThis as unknown as { Highlight?: new (range: Range) => unknown })
    .Highlight;

  if (registry && HighlightCtor) {
    if (!document.getElementById(HIGHLIGHT_STYLE_ID)) {
      const style = document.createElement("style");
      style.id = HIGHLIGHT_STYLE_ID;
      style.textContent = `::highlight(${HIGHLIGHT_NAME}) { background-color: #fde68a; color: #111827; }`;
      (document.head ?? document.documentElement).append(style);
    }
    registry.set(HIGHLIGHT_NAME, new HighlightCtor(range));
    return;
  }

  const element = range.startContainer.parentElement;
  if (!element) return;
  fallbackElement = element;
  fallbackOutline = element.style.outline;
  element.style.outline = "2px solid #f59e0b";
  element.style.outlineOffset = "4px";
}

function clearFallback(): void {
  if (!fallbackElement) return;
  fallbackElement.style.outline = fallbackOutline;
  fallbackElement.style.outlineOffset = "";
  fallbackElement = null;
  fallbackOutline = "";
}

/** 切换高亮前先移除上一次，避免同一次 applyRange 里残留旧 outline。 */
function clearPrevious(): void {
  const registry = (globalThis as unknown as { CSS?: { highlights?: HighlightRegistryLike } }).CSS
    ?.highlights;
  registry?.delete(HIGHLIGHT_NAME);
  clearFallback();
}

export interface HighlightLocator {
  textQuote?: TextQuote;
  occurrenceIndex?: number;
  charRatio?: number;
}

export const READER_OVERLAY_HOST = "gpt-sovits-reader-overlay";

export function clearHighlight(): void {
  const registry = (globalThis as unknown as { CSS?: { highlights?: HighlightRegistryLike } }).CSS
    ?.highlights;
  registry?.delete(HIGHLIGHT_NAME);
  clearFallback();
}

export function locateAndHighlight(
  text: string,
  scroll = true,
  locator?: HighlightLocator,
): boolean {
  const range = findRange(text, locator);
  if (!range) return false;
  applyRange(range);
  if (scroll) {
    const element = range.startContainer.parentElement;
    element?.scrollIntoView({ behavior: "smooth", block: "center" });
  }
  return true;
}
