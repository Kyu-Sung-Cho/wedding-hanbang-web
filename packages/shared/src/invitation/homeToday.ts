import { HOME_COPY } from "./copy";
import { HOME_STATE_COPY } from "./copyStates";
import type { JourneyStageKey } from "./journey";
import type { DecisionItem, InvitationRouteKey, JourneyRow } from "./types";

/**
 * 청첩장 홈의 오늘(2026-12-03 구슬 시안 ③, 파운더 "시안대로 시작", 2026-12-04 "③ 시작").
 *
 * 들어오면 구슬이 하루에 한 번 오늘 할 일을 말하고, 그 아래를 사업계획서 첫 화면의 네 칸(지금 정할 일, 아모라가
 * 준비한 것, 답변을 기다리는 일, 다음 안내)으로 나눈다. 웹 라운지가 먼저 쓰고 앱 홈도 같은 규칙을 쓴다(앱은 다음 PR).
 *
 * 칸에는 운영에서 오늘 실제로 있는 것만 넣는다(2026-11-18 파운더 결정 "오늘 되는 것만 약속"을 홈에도 쓴다). 넣을 것이
 * 없는 칸은 `HOME_TODAY_EMPTY_MODE` 대로 숨기거나("hide") 아무것도 약속하지 않는 한 줄만 둔다("line"). 구슬의 말은
 * 정해 둔 문장에 이미 있는 자료(정할 것의 제목)만 넣는다. AI 를 부르지 않고 서버에 새로 남기는 것도 없다.
 */

export type HomeTodaySectionKey = "decide" | "prepared" | "waiting" | "next";

/** 정할 것이 아닌 칸(아모라가 준비한 것, 답변을 기다리는 일, 다음 안내)의 한 줄. 꼬리표가 없다. */
export type HomeTodayItem = {
  id: string;
  title: string;
  sub: string | null;
  /** 누르면 갈 화면. 없으면 누를 수 없는 줄. */
  target: InvitationRouteKey | null;
};

export type HomeTodaySection =
  | {
      key: "decide";
      heading: string;
      /** 맨 앞 줄이 구슬이 짚는 오늘의 한 가지다. */
      decisions: readonly DecisionItem[];
      /** 정할 것 목록을 읽지 못했다. 화면은 이 칸에 다시 불러오기를 둔다. */
      unavailable: boolean;
    }
  | {
      key: Exclude<HomeTodaySectionKey, "decide">;
      heading: string;
      items: readonly HomeTodayItem[];
      /** 비어 있을 때 두는 한 줄("line" 일 때만). 줄이 있으면 null. */
      emptyLine: string | null;
    };

export type HomeTodayModel = {
  /** 구슬이 말할 줄. 비어 있으면(정할 것을 읽지 못했을 때) 구슬 자리를 그리지 않는다. */
  lines: readonly string[];
  sections: readonly HomeTodaySection[];
};

export type HomeTodayEmptyMode = "hide" | "line";

/**
 * 빈 칸을 어떻게 둘지. 파운더가 PR 표에서 고른다(2026-12-04 리드 지시). 기본은 숨기기다. 오늘 운영에는 업체 문의가
 * 없어서(웨딩홀 자료 0곳, 보내기 스위치 꺼짐) "답변을 기다리는 일"은 제목만 보여도 아직 없는 일을 약속하게 된다.
 * "지금 정할 일"은 어느 쪽이든 빈 칸으로 그리지 않는다. 정할 것이 정말 없으면 구슬이 그렇다고 말한다.
 */
export const HOME_TODAY_EMPTY_MODE: HomeTodayEmptyMode = "hide";

export const HOME_TODAY_COPY = {
  headings: {
    decide: "지금 정할 일",
    prepared: "아모라가 준비한 것",
    waiting: "답변을 기다리는 일",
    next: "다음 안내",
  },
  greeting: (name: string | null) => (name ? `${name} 님, 오늘은 하나만 정하면 돼요.` : "오늘은 하나만 정하면 돼요."),
  /** 맨 앞 정할 것을 짚는 줄. "부터"는 받침과 상관없이 붙어 제목이 무엇이든 맞다. */
  focus: (title: string) => `${title}부터 해요.`,
  /** 정할 것이 정말 없을 때 구슬이 하는 말. 원래 홈이 그 자리에 쓰던 문장 그대로다. */
  nothingToDecide: HOME_STATE_COPY.noDecisions,
  /** "아모라가 준비한 것"의 준비 순서 줄 아래 글. 지금 단계를 알려 줄 뿐 무엇을 해 주겠다고 하지 않는다. */
  journeyNow: (stage: string) => `지금은 ${stage} 차례예요`,
  /** "line" 일 때 빈 칸에 두는 한 줄. 무엇이 올 거라고 약속하지 않는다. */
  emptyLine: "지금은 비어 있어요.",
} as const;

