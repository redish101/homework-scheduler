import type { Subject, TaskKind } from "./types";

export const SUBJECTS: Subject[] = [
  "语文",
  "数学",
  "英语",
  "物理",
  "化学",
  "生物",
  "历史",
  "地理",
  "政治",
];

export const SUBJECT_GROUP: Record<Subject, "language" | "science" | "humanities"> = {
  语文: "language",
  英语: "language",
  数学: "science",
  物理: "science",
  化学: "science",
  生物: "science",
  历史: "humanities",
  地理: "humanities",
  政治: "humanities",
};

export const KIND_LABEL: Record<TaskKind, string> = {
  mechanical: "机械",
  memory: "记忆",
  thinking: "思考",
  writing: "写作",
};

export const KIND_LOAD: Record<TaskKind, number> = {
  mechanical: -0.15,
  memory: 0.02,
  thinking: 0.12,
  writing: 0.18,
};

/**
 * Pairwise cognitive similarity. 1 = interchangeable (same task again),
 * 0 = moves to a completely different register. Numbers are priors, not
 * measurements: 语文/英语 are both language output, 数学/物理 share formal
 * manipulation, 史/地/政 share date-and-fact recall.
 */
const PAIRS: Record<string, number> = {
  "历史|语文": 0.6,
  "政治|语文": 0.6,
  "地理|语文": 0.45,
  "英语|语文": 0.85,
  "历史|英语": 0.5,
  "政治|英语": 0.5,
  "地理|英语": 0.4,
  "数学|英语": 0.15,
  "数学|语文": 0.15,
  "历史|数学": 0.2,
  "政治|数学": 0.2,
  "地理|数学": 0.35,
  "数学|物理": 0.8,
  "化学|数学": 0.7,
  "生物|数学": 0.4,
  "历史|物理": 0.15,
  "政治|物理": 0.15,
  "地理|物理": 0.3,
  "物理|化学": 0.7,
  "生物|物理": 0.45,
  "历史|化学": 0.2,
  "政治|化学": 0.2,
  "化学|地理": 0.25,
  "化学|生物": 0.75,
  "历史|生物": 0.35,
  "政治|生物": 0.35,
  "地理|生物": 0.5,
  "历史|政治": 0.75,
  "历史|地理": 0.65,
  "地理|政治": 0.6,
};

export function subjectSimilarity(a: Subject, b: Subject): number {
  if (a === b) return 0.9;
  const key = [a, b].sort().join("|");
  return PAIRS[key] ?? 0.25;
}

export function subjectTone(s: Subject): string {
  const g = SUBJECT_GROUP[s];
  if (g === "language") return "tone-lang";
  if (g === "science") return "tone-sci";
  return "tone-hum";
}
