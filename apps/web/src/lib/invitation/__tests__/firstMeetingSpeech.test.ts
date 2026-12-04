// @vitest-environment node
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  FIRST_CHAT_COPY,
  FIRST_MEETING_COPY,
  FIRST_MEETING_ENTRANCE,
  FIRST_MEETING_VOICE_TIMING,
  firstMeetingClosing,
  firstMeetingLineSteps,
  firstMeetingStageAnswer,
  firstMeetingTimingAnswer,
  type FirstMeetingSpeechStep,
} from "@hanbang/shared/invitation";

/**
 * 첫 만남에서 오브가 말하는 규칙(2026-12-03 웹 랜딩, 2026-12-04 파운더 "앱 시작"부터 앱 시작 화면도 같이 쓴다. 리드 원문: "웹과 앱이
 * 같은 규칙과 문장을 쓰는지 대조하는 시험을 넣어요"). 웹 화면의 흐름은 `FirstMeeting.test.tsx`, 앱은 앱 시험
 * (`firstMeetingConversation.test.mjs`, `firstMeetingParity.test.mjs`)이 본다. 여기서는 공유 규칙 자체와, 웹이 그 규칙을 따로 두지
 * 않는지, 웹 CSS 의 나타나는 움직임이 앱이 읽는 공유 값과 같은지를 본다.
 */

