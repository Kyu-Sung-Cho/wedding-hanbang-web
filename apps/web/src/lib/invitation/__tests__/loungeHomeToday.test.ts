import { describe, expect, it } from "vitest";
import {
  ASK_CONDITIONS_COPY,
  ASK_CONDITIONS_DECISION,
  EXAMPLE_HOME,
  HOME_TODAY_COPY,
  HOME_TODAY_VOICE_TIMING,
  buildHomeToday,
  buildJourneyModel,
  buildLoungeHomeToday,
  homeTodaySpeechSteps,
  journeyNextItem,
  journeyPreparedItem,
  type DecisionItem,
  type HomeTodaySpeechStep,
  type JourneyRow,
} from "@hanbang/shared/invitation";

/**
 * 웹 라운지와 앱 홈이 같이 쓰는 홈의 오늘 공유 계약(2026-12-04 파운더 "앱 시작"): 라운지 자료로 칸을 만드는 것
 * (`buildLoungeHomeToday`), 조건 묻기 앞줄(`ASK_CONDITIONS_DECISION`), 구슬이 말하는 순서(`homeTodaySpeechSteps`).
 * 웹 화면은 `HomeToday.test.tsx`·`liveLounge.test.tsx`, 앱은 `apps/mobile/src/__tests__/homeToday*.test.mjs` 가 본다.
 */

const DECISION: DecisionItem = {
  id: "action-a",
  title: "웨딩홀 투어 날짜 잡기",
  sub: "12월 20일까지",
  owner: { kind: "together" },
  target: null,
};

function home(decisions: readonly DecisionItem[], degraded: readonly "decisions"[] = []) {
  return { home: { ...EXAMPLE_HOME, decisions }, degraded };
}

function journeyRows(conditionsSummary: string | null): JourneyRow[] {
  return [...buildJourneyModel({ conditionsSummary, partnerName: "준호", venueSummary: null, venueChosen: false }).rows];
}

describe("조건 묻기 앞줄(웹과 앱이 같은 줄)", () => {
  it("함께 하는 한 줄이고 글은 조건 묻기 문장 그대로다", () => {
    expect(ASK_CONDITIONS_DECISION).toEqual({
      id: "ask-conditions",
      title: ASK_CONDITIONS_COPY.title,
      sub: ASK_CONDITIONS_COPY.sub,
      owner: { kind: "together" },
      target: "home",
    });
  });
});

describe("라운지 자료로 만드는 홈의 오늘(buildLoungeHomeToday)", () => {
  it("앞줄+정할 것, 준비 순서의 두 줄, 비어 있는 답변을 기다리는 일로 공유 규칙(buildHomeToday)을 부른 것과 같다", () => {
    const rows = journeyRows("2027년 5월, 서울, 200명");
    const model = buildLoungeHomeToday({ viewerName: "민지", home: home([DECISION]), journeyRows: rows, lead: ASK_CONDITIONS_DECISION });
    const prepared = journeyPreparedItem(rows);
    const next = journeyNextItem(rows);
    expect(prepared).not.toBeNull();
    expect(next).not.toBeNull();
    expect(model).toEqual(
      buildHomeToday({
        viewerName: "민지",
        decisions: [ASK_CONDITIONS_DECISION, DECISION],
        decisionsUnavailable: false,
        prepared: prepared ? [prepared] : [],
        waiting: [],
        next: next ? [next] : [],
      }),
    );
  });

  it("앞줄이 있으면 구슬은 그 줄을 짚고, 정할 것이 없다고 말하지 않는다", () => {
    const model = buildLoungeHomeToday({ viewerName: "민지", home: home([]), journeyRows: [], lead: ASK_CONDITIONS_DECISION });
    expect(model.lines).toEqual([HOME_TODAY_COPY.greeting("민지"), HOME_TODAY_COPY.focus(ASK_CONDITIONS_COPY.title)]);
    expect(model.lines).not.toContain(HOME_TODAY_COPY.nothingToDecide);
    const decide = model.sections[0];
    expect(decide?.key === "decide" ? decide.decisions.map((item) => item.id) : null).toEqual(["ask-conditions"]);
  });

  it("앞줄이 없으면 정할 것 순서 그대로이고, 정할 것도 없으면 구슬이 없다고 말한다", () => {
    expect(buildLoungeHomeToday({ viewerName: null, home: home([DECISION]), journeyRows: [], lead: null }).lines).toEqual([
      HOME_TODAY_COPY.greeting(null),
      HOME_TODAY_COPY.focus(DECISION.title),
    ]);
    expect(buildLoungeHomeToday({ viewerName: null, home: home([]), journeyRows: [], lead: null }).lines).toEqual([
      HOME_TODAY_COPY.nothingToDecide,
    ]);
  });

  it("홈이 정할 것을 읽지 못했으면 구슬은 말하지 않고 지금 정할 일 칸이 남아 그렇다고 말할 자리가 된다", () => {
    const model = buildLoungeHomeToday({ viewerName: "민지", home: home([], ["decisions"]), journeyRows: [], lead: ASK_CONDITIONS_DECISION });
    expect(model.lines).toEqual([]);
    expect(model.sections[0]).toMatchObject({ key: "decide", unavailable: true });
  });

  it("준비 순서를 아직 못 읽었으면 그 두 칸이 없고, 답변을 기다리는 일은 늘 숨는다(빈 칸 숨기기)", () => {
    const empty = buildLoungeHomeToday({ viewerName: "민지", home: home([DECISION]), journeyRows: [], lead: null });
    expect(empty.sections.map((section) => section.key)).toEqual(["decide"]);
    const full = buildLoungeHomeToday({ viewerName: "민지", home: home([DECISION]), journeyRows: journeyRows("2027년 5월, 서울, 200명"), lead: null });
    expect(full.sections.map((section) => section.key)).toEqual(["decide", "prepared", "next"]);
  });

  it("빈 줄로 고르면 빈 칸에 약속하지 않는 한 줄을 둔다", () => {
    const model = buildLoungeHomeToday({ viewerName: "민지", home: home([DECISION]), journeyRows: [], lead: null, emptyMode: "line" });
    expect(model.sections.map((section) => section.key)).toEqual(["decide", "prepared", "waiting", "next"]);
    for (const section of model.sections.slice(1)) {
      expect(section.key !== "decide" ? section.emptyLine : null).toBe(HOME_TODAY_COPY.emptyLine);
    }
  });
});

