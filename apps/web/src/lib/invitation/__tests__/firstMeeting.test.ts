import { describe, expect, it } from "vitest";
import {
  FIRST_CHAT_CARRY_COPY,
  FIRST_CHAT_COPY,
  FIRST_MEETING_COPY,
  FIRST_MEETING_TTL_MS,
  PREPARATION_START_STAGES,
  firstChatCarryOver,
  firstMeetingTiming,
  parseFirstMeetingAnswers,
  serializeFirstMeetingAnswers,
  type FirstMeetingAnswers,
  type FirstMeetingTimingChoice,
} from "@hanbang/shared/invitation";

/**
 * 랜딩 첫 만남의 답(2026-12-03 구슬 시안)이 가입 뒤 첫 대화까지 가는 길의 규칙. 화면은 `FirstMeeting.test.tsx`,
 * 저장소는 `firstMeetingAnswers.test.ts`, 첫 대화는 `liveLounge.test.tsx` 가 본다.
 */

/** 한국 2026-12-03 12:00. */
const DEC_3 = Date.UTC(2026, 11, 3, 3, 0);
const DAY = 24 * 60 * 60 * 1000;

function answers(stage: FirstMeetingAnswers["stage"], choice: FirstMeetingTimingChoice, at: number): FirstMeetingAnswers {
  return { stage, timing: firstMeetingTiming(choice, at), savedAt: at };
}

describe("고른 시기를 고른 날의 해로 굳힌다", () => {
  it("올해·내년은 고른 날(한국 시간) 기준이다", () => {
    expect(firstMeetingTiming("this-year", DEC_3)).toEqual({ kind: "this-year", year: 2026 });
    expect(firstMeetingTiming("next-first-half", DEC_3)).toEqual({ kind: "first-half", year: 2027 });
    expect(firstMeetingTiming("next-second-half", DEC_3)).toEqual({ kind: "second-half", year: 2027 });
    expect(firstMeetingTiming("unknown", DEC_3)).toEqual({ kind: "unknown" });
  });

  it("한국 새해 첫 시간에는 UTC 가 아직 작년이어도 새해로 센다", () => {
    // 한국 2027-01-01 00:30 은 UTC 로 2026-12-31 15:30 이다. UTC 로 읽으면 "올해"가 2026 이 된다.
    const newYearKst = Date.UTC(2026, 11, 31, 15, 30);
    expect(firstMeetingTiming("this-year", newYearKst)).toEqual({ kind: "this-year", year: 2027 });
    expect(firstMeetingTiming("next-first-half", newYearKst)).toEqual({ kind: "first-half", year: 2028 });
  });
});

describe("저장하는 모양", () => {
  it("단계·시기·고른 시각만 담고 그대로 되읽는다", () => {
    for (const stage of PREPARATION_START_STAGES) {
      for (const { id } of FIRST_MEETING_COPY.timings) {
        const original = answers(stage, id, DEC_3);
        const raw = serializeFirstMeetingAnswers(original);
        expect(Object.keys(JSON.parse(raw)).sort()).toEqual(["savedAt", "stage", "timing", "v"]);
        expect(parseFirstMeetingAnswers(raw, DEC_3 + 1000)).toEqual(original);
      }
    }
  });

  it("기간이 지났거나, 고른 시각이 지금보다 뒤거나, 모양이 깨졌으면 쓰지 않는다", () => {
    const raw = serializeFirstMeetingAnswers(answers("start", "next-first-half", DEC_3));
    expect(parseFirstMeetingAnswers(raw, DEC_3 + FIRST_MEETING_TTL_MS)).not.toBeNull();
    expect(parseFirstMeetingAnswers(raw, DEC_3 + FIRST_MEETING_TTL_MS + 1), "기간이 지났다").toBeNull();
    expect(parseFirstMeetingAnswers(raw, DEC_3 - 1), "기기 시계가 뒤로 갔다").toBeNull();
    expect(FIRST_MEETING_TTL_MS).toBe(7 * DAY);

    const valid = JSON.parse(raw) as Record<string, unknown>;
    const broken: unknown[] = [
      null,
      "",
      "not json",
      "[]",
      JSON.stringify({ ...valid, v: 2 }),
      JSON.stringify({ ...valid, stage: "planning" }),
      JSON.stringify({ ...valid, timing: { kind: "first-half" } }),
      JSON.stringify({ ...valid, timing: { kind: "first-half", year: 2027.5 } }),
      JSON.stringify({ ...valid, timing: { kind: "first-half", year: 1999 } }),
      JSON.stringify({ ...valid, timing: { kind: "summer", year: 2027 } }),
      JSON.stringify({ ...valid, savedAt: "2026-12-03" }),
      JSON.stringify({ ...valid, savedAt: undefined }),
      // 길이를 막는다: 저장소에 끼어든 큰 값을 그대로 풀지 않는다.
      JSON.stringify({ ...valid, padding: "가".repeat(300) }),
    ];
    for (const value of broken) expect(parseFirstMeetingAnswers(value, DEC_3 + 1000), String(value)).toBeNull();
  });
});

