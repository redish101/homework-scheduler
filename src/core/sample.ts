import type { Task } from "./types";

let seq = 0;
export function newTaskId(): string {
  seq += 1;
  return "t" + Date.now().toString(36) + seq.toString(36);
}

export function sampleTasks(): Task[] {
  const t = (
    subject: Task["subject"],
    title: string,
    minutes: number,
    difficulty: Task["difficulty"],
    kind: Task["kind"],
    priority: Task["priority"],
  ): Task => ({
    id: newTaskId() + "-" + Math.round(Math.random() * 1e6).toString(36),
    subject,
    title,
    minutes,
    difficulty,
    kind,
    priority,
  });
  return [
    t("数学", "导数专题 12 题", 45, 5, "thinking", 1),
    t("语文", "文言文背诵两篇", 25, 2, "memory", 2),
    t("英语", "阅读理解 2 篇", 30, 3, "thinking", 2),
    t("物理", "牛顿定律错题整理", 40, 4, "thinking", 1),
    t("化学", "方程式默写", 20, 1, "mechanical", 3),
    t("历史", "第五单元时间线", 30, 2, "writing", 2),
    t("数学", "选择填空限时练", 35, 4, "thinking", 1),
    t("政治", "必修二大题 3 道", 25, 3, "writing", 3),
  ];
}
