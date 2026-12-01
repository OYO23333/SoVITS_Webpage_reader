export function parseBaseUrl(value: string): string {
  const url = new URL(value);
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password)
    throw new Error("请输入不带账号密码的 HTTP(S) 服务地址");
  return url.href.replace(/\/$/, "");
}
