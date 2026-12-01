export interface SanitizeOptions {
  readCode: boolean;
  readLinks: boolean;
  readParentheses: boolean;
}

export function sanitizeText(text: string, options: SanitizeOptions): string {
  let result = text;
  if (!options.readCode) result = result.replace(/```[\s\S]*?```/g, "代码块已跳过。");
  if (!options.readLinks) result = result.replace(/https?:\/\/\S+/g, "链接");
  if (!options.readParentheses) result = result.replace(/\([^()]*\)|（[^（）]*）/g, "");
  return result;
}