describe("가입 뒤 첫 대화가 이어 받는 것", () => {
  it("단계는 골라 둔 채로, 첫 인사는 단계를 다시 묻지 않는다", () => {
    for (const stage of PREPARATION_START_STAGES) {
      const carry = firstChatCarryOver(answers(stage, "next-first-half", DEC_3), DEC_3);
      expect(carry.stage).toBe(stage);
      expect(carry.greeting).toBe(FIRST_CHAT_CARRY_COPY.greeting);
      expect(carry.greeting).not.toBe(FIRST_CHAT_COPY.greeting);
      expect(carry.greeting, "이어 받은 첫 인사가 다시 묻는다").not.toMatch(/\?/u);
    }
  });

  it("상반기·하반기는 그 안의 달만 보이고 몇 월인지로 좁혀 묻는다", () => {
    const first = firstChatCarryOver(answers("start", "next-first-half", DEC_3), DEC_3);
    expect(first).toMatchObject({ year: 2027, months: [3, 4, 5, 6], askWhen: "내년 상반기라고 하셨죠. 몇 월이 좋으세요?" });
    const second = firstChatCarryOver(answers("researching", "next-second-half", DEC_3), DEC_3);
    expect(second).toMatchObject({ year: 2027, months: [9, 10, 11, 12], askWhen: "내년 하반기라고 하셨죠. 몇 월이 좋으세요?" });
    // 원래 물음("예식은 언제쯤 생각하세요?")을 다시 하지 않는다.
    for (const carry of [first, second]) expect(carry.askWhen).not.toBe(FIRST_CHAT_COPY.askWhen);
  });

  it("올해 안이면 올해 남은 달만 보인다(서버는 이번 달 앞의 달을 받지 않는다)", () => {
    const carry = firstChatCarryOver(answers("booked", "this-year", DEC_3), DEC_3);
    expect(carry).toMatchObject({ year: 2026, months: [12], askWhen: "올해 안이라고 하셨죠. 몇 월이 좋으세요?" });
  });

  it("아직 모른다고 했으면 다시 언제냐고 묻지 않고, 마음에 둔 달을 고르게 한다", () => {
    const carry = firstChatCarryOver(answers("start", "unknown", DEC_3), DEC_3);
    expect(carry).toMatchObject({ year: null, months: null, askWhen: FIRST_CHAT_CARRY_COPY.unknownWhen });
  });

  it("해가 바뀌면 말을 바꾼다: 고를 때의 내년 상반기는 새해에 올해 상반기다", () => {
    const chosen = Date.UTC(2026, 11, 20, 3);
    const read = Date.UTC(2027, 0, 5, 3);
    const carry = firstChatCarryOver(answers("start", "next-first-half", chosen), read);
    expect(carry).toMatchObject({ year: 2027, months: [3, 4, 5, 6], askWhen: "올해 상반기라고 하셨죠. 몇 월이 좋으세요?" });
  });

  it("지난 시기는 되읽지 않고 원래 물음으로 묻는다(단계는 그대로 이어 받는다)", () => {
    // 2026-12-20 에 "올해 안에"를 고르고 2027-01-02 에 가입했다.
    const stale = firstChatCarryOver(answers("researching", "this-year", Date.UTC(2026, 11, 20, 3)), Date.UTC(2027, 0, 2, 3));
    expect(stale).toEqual({
      stage: "researching",
      greeting: FIRST_CHAT_CARRY_COPY.greeting,
      askWhen: null,
      year: null,
      months: null,
    });
    // 상반기의 달이 다 지났다.
    const past = firstChatCarryOver(
      { stage: "start", timing: { kind: "first-half", year: 2027 }, savedAt: Date.UTC(2027, 6, 1) },
      Date.UTC(2027, 6, 1, 3),
    );
    expect(past.askWhen).toBeNull();
    expect(past.months).toBeNull();
  });

  it("어느 날 어느 칩을 골라도 보이는 달은 첫 대화 목록 안이고, 그 해의 지난 달이 없다", () => {
    for (let month = 0; month < 12; month += 1) {
      const at = Date.UTC(2026, month, 15, 3);
      for (const { id } of FIRST_MEETING_COPY.timings) {
        const carry = firstChatCarryOver(answers("start", id, at), at);
        if (carry.months === null) continue;
        expect(carry.months.length).toBeGreaterThan(0);
        for (const m of carry.months) {
          expect(FIRST_CHAT_COPY.months).toContain(m);
          if (carry.year === 2026) expect(m, `${month + 1}월에 고른 ${id}`).toBeGreaterThanOrEqual(month + 1);
        }
      }
    }
  });
});

