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

function findRange(text: string): Range | null {
  if (!text) return null;
  const index = getIndex();
  if (!index.nodes.length) return null;

  let start = index.text.indexOf(text);
  let length = text.length;
  if (start < 0) {
    // 提取文本会规范化空白，页面 DOM 可能保留换行或多个空格，按空白弹性匹配。
    const pattern = new RegExp(text.split(/\s+/).map(escapeRegExp).join("\\s+"));
    const match = pattern.exec(index.text);
    if (match) {
      start = match.index;
      length = match[0].length;
    }
  }
  if (start < 0) return null;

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

export function highlightText(text: string): boolean {
  const range = findRange(text);
  if (!range) return false;
  applyRange(range);
  return true;
}

export function clearHighlight(): void {
  const registry = (globalThis as unknown as { CSS?: { highlights?: HighlightRegistryLike } }).CSS
    ?.highlights;
  registry?.delete(HIGHLIGHT_NAME);
  clearFallback();
}

export function locateAndHighlight(text: string, scroll = true): boolean {
  const range = findRange(text);
  if (!range) return false;
  applyRange(range);
  if (scroll) {
    const element = range.startContainer.parentElement;
    element?.scrollIntoView({ behavior: "smooth", block: "center" });
  }
  return true;
}