describe("구슬이 말하는 순서(homeTodaySpeechSteps)", () => {
  const half = () => 0.5;
  const charWait = HOME_TODAY_VOICE_TIMING.charMinMs + 0.5 * HOME_TODAY_VOICE_TIMING.charJitterMs;

  it("빠르기는 시안 값 그대로다", () => {
    expect(HOME_TODAY_VOICE_TIMING).toEqual({
      startDelayMs: 900,
      reducedStartDelayMs: 150,
      lineGapMs: 360,
      sentencePauseMs: 300,
      commaPauseMs: 150,
      charMinMs: 32,
      charJitterMs: 28,
      doubleCharChance: 0.35,
    });
  });

  it("줄마다 시작 신호 뒤 한 글자씩 보이고, 두 번에 한 번 숨 쉬며, 줄 사이에만 쉰다", () => {
    const steps: HomeTodaySpeechStep[] = [
      { kind: "line", line: 0 },
      { kind: "reveal", line: 0, count: 1 },
      { kind: "wait", ms: charWait },
      { kind: "reveal", line: 0, count: 2 },
      { kind: "pulse" },
      { kind: "wait", ms: charWait },
      { kind: "reveal", line: 0, count: 3 },
      { kind: "wait", ms: charWait },
      { kind: "wait", ms: HOME_TODAY_VOICE_TIMING.lineGapMs },
      { kind: "line", line: 1 },
      { kind: "reveal", line: 1, count: 1 },
      { kind: "wait", ms: charWait },
      { kind: "reveal", line: 1, count: 2 },
      { kind: "pulse" },
      { kind: "wait", ms: charWait },
    ];
    expect(homeTodaySpeechSteps(["가나다", "라마"], half)).toEqual(steps);
  });

  it("빈칸에서 시작하면 두 글자가 함께 나오고, 흔들림이 작으면 두 글자씩 나온다", () => {
    const reveals = (lines: string[], random: () => number) =>
      homeTodaySpeechSteps(lines, random).flatMap((step) => (step.kind === "reveal" ? [step.count] : []));
    expect(reveals(["가 나"], half)).toEqual([1, 3]);
    expect(reveals(["가나다라"], () => 0.1)).toEqual([2, 4]);
    expect(homeTodaySpeechSteps(["가나"], () => 0)).toContainEqual({ kind: "wait", ms: HOME_TODAY_VOICE_TIMING.charMinMs });
  });

  it("쉼표를 말하면 조금 더 쉬고 그때는 숨 쉬지 않는다", () => {
    const steps = homeTodaySpeechSteps(["가,나"], half);
    expect(steps).toEqual([
      { kind: "line", line: 0 },
      { kind: "reveal", line: 0, count: 1 },
      { kind: "wait", ms: charWait },
      { kind: "reveal", line: 0, count: 2 },
      { kind: "wait", ms: HOME_TODAY_VOICE_TIMING.commaPauseMs },
      { kind: "reveal", line: 0, count: 3 },
      { kind: "wait", ms: charWait },
    ]);
  });

  it("한 줄 안에서 다음 문장이 시작되면 잠깐 쉬고 새 문장 신호를 낸 뒤 그 글자를 보인다", () => {
    const steps = homeTodaySpeechSteps(["네. 좋아요"], half);
    const sentenceAt = steps.findIndex((step) => step.kind === "sentence");
    expect(steps[sentenceAt - 1]).toEqual({ kind: "wait", ms: HOME_TODAY_VOICE_TIMING.sentencePauseMs });
    expect(steps[sentenceAt + 1]).toEqual({ kind: "reveal", line: 0, count: 4 });
    expect(steps.filter((step) => step.kind === "sentence")).toHaveLength(1);
  });

  it("마지막에는 줄마다 모든 글자가 보인다", () => {
    const lines = [HOME_TODAY_COPY.greeting("민지"), HOME_TODAY_COPY.focus(ASK_CONDITIONS_COPY.title)];
    const steps = homeTodaySpeechSteps(lines);
    lines.forEach((line, index) => {
      const last = steps.filter((step) => step.kind === "reveal" && step.line === index).at(-1);
      expect(last).toEqual({ kind: "reveal", line: index, count: Array.from(line).length });
    });
  });
});