const T = FIRST_MEETING_VOICE_TIMING;
const char = (random: number) => T.charMinMs + random * T.charJitterMs;
const pulse = (random: number) => T.pulseMinStrength + random * T.pulseJitterStrength;
const code = (path: string) =>
  readFileSync(resolve(process.cwd(), path), "utf8").replace(/\/\*[\s\S]*?\*\//gu, "").replace(/^\s*\/\/.*$/gmu, "");

const ALL_LINES = [
  ...FIRST_MEETING_COPY.greeting,
  ...Object.values(FIRST_MEETING_COPY.stageReplies).flat(),
  FIRST_MEETING_COPY.closeKnown,
  FIRST_MEETING_COPY.closeUnknown,
  FIRST_MEETING_COPY.handoff,
];

describe("한 줄을 말하는 순서(공유 걸음)", () => {
  it("한 글자씩 나오고 두 번에 한 번 숨을 쉬며, 줄 안에서 문장이 끝나면 잠깐 쉬고 새 문장의 물결이 난다", () => {
    const expected: FirstMeetingSpeechStep[] = [
      { kind: "reveal", count: 1 },
      { kind: "wait", ms: char(0.5) },
      { kind: "reveal", count: 2 },
      { kind: "pulse", strength: pulse(0.5) },
      { kind: "wait", ms: char(0.5) },
      { kind: "reveal", count: 3 },
      { kind: "wait", ms: char(0.5) },
      { kind: "reveal", count: 4 },
      { kind: "wait", ms: T.sentencePauseMs },
      { kind: "sentence" },
      // 빈칸에서 시작하면 늘 두 글자다.
      { kind: "reveal", count: 6 },
      { kind: "wait", ms: char(0.5) },
      { kind: "reveal", count: 7 },
      { kind: "pulse", strength: pulse(0.5) },
      { kind: "wait", ms: char(0.5) },
      { kind: "reveal", count: 8 },
      { kind: "wait", ms: char(0.5) },
    ];
    expect(firstMeetingLineSteps("좋아요. 그래요", () => 0.5)).toEqual(expected);
  });

  it("흔들림이 작으면 두 글자씩 나오고, 쉼표 뒤에는 숨 대신 짧게 쉰다", () => {
    expect(firstMeetingLineSteps("좋아요. 그래요", () => 0.1)).toEqual([
      { kind: "reveal", count: 2 },
      { kind: "wait", ms: char(0.1) },
      { kind: "reveal", count: 4 },
      { kind: "wait", ms: T.sentencePauseMs },
      { kind: "sentence" },
      { kind: "reveal", count: 6 },
      { kind: "wait", ms: char(0.1) },
      { kind: "reveal", count: 8 },
      { kind: "pulse", strength: pulse(0.1) },
      { kind: "wait", ms: char(0.1) },
    ]);
    expect(firstMeetingLineSteps("네, 좋아요", () => 0.5)).toEqual([
      { kind: "reveal", count: 1 },
      { kind: "wait", ms: char(0.5) },
      { kind: "reveal", count: 2 },
      { kind: "wait", ms: T.commaPauseMs },
      { kind: "reveal", count: 4 },
      { kind: "wait", ms: char(0.5) },
      { kind: "reveal", count: 5 },
      { kind: "pulse", strength: pulse(0.5) },
      { kind: "wait", ms: char(0.5) },
      { kind: "reveal", count: 6 },
      { kind: "wait", ms: char(0.5) },
    ]);
  });

  it("첫 만남의 모든 줄: 보이는 글자는 늘기만 하다 줄 전체에서 끝나고, 줄 끝의 마침표는 새 문장이 아니다", () => {
    for (const line of ALL_LINES) {
      for (const random of [0, 0.34, 0.5, 0.99]) {
        const steps = firstMeetingLineSteps(line, () => random);
        const counts = steps.flatMap((step) => (step.kind === "reveal" ? [step.count] : []));
        expect(counts.every((count, index) => index === 0 || count > counts[index - 1]), line).toBe(true);
        expect(counts.at(-1), line).toBe(Array.from(line).length);
        expect(steps.at(-1)?.kind, line).toBe("wait");
        // 줄 안의 문장 경계 수만큼 물결(줄을 시작하는 물결은 화면이 낸다).
        const inner = (line.match(/[.?!](?=.)/gu) ?? []).length;
        expect(steps.filter((step) => step.kind === "sentence").length, line).toBe(inner);
        for (const step of steps) {
          if (step.kind === "pulse") {
            expect(step.strength).toBeGreaterThanOrEqual(T.pulseMinStrength);
            expect(step.strength).toBeLessThanOrEqual(T.pulseMinStrength + T.pulseJitterStrength);
          }
        }
      }
    }
  });
});

describe("대본(공유)", () => {
  it("내 답 말풍선은 첫 대화와 같은 정본 문장이고, 마무리는 시기를 모르면 날짜부터 같이 하자고 한다", () => {
    for (const stage of FIRST_CHAT_COPY.stages) expect(firstMeetingStageAnswer(stage.id)).toBe(stage.answer);
    for (const timing of FIRST_MEETING_COPY.timings) expect(firstMeetingTimingAnswer(timing.id)).toBe(timing.answer);
    expect(firstMeetingClosing("unknown")).toEqual([FIRST_MEETING_COPY.closeUnknown, FIRST_MEETING_COPY.handoff]);
    for (const timing of ["this-year", "next-first-half", "next-second-half"] as const) {
      expect(firstMeetingClosing(timing)).toEqual([FIRST_MEETING_COPY.closeKnown, FIRST_MEETING_COPY.handoff]);
    }
  });

  it("박자는 2026-12-03 웹 첫 만남의 값 그대로다", () => {
    expect(T).toEqual({
      startDelayMs: 1000,
      reducedStartDelayMs: 150,
      thinkMs: 700,
      reducedThinkMs: 200,
      reducedLineMs: 420,
      sentencePauseMs: 300,
      commaPauseMs: 150,
      charMinMs: 32,
      charJitterMs: 28,
      doubleCharChance: 0.35,
      pulseMinStrength: 0.7,
      pulseJitterStrength: 0.6,
    });
  });
});

describe("웹은 같은 값을 쓴다", () => {
  it("나타나는 움직임: globals.css 의 first-meeting-* 값이 앱이 읽는 공유 값과 같다", () => {
    const css = code("src/app/globals.css");
    const E = FIRST_MEETING_ENTRANCE;
    const bezier = (curve: readonly number[]) => `cubic-bezier(${curve.join(", ")})`;
    // 같은 이름이 움직임 줄이기 묶음에도 나온다. 그 이름만 단 규칙 몸통을 모두 모은다.
    const rule = (name: string) =>
      [...css.matchAll(new RegExp(`\\.${name}\\s*\\{([^}]*)\\}`, "gu"))].map((match) => match[1]).join("\n");
    expect(rule("first-meeting-rise")).toContain(`animation: first-meeting-rise ${E.riseMs}ms ${bezier(E.riseEase)} both;`);
    expect(rule("first-meeting-orb-in")).toContain(
      `animation: first-meeting-orb-in ${E.orbInMs}ms ${bezier(E.orbInEase)} ${E.orbInDelayMs}ms both;`,
    );
    expect(rule("first-meeting-pop")).toContain(`animation: first-meeting-rise ${E.popMs}ms ${bezier(E.riseEase)} both;`);
    const keyframes = (name: string) => css.match(new RegExp(`@keyframes ${name}\\s*\\{([\\s\\S]*?)\\n\\}`, "u"))?.[1] ?? "";
    expect(keyframes("first-meeting-rise")).toContain(`from { opacity: 0; transform: translateY(${E.riseOffset}px); }`);
    expect(keyframes("first-meeting-orb-in")).toContain(`from { opacity: 0; transform: scale(${E.orbInScale}); }`);
    // 움직임 줄이기 설정이면 셋 다 멈춘다(앱도 그 설정이면 처음부터 다 보인다).
    expect(css).toMatch(/\.first-meeting-rise,\s*\.first-meeting-orb-in,\s*\.first-meeting-pop\s*\{\s*animation: none;\s*\}/u);
  });

  it("웹 첫 만남 화면은 말하는 순서·박자·칩 간격·마무리를 공유 값에서 읽고 자기 숫자를 두지 않는다", () => {
    const meeting = code("src/components/landing/redesign/FirstMeeting.tsx");
    for (const used of [
      "firstMeetingLineSteps(text)",
      "VOICE.startDelayMs",
      "VOICE.reducedStartDelayMs",
      "VOICE.thinkMs",
      "VOICE.reducedThinkMs",
      "VOICE.reducedLineMs",
      "FIRST_MEETING_ENTRANCE.chipDelaysMs",
      "firstMeetingClosing(timing)",
      "firstMeetingStageAnswer(stage)",
      "firstMeetingTimingAnswer(timing)",
    ]) {
      expect(meeting, `웹 첫 만남이 ${used} 를 쓰지 않는다`).toContain(used);
    }
    expect(meeting).not.toContain("Math.random");
    expect(meeting).not.toMatch(/wait\(\s*\d/u);
  });
});
