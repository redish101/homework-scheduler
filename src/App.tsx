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
    ? "录入清单，生成计划，按计划执行。每完成一项，剩余安排按实际用时重算。"
    : s.phase === "plan"
      ? "计划已生成。所有时间折算为等效分钟，衡量的是实际投入的总时长。"
      : s.phase === "done"
        ? "本次计划已完成。"
        : "按计划执行。进度自动保存在本机，切换页面不影响计时。";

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
                  if (window.confirm("放弃当前计划？进度将丢失（作业清单会保留）。")) api.discard();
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
            关闭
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
            if (window.confirm("返回清单？当前计划将重新计算。")) api.discard();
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
        <span>数据仅保存在本机浏览器（localStorage）</span>
        <span className="spacer" />
        <span>模型与最优性说明见 README</span>
      </footer>

      {historyOpen ? <HistoryDialog onClose={() => setHistoryOpen(false)} /> : null}
    </div>
  );
}
