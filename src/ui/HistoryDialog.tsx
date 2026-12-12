import { useState } from "react";
import { fmtDate, fmtShort } from "../core/format";
import { clearHistory, loadHistory } from "../core/storage";
import type { SessionSummary } from "../core/session";

export function HistoryDialog({ onClose }: { onClose: () => void }) {
  const [items, setItems] = useState<SessionSummary[]>(() => loadHistory().slice().reverse());

  return (
    <div className="overlay" onClick={onClose}>
      <div className="dialog" role="dialog" aria-modal="true" aria-label="历史记录" style={{ maxWidth: 660 }} onClick={(e) => e.stopPropagation()}>
        <h2>历史记录</h2>
        <p className="small muted" style={{ marginTop: 0 }}>
          只存在这台设备的浏览器里，不会上传。
        </p>
        {items.length === 0 ? (
          <p className="muted small">还没有完成过任何一次。</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>时间</th>
                  <th className="num">作业</th>
                  <th className="num">实际</th>
                  <th className="num">计划</th>
                  <th className="num">休息</th>
                </tr>
              </thead>
              <tbody>
                {items.map((it) => (
                  <tr key={it.id + it.finishedAt}>
                    <td className="muted small">{fmtDate(it.finishedAt)}</td>
                    <td className="num">{it.taskCount}</td>
                    <td className="num">{fmtShort(it.actualMinutes)}</td>
                    <td className="num muted">{fmtShort(it.plannedMinutes)}</td>
                    <td className="num muted">{fmtShort(it.breakMinutes)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="actions">
          {items.length > 0 ? (
            <button
              className="btn btn-ghost"
              onClick={() => {
                if (window.confirm("清空全部历史记录？")) {
                  clearHistory();
                  setItems([]);
                }
              }}
            >
              清空历史
            </button>
          ) : null}
          <button className="btn" onClick={onClose}>
            关闭
          </button>
        </div>
      </div>
    </div>
  );
}