describe("첫 만남의 문장", () => {
  const lines = [
    ...FIRST_MEETING_COPY.greeting,
    ...Object.values(FIRST_MEETING_COPY.stageReplies).flat(),
    ...FIRST_MEETING_COPY.timings.flatMap((option) => [option.label, option.answer]),
    FIRST_MEETING_COPY.closeKnown,
    FIRST_MEETING_COPY.closeUnknown,
    FIRST_MEETING_COPY.handoff,
    FIRST_MEETING_COPY.continue,
    FIRST_MEETING_COPY.region,
    FIRST_MEETING_COPY.stageGroup,
    FIRST_MEETING_COPY.timingGroup,
    FIRST_CHAT_CARRY_COPY.greeting,
    FIRST_CHAT_CARRY_COPY.unknownWhen,
    FIRST_CHAT_CARRY_COPY.askMonth("내년 상반기"),
  ];

  it("단계마다 대답이 있고, 대답의 끝 줄이 예식 시기를 묻는다", () => {
    for (const stage of PREPARATION_START_STAGES) {
      const reply = FIRST_MEETING_COPY.stageReplies[stage];
      expect(reply.length).toBeGreaterThanOrEqual(1);
      expect(reply[reply.length - 1]).toMatch(/^예식은 .*\?$/u);
    }
  });

  it("AI 말투와 금지 호칭을 쓰지 않는다(줄표, 플래너·파트너·베타)", () => {
    for (const line of lines) {
      expect(line, line).not.toMatch(/[—–]/u);
      expect(line, line).not.toMatch(/플래너|파트너|베타|비서님/u);
    }
  });

  it("가입 전에 오늘 되지 않는 것을 약속하지 않는다(대신 보내기·비교·예약·결제)", () => {
    for (const line of lines) {
      expect(line, line).not.toMatch(/대신|비교|예약해|결제|견적|문의/u);
    }
  });
});
