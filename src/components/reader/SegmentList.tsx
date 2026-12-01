export function SegmentList({ count, current }: { count: number; current: number }) {
  return (
    <p>
      共 {count} 句{count > 0 ? ` · 当前第 ${current + 1} 句` : ""}
    </p>
  );
}
