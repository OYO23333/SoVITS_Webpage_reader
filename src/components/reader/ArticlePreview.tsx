export function ArticlePreview({
  text,
  onChange,
}: {
  text: string;
  onChange: (text: string) => void;
}) {
  return (
    <label>
      正文（合成前可编辑）
      <textarea
        value={text}
        onChange={(event) => onChange(event.target.value)}
        rows={16}
        placeholder="点击“提取当前网页”，或在这里粘贴正文。"
      />
    </label>
  );
}