/**
 * 웨딩홀 단계의 설명("조건에 맞는 홀부터 비교해요")은 다음 안내로 홈에 올리지 않는다. 운영에 웨딩홀 자료가 아직
 * 없어 비교가 되지 않는다(오늘 되는 것만 약속). 단계 이름은 그대로 보인다.
 */
const HINTS_KEPT_OFF_HOME: ReadonlySet<string> = new Set<JourneyStageKey>(["venue"]);

function nowRow(rows: readonly JourneyRow[]): { row: JourneyRow; index: number } | null {
  const index = rows.findIndex((row) => row.state === "now" && !row.off);
  return index < 0 ? null : { row: rows[index], index };
}

/**
 * "아모라가 준비한 것"의 준비 순서 한 줄. 조건(희망 시기·지역·하객 수)을 다 알려 준 뒤에만 둔다. 그 전에는 순서의 첫
 * 단계가 조건 알려주기라 두 분에게 맞춰 세운 순서라고 할 수 없다.
 */
export function journeyPreparedItem(rows: readonly JourneyRow[]): HomeTodayItem | null {
  const conditions = rows.find((row) => row.key === "conditions");
  if (!conditions || conditions.state !== "done") return null;
  const now = nowRow(rows);
  return {
    id: "journey",
    title: HOME_COPY.nav.journey,
    sub: now ? HOME_TODAY_COPY.journeyNow(now.row.title) : null,
    target: "journey",
  };
}

/** "다음 안내" 한 줄: 지금 단계 다음의 첫 단계(이번 계획에서 뺀 단계는 건너뛴다). 지금 단계가 없거나 마지막이면 null. */
export function journeyNextItem(rows: readonly JourneyRow[]): HomeTodayItem | null {
  const now = nowRow(rows);
  if (!now) return null;
  const next = rows.slice(now.index + 1).find((row) => !row.off && row.state === "next");
  if (!next) return null;
  return {
    id: `journey-${next.key}`,
    title: next.title,
    sub: HINTS_KEPT_OFF_HOME.has(next.key) ? null : next.sub,
    target: "journey",
  };
}

function personName(name: string | null): string | null {
  const trimmed = name?.trim() ?? "";
  return trimmed === "" ? null : trimmed;
}

/** 구슬이 할 말. 정할 것이 있으면 인사와 맨 앞 한 가지, 정말 없으면 없다는 말, 읽지 못했으면 아무 말도 하지 않는다. */
function speechLines(name: string | null, decisions: readonly DecisionItem[], unavailable: boolean): string[] {
  if (unavailable) return [];
  if (decisions.length === 0) return [HOME_TODAY_COPY.nothingToDecide];
  const first = decisions[0].title.trim();
  const greeting = HOME_TODAY_COPY.greeting(personName(name));
  return first === "" ? [greeting] : [greeting, HOME_TODAY_COPY.focus(first)];
}

/**
 * 홈의 오늘을 만든다. 칸 순서는 지금 정할 일 → 아모라가 준비한 것 → 답변을 기다리는 일 → 다음 안내로 늘 같다.
 *
 * @param input.decisions 앞줄(조건 묻기)을 더한 정할 것. 맨 앞 줄이 오늘의 한 가지다.
 * @param input.decisionsUnavailable 정할 것을 읽지 못했다. 구슬은 말하지 않고, 정할 것 칸은 남아 다시 불러오기를 둔다.
 * @param input.waiting 답을 기다리는 문의. 오늘 운영에는 문의가 없어 웹은 빈 목록을 넘긴다(서버가 주면 채운다).
 */
export function buildHomeToday(input: {
  viewerName: string | null;
  decisions: readonly DecisionItem[];
  decisionsUnavailable: boolean;
  prepared: readonly HomeTodayItem[];
  waiting: readonly HomeTodayItem[];
  next: readonly HomeTodayItem[];
  emptyMode?: HomeTodayEmptyMode;
}): HomeTodayModel {
  const mode = input.emptyMode ?? HOME_TODAY_EMPTY_MODE;
  const { headings } = HOME_TODAY_COPY;
  const sections: HomeTodaySection[] = [];

  if (input.decisions.length > 0 || input.decisionsUnavailable) {
    sections.push({
      key: "decide",
      heading: headings.decide,
      decisions: input.decisions,
      unavailable: input.decisionsUnavailable,
    });
  }
  for (const key of ["prepared", "waiting", "next"] as const) {
    const items = input[key];
    if (items.length === 0 && mode === "hide") continue;
    sections.push({
      key,
      heading: headings[key],
      items,
      emptyLine: items.length === 0 ? HOME_TODAY_COPY.emptyLine : null,
    });
  }

  return {
    lines: speechLines(input.viewerName, input.decisions, input.decisionsUnavailable),
    sections,
  };
}
