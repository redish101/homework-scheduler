import { fmtShort, fmtTime } from "../core/format";
import type { SessionApi } from "../app/useSession";

export function ReviewCard({ api }: { api: SessionApi }) {
  const s = api.state;
  const r = s?.review;
  if (!s || !r) return null;
  const diff = r.actual - r.planned;
  const diffText =
    Math.abs(diff) < 1 ? "和预计几乎一致" : diff > 0 ? "比预计多用 " + Math.round(diff) + " 分钟" : "比预计快 " + Math.round(-diff) + " 分钟";
  const paceText =
    r.paceAfter > r.paceBefore + 0.005
      ? "你的估时略偏乐观，下次" + r.subject + "会按 ×" + r.paceAfter.toFixed(2) + " 估"
      : r.paceAfter < r.paceBefore - 0.005
        ? "你的估时偏保守，下次" + r.subject + "会按 ×" + r.paceAfter.toFixed(2) + " 估"
        : "估时很准，继续按这个节奏";

  const close = () => {
    void api.dismissReview();
  };

  return (
    <div className="overlay">
      <div className="dialog" role="dialog" aria-modal="true" aria-label="完成回顾">
        <h2>「{r.title}」完成</h2>
        <p className="muted small" style={{ marginTop: 0 }}>
          {r.subject} · 计划 {fmtShort(r.planned)}，实际 {fmtShort(r.actual)}
          {r.skipped ? "（已跳过）" : ""}
        </p>

        <div className="stats" style={{ gap: "10px 32px", margin: "14px 0" }}>
          <div className="stat">
            <div className="k">用时差</div>
            <div className="v" style={{ fontSize: "1.15rem", color: diff > r.planned * 0.15 ? "var(--amber)" : "var(--green)" }}>
              {diffText}
            </div>
          </div>
          <div className="stat">
            <div className="k">注意力</div>
            <div className="v" style={{ fontSize: "1.15rem" }}>
              {r.aStart.toFixed(2)} → {r.aEnd.toFixed(2)}
            </div>
          </div>
          {r.focus !== undefined ? (
            <div className="stat">
              <div className="k">自评专注</div>
              <div className="v" style={{ fontSize: "1.15rem" }}>{r.focus}/5</div>
            </div>
          ) : null}
        </div>

        <p className="small" style={{ marginBottom: 4 }}>
          {paceText}。
        </p>

        <p className="small muted" style={{ marginBottom: 0 }}>
          {r.done ? (
            "全部做完了。"
          ) : (
            <>
              {r.orderChanged ? "剩下的顺序已重排（有变化）。" : "剩下的顺序不变。"} 预计结束{" "}
              {r.finishAfter ? fmtTime(r.finishAfter) : "—"}
              {r.finishBefore && r.finishAfter && Math.abs(r.finishAfter - r.finishBefore) > 60000
                ? "（原来 " + fmtTime(r.finishBefore) + "）"
                : ""}
              。
            </>
          )}
        </p>

        <div className="actions">
          {r.done ? (
            <button className="btn btn-primary" onClick={close}>
              看今晚总结
            </button>
          ) : r.nextIsBreak ? (
            <>
              <button className="btn btn-ghost" onClick={() => { void api.dismissReview(); api.skipBreak(); }}>
                不休息，继续
              </button>
              <button className="btn btn-primary" onClick={() => { void api.dismissReview(); api.startBreak(r.nextBreakMinutes); }}>
                休息 {r.nextBreakMinutes} 分钟
              </button>
            </>
          ) : (
            <button className="btn btn-primary" onClick={close}>
              继续下一项
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
