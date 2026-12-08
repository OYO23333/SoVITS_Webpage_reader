interface Props {
  current: number;
  total: number;
  synthesisReady?: number;
  /** 全篇朗读完成时圆点走到 100%；否则停在当前句的段中点。 */
  readingCompleted?: boolean | undefined;
}

function clampPercent(value: number, total: number): number {
  return total > 0 ? Math.min(100, Math.max(0, (value / total) * 100)) : 0;
}

export function ProgressBar({ current, total, synthesisReady = 0, readingCompleted }: Props) {
  const synthesis = clampPercent(synthesisReady, total);
  // 圆点相对轨道定位：用 calc 让圆心始终落在轨道两端内（轨道左右各留半圆半径）。
  // 播放中停在当前句段中点，朗读完成后走到 100%，不再停在末句起点。
  const readingRatio = readingCompleted
    ? 1
    : total > 0
      ? Math.min(1, Math.max(0, (current + 0.5) / total))
      : 0;
  const clampedReady = Math.min(Math.max(0, synthesisReady), Math.max(0, total));
  return (
    <div
      className="progress"
      role="progressbar"
      aria-label="合成进度"
      aria-valuemin={0}
      aria-valuemax={Math.max(0, total)}
      aria-valuenow={clampedReady}
      aria-valuetext={`已就绪 ${clampedReady} / ${Math.max(0, total)} 句，正在读第 ${total > 0 ? current + 1 : 0} 句`}
    >
      <div className="progress__track">
        <span className="progress__synthesis" style={{ width: `${synthesis}%` }} />
      </div>
      {total > 0 && (
        <span
          className="progress__cursor"
          style={{
            left: `calc(var(--progress-cursor-radius) + (100% - 2 * var(--progress-cursor-radius)) * ${readingRatio})`,
          }}
          aria-hidden="true"
        />
      )}
    </div>
  );
}
