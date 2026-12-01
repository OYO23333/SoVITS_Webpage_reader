export function splitLongSegment(text: string, maxLength: number): string[] {
  if (text.length <= maxLength) return [text];
  const parts: string[] = [];
  let rest = text.trim();

  while (rest.length > maxLength) {
    // 窗口只取 maxLength，避免分隔符恰好落在第 maxLength 位时切出超长片段。
    const window = rest.slice(0, maxLength);
    const candidates = ["。", "！", "？", "；", ". ", "! ", "? ", "; ", "，", ", ", "、", " "];
    let cut = -1;
    for (const separator of candidates) {
      const index = window.lastIndexOf(separator);
      // 过短的切分点会让句尾产生许多碎片。
      if (index >= Math.floor(maxLength * 0.45)) cut = Math.max(cut, index + separator.length);
    }
    if (cut < 0) cut = maxLength;
    if (cut > maxLength) cut = maxLength;
    parts.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) parts.push(rest);
  return parts.filter(Boolean);
}
