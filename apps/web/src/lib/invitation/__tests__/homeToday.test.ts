import { describe, expect, it } from "vitest";
import {
  HOME_COPY,
  HOME_STATE_COPY,
  HOME_TODAY_COPY,
  HOME_TODAY_EMPTY_MODE,
  buildHomeToday,
  buildJourneyModel,
  journeyNextItem,
  journeyPreparedItem,
  type DecisionItem,
  type HomeTodayItem,
  type JourneyFacts,
  type JourneyPlan,
} from "@hanbang/shared/invitation";

/**
 * 청첩장 홈의 오늘(2026-12-03 구슬 시안 ③): 구슬이 하루 한 번 할 말과 네 칸을 나누는 규칙. 웹 화면은
 * `HomeToday.test.tsx`, 실제 커플 라운지는 `liveLounge.test.tsx` 가 본다.
 */

const DECISION_A: DecisionItem = {
  id: "action-a",
  title: "웨딩홀 투어 날짜 잡기",
  sub: "12월 20일까지",
  owner: { kind: "together" },
  target: null,
};
const DECISION_B: DecisionItem = {
  id: "action-b",
  title: "양가 인사 순서 정하기",
  sub: null,
  owner: { kind: "person", name: "준호" },
  target: null,
};
const ITEM: HomeTodayItem = { id: "item", title: "준비 순서", sub: null, target: "journey" };

function build(overrides: Partial<Parameters<typeof buildHomeToday>[0]> = {}) {
  return buildHomeToday({
    viewerName: "민지",
    decisions: [DECISION_A, DECISION_B],
    decisionsUnavailable: false,
    prepared: [],
    waiting: [],
    next: [],
    ...overrides,
  });
}

function rows(facts: Partial<JourneyFacts> = {}, plan?: JourneyPlan) {
  return buildJourneyModel(
    {
      conditionsSummary: "2027년 5월, 서울, 200명",
      partnerName: null,
      venueSummary: null,
      venueChosen: false,
      ...facts,
    },
    plan,
  ).rows;
}

describe("구슬이 할 말", () => {
  it("정할 것이 있으면 이름을 불러 인사하고, 맨 앞 한 가지를 짚는다", () => {
    expect(build().lines).toEqual(["민지 님, 오늘은 하나만 정하면 돼요.", "웨딩홀 투어 날짜 잡기부터 해요."]);
  });

  it("이름이 없거나 빈칸뿐이면 이름 없이 인사한다", () => {
    expect(build({ viewerName: null }).lines[0]).toBe("오늘은 하나만 정하면 돼요.");
    expect(build({ viewerName: "  " }).lines[0]).toBe("오늘은 하나만 정하면 돼요.");
  });

  it("맨 앞 제목이 비어 있으면 짚는 줄 없이 인사만 한다", () => {
    expect(build({ decisions: [{ ...DECISION_A, title: " " }] }).lines).toEqual([HOME_TODAY_COPY.greeting("민지")]);
  });

  it("정할 것이 정말 없으면 원래 홈의 그 문장으로 없다고 말한다", () => {
    expect(build({ decisions: [] }).lines).toEqual([HOME_STATE_COPY.noDecisions]);
  });

  it("정할 것을 읽지 못했으면 아무 말도 하지 않는다(없다고도, 하나만이라고도 하지 않는다)", () => {
    expect(build({ decisionsUnavailable: true }).lines).toEqual([]);
    expect(build({ decisions: [], decisionsUnavailable: true }).lines).toEqual([]);
  });

  it("말은 정해 둔 문장과 정할 것의 제목뿐이다(다른 칸의 글을 섞지 않는다)", () => {
    const spoken = build({ prepared: [{ ...ITEM, sub: "비밀" }], next: [{ ...ITEM, title: "다음" }] }).lines.join(" ");
    expect(spoken).not.toContain("비밀");
    expect(spoken).not.toContain("다음");
  });
});

