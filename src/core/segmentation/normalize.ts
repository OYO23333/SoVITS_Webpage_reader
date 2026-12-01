export function normalizeText(text: string): string {
  // 不使用 NFKC：它会把中文标点转换为 ASCII，改变朗读和缓存语义。
  return (
    text
      // 用显式转义匹配控制字符和零宽字符，避免源码包含不可见字节。
      .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u200b-\u200f\u2060\ufeff]/g, "")
      // 折叠普通空格、Tab 和 NBSP，其他 Unicode 空白保留。
      .replace(/[ \t\u00a0]+/g, " ")
      .replace(/ *\n */g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .replace(/([，。！？；：、])\1+/g, "$1")
      .replace(/([,.!?;:])\1+/g, "$1")
      .trim()
  );
}
