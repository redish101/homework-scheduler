import { useState } from "react";
import { useSession } from "./app/useSession";
import { FocusScreen } from "./ui/FocusScreen";
import { HistoryDialog } from "./ui/HistoryDialog";
import { InputScreen } from "./ui/InputScreen";
import { PlanScreen } from "./ui/PlanScreen";
import { SummaryScreen } from "./ui/SummaryScreen";

export default function App() {
  const api = useSession();
  const [historyOpen, setHistoryOpen] = useState(false);
  const s = api.state;

  const lede = !s
    ? "填清单 → 出计划 → 跟着做。每完成一项，后面的安排都会按你的真实速度重排。"
    : s.phase === "plan"
      ? "计划已生成。所有时间都换算成等效分钟，比较的是你真正坐在桌前的时间。"
      : s.phase === "done"
        ? "今晚收工。"
        : "跟着做就行。切换页面会自动暂停计时，进度随时保存在本机。";

  const showFocus = !!s && (s.phase === "focus" || (s.phase === "done" && !!s.review));

  return (
    <div className="wrap">
      <header className="page-header">
        <div className="row">
          <div style={{ minWidth: 0 }}>
            <h1>作业调度</h1>
            <p>{lede}</p>
          </div>
          <span className="spacer" />
          <div className="row">
            {api.busy ? <span className="badge warn">重算中…</span> : null}
            <button className="btn" onClick={() => setHistoryOpen(true)}>
              历史
            </button>
            {s ? (
              <button
                className="btn btn-ghost"
                onClick={() => {
                  if (window.confirm("放弃这一单？当前进度会丢失（作业清单会保留）。")) api.discard();
                }}
              >
                放弃
              </button>
            ) : null}
          </div>
        </div>
      </header>

      {api.awayNotice ? (
        <div className="notice">
          <span>{api.awayNotice}</span>
          <button className="btn btn-sm" onClick={api.clearNotice}>
            知道了
          </button>
        </div>
      ) : null}
      {api.error ? <div className="error">{api.error}</div> : null}

      {!s ? <InputScreen onStart={api.begin} busy={api.busy} /> : null}
      {s && s.phase === "plan" ? (
        <PlanScreen
          state={s}
          onStart={api.beginFocus}
          onEdit={() => {
            if (window.confirm("返回清单？当前计划会重新计算。")) api.discard();
          }}
        />
      ) : null}
      {showFocus ? <FocusScreen api={api} onSummary={() => void api.dismissReview()} /> : null}
      {s && s.phase === "done" && !s.review ? (
        <SummaryScreen
          api={api}
          onHistory={() => setHistoryOpen(true)}
          onAgain={() => {
            api.discard();
          }}
        />
      ) : null}

      <footer className="foot">
        <span>homework-scheduler</span>
        <span>·</span>
        <span>所有数据只存在这台设备的 localStorage 中</span>
        <span className="spacer" />
        <span>模型与最优性说明见 README</span>
      </footer>

      {historyOpen ? <HistoryDialog onClose={() => setHistoryOpen(false)} /> : null}
    </div>
  );
}
