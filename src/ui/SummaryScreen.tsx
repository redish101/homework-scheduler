import { useMemo } from "react";
import { fmtMinutes, fmtShort, fmtTime } from "../core/format";
import { taskMap } from "../core/session";
import type { SessionApi } from "../app/useSession";
import type { Subject } from "../core/types";
import { Section, Stat, SubjectBadge } from "./common";

export function SummaryScreen({ api, onHistory, onAgain }: { api: SessionApi; onHistory: () => void; onAgain: () => void }) {
  const s = api.state;
  const sum = s?.summary;
  const tasks = useMemo(() => taskMap(s?.tasks ?? []), [s?.tasks]);

  if (!s || !sum) return null;

  const breakMinutes = s.history.filter((h) => h.kind === "break").reduce((acc, h) => acc + (h.minutes ?? 0), 0);
  const deskMinutes = sum.actualMinutes + breakMinutes;
  const overrunPct = sum.plannedMinutes > 0 ? (sum.actualMinutes - sum.plannedMinutes) / sum.plannedMinutes : 0;
  const paceEntries = Object.entries(sum.pace).sort((a, b) => b[1].count - a[1].count);

  return (
    <>
      <section className="card">
        <h2>今晚总结</h2>
        <div className="stats">
          <Stat k="坐在桌前" v={fmtShort(deskMinutes)} sub={fmtTime(sum.finishedAt) + " 收工"} />
          <Stat k="作业用时" v={fmtShort(sum.actualMinutes)} />
          <Stat k="休息" v={fmtShort(breakMinutes)} />
          <Stat k="完成" v={sum.taskCount + " / " + (sum.taskCount + sum.skipped)} sub={sum.skipped > 0 ? "跳过 " + sum.skipped + " 项" : undefined} />
        </div>
        <p className="small" style={{ marginTop: 12 }}>
          {sum.actualMinutes === 0 ? (
            "这次没有完成任何一项。"
          ) : Math.abs(overrunPct) < 0.05 ? (
            "实际用时和计划基本一致，你的估时值得信任。"
          ) : overrunPct > 0 ? (
            <>
              实际比计划多用了 <b>{fmtMinutes(sum.actualMinutes - sum.plannedMinutes)}</b>（+{Math.round(overrunPct * 100)}%）。
              下次填清单时，可以整体把估时上调 {Math.round(overrunPct * 100)}%。
            </>
          ) : (
            <>
              实际比计划少了 <b>{fmtMinutes(sum.plannedMinutes - sum.actualMinutes)}</b>，估时偏保守，可以把时间填紧一点。
            </>
          )}
        </p>
      </section>

      <Section title="逐项回顾">
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>作业</th>
                <th className="num">计划</th>
                <th className="num">实际</th>
                <th className="num">差</th>
                <th className="num">结束注意力</th>
              </tr>
            </thead>
            <tbody>
              {s.results.map((r) => {
                const t = tasks.get(r.id);
                const d = r.actual - r.planned;
                return (
                  <tr key={r.id}>
                    <td>
                      {t ? <SubjectBadge subject={t.subject} /> : null} {t ? t.title : r.id}
                      {r.skipped ? <span className="badge" style={{ marginLeft: 6 }}>跳过</span> : null}
                    </td>
                    <td className="num">{Math.round(r.planned)}</td>
                    <td className="num">{r.skipped ? "—" : Math.round(r.actual)}</td>
                    <td className="num" style={{ color: d > r.planned * 0.15 ? "var(--amber)" : d < 0 ? "var(--green)" : undefined }}>
                      {r.skipped ? "—" : (d > 0 ? "+" : "") + Math.round(d)}
                    </td>
                    <td className="num">{r.aEnd.toFixed(2)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Section>

      <Section title="学到的估时系数" sub="下次会自动用在同类科目上">
        {paceEntries.length === 0 ? (
          <p className="muted small">这次还没有足够的数据。</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>科目</th>
                  <th className="num">系数</th>
                  <th className="num">样本</th>
                  <th>含义</th>
                </tr>
              </thead>
              <tbody>
                {paceEntries.map(([subject, v]) => (
                  <tr key={subject}>
                    <td>
                      <SubjectBadge subject={subject as Subject} />
                    </td>
                    <td className="num">×{v.pace.toFixed(2)}</td>
                    <td className="num">{v.count}</td>
                    <td className="muted">
                      {v.pace > 1.05 ? "比你以为的慢 " + Math.round((v.pace - 1) * 100) + "%" : v.pace < 0.95 ? "比你以为的快 " + Math.round((1 - v.pace) * 100) + "%" : "估得很准"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <div className="steps-actions">
        <button className="btn btn-primary btn-lg" onClick={onAgain}>
          再来一单
        </button>
        <button className="btn" onClick={onHistory}>
          查看历史
        </button>
      </div>
    </>
  );
}
