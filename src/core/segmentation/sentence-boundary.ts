export function splitSentences(text: string): string[] {
  const sentences: string[] = [];
  // 不依赖不同 ICU 版本对中英混排的差异：英文点号只在后接空白/结尾时成句。
  const boundary = /[。！？!?]+["'”’）)\]]*|\.(?!\d)(?=\s|$)[.!?]*["'”’）)\]]*/g;
  let start = 0;
  for (const match of text.matchAll(boundary)) {
    const end = match.index + match[0].length;
    const sentence = text.slice(start, end).trim();
    if (sentence) sentences.push(sentence);
    start = end;
  }
  const remainder = text.slice(start).trim();
  if (remainder) sentences.push(remainder);
  return sentences;
}
