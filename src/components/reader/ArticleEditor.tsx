export function ArticleEditor({
  title,
  text,
  onTitleChange,
  onTextChange,
}: {
  title: string;
  text: string;
  onTitleChange: (title: string) => void;
  onTextChange: (text: string) => void;
}) {
  return (
    <div className="reader-editor">
      <label>
        标题
        <input
          data-testid="article-title"
          value={title}
          onChange={(event) => onTitleChange(event.target.value)}
        />
      </label>
      <label>
        正文
        <textarea
          data-testid="article-text"
          value={text}
          onChange={(event) => onTextChange(event.target.value)}
          placeholder="粘贴正文，或从网页点击提取并朗读。"
          rows={18}
        />
      </label>
      <p>{text.length} 字 · 编辑后保存将重新分句</p>
    </div>
  );
}