describe("네 칸", () => {
  it("순서는 지금 정할 일 → 아모라가 준비한 것 → 답변을 기다리는 일 → 다음 안내로 늘 같다", () => {
    const model = build({ prepared: [ITEM], waiting: [ITEM], next: [ITEM] });
    expect(model.sections.map((section) => section.key)).toEqual(["decide", "prepared", "waiting", "next"]);
    expect(model.sections.map((section) => section.heading)).toEqual([
      "지금 정할 일",
      "아모라가 준비한 것",
      "답변을 기다리는 일",
      "다음 안내",
    ]);
  });

  it("지금 정할 일은 받은 순서 그대로다(맨 앞이 오늘의 한 가지)", () => {
    const decide = build().sections[0];
    expect(decide.key).toBe("decide");
    expect(decide.key === "decide" ? decide.decisions.map((item) => item.id) : []).toEqual(["action-a", "action-b"]);
  });

  it("기본은 빈 칸을 숨긴다", () => {
    expect(HOME_TODAY_EMPTY_MODE).toBe("hide");
    const model = build({ next: [ITEM] });
    expect(model.sections.map((section) => section.key)).toEqual(["decide", "next"]);
  });

  it("빈 줄로 두면 빈 칸에 아무것도 약속하지 않는 한 줄을 둔다. 지금 정할 일은 그래도 빈 칸으로 그리지 않는다", () => {
    const model = build({ decisions: [], emptyMode: "line", next: [ITEM] });
    expect(model.sections.map((section) => section.key)).toEqual(["prepared", "waiting", "next"]);
    const lines = model.sections.map((section) => (section.key === "decide" ? null : section.emptyLine));
    expect(lines).toEqual([HOME_TODAY_COPY.emptyLine, HOME_TODAY_COPY.emptyLine, null]);
  });

  it("정할 것을 읽지 못했으면 지금 정할 일 칸이 남아 다시 불러오기 자리가 된다", () => {
    const model = build({ decisions: [], decisionsUnavailable: true });
    expect(model.sections).toEqual([
      { key: "decide", heading: "지금 정할 일", decisions: [], unavailable: true },
    ]);
  });
});

describe("준비 순서에서 오는 줄", () => {
  it("조건을 다 알려 준 뒤에만 아모라가 준비한 것에 준비 순서가 오고, 지금 단계를 알려 준다", () => {
    expect(journeyPreparedItem(rows({ conditionsSummary: null }))).toBeNull();
    expect(journeyPreparedItem(rows())).toEqual({
      id: "journey",
      title: HOME_COPY.nav.journey,
      sub: "지금은 파트너와 함께하기 차례예요",
      target: "journey",
    });
    expect(journeyPreparedItem(rows({ partnerName: "준호" }))?.sub).toBe("지금은 웨딩홀 상담과 계약 차례예요");
  });

  it("다음 안내는 지금 단계 바로 다음 단계이고, 이번 계획에서 뺀 단계는 건너뛴다", () => {
    const venueChosen = rows({ partnerName: "준호", venueChosen: true, venueSummary: "가온 웨딩홀" });
    expect(journeyNextItem(venueChosen)).toEqual({
      id: "journey-styling",
      title: "촬영, 드레스, 메이크업",
      sub: "홀이 정해지면 일정을 맞춰요",
      target: "journey",
    });
    const familiesOff = rows({ partnerName: "준호" }, { off: ["families"], addOns: [] });
    expect(journeyNextItem(familiesOff)?.title).toBe("촬영, 드레스, 메이크업");
    expect(journeyNextItem(rows({ partnerName: "준호" }))?.title).toBe("첫인사와 상견례");
  });

  it("웨딩홀 단계가 다음이면 단계 이름만 두고 홀 비교 설명은 올리지 않는다(운영에 홀 자료가 없다)", () => {
    const next = journeyNextItem(rows());
    expect(next?.title).toBe("웨딩홀 상담과 계약");
    expect(next?.sub).toBeNull();
  });

  it("조건이 비어 있으면 다음 안내는 조건 다음 단계다", () => {
    expect(journeyNextItem(rows({ conditionsSummary: null }))?.title).toBe("파트너와 함께하기");
  });

  it("지금 단계가 없으면(모두 끝나거나 목록이 비면) 다음 안내도 준비 순서의 지금 단계도 없다", () => {
    expect(journeyNextItem([])).toBeNull();
    expect(journeyPreparedItem([])).toBeNull();
    const allDone = rows().map((row) => ({ ...row, state: "done" as const }));
    expect(journeyNextItem(allDone)).toBeNull();
    expect(journeyPreparedItem(allDone)?.sub).toBeNull();
  });
});
