import { describe, expect, it } from "vitest";
import { amoraOrb } from "@hanbang/design-tokens";
import { ORB_BEATS_START, chatOrbBeat, chatOrbMood, type OrbBeats } from "@hanbang/shared/invitation";

/**
 * 대화 오브가 언제 무엇을 낼지(2026-12-03 구슬 시안 ②). 웹 대화(`LiveChatOrb`)와 앱 대화(`useChatOrbVoice`)가 같은 함수를
 * 쓴다(2026-12-04 파운더 "앱 시작"). 간격은 디자인 토큰 `amoraOrb.voice.chat` 값이다.
 */

const { chat } = amoraOrb.voice;
const OPTIONS = { reduceMotion: false, pulseGapMs: chat.pulseGapMs, sentenceGapMs: chat.sentenceGapMs };

describe("대화 오브의 움직임(chatOrbBeat)", () => {
  it("간격은 토큰 값이다(숨 0.24초, 문장 1초)", () => {
    expect(chat.pulseGapMs).toBe(240);
    expect(chat.sentenceGapMs).toBe(1000);
  });

  it("첫 문장은 바로 물결이고, 숨 시각도 그때로 맞춘다", () => {
    expect(chatOrbBeat("sentence", 0, ORB_BEATS_START, OPTIONS)).toEqual({ beat: "sentence", beats: { pulse: 0, sentence: 0 } });
  });

  it("문장 물결은 1초에 한 번까지이고, 그 안에 온 새 문장은 숨으로 낸다", () => {
    const first = chatOrbBeat("sentence", 0, ORB_BEATS_START, OPTIONS);
    const soon = chatOrbBeat("sentence", 500, first.beats, OPTIONS);
    expect(soon).toEqual({ beat: "pulse", beats: { pulse: 500, sentence: 0 } });
    expect(chatOrbBeat("sentence", 600, soon.beats, OPTIONS).beat).toBeNull();
    expect(chatOrbBeat("sentence", 999, soon.beats, OPTIONS)).toEqual({ beat: "pulse", beats: { pulse: 999, sentence: 0 } });
    expect(chatOrbBeat("sentence", 1000, soon.beats, OPTIONS)).toEqual({ beat: "sentence", beats: { pulse: 1000, sentence: 1000 } });
  });

  it("숨은 0.24초에 한 번까지이고, 그 사이에는 아무것도 하지 않으며 시각도 그대로 둔다", () => {
    const first = chatOrbBeat("pulse", 0, ORB_BEATS_START, OPTIONS);
    expect(first).toEqual({ beat: "pulse", beats: { pulse: 0, sentence: Number.NEGATIVE_INFINITY } });
    const quiet = chatOrbBeat("pulse", 239, first.beats, OPTIONS);
    expect(quiet.beat).toBeNull();
    expect(quiet.beats).toBe(first.beats);
    expect(chatOrbBeat("pulse", 240, first.beats, OPTIONS).beat).toBe("pulse");
  });

  it("움직임 줄이기면 글자마다 숨 쉬지 않지만 문장 신호는 낸다(화면은 빛만 바꾼다)", () => {
    const reduce = { ...OPTIONS, reduceMotion: true };
    expect(chatOrbBeat("pulse", 5000, ORB_BEATS_START, reduce).beat).toBeNull();
    const sentence = chatOrbBeat("sentence", 5000, ORB_BEATS_START, reduce);
    expect(sentence.beat).toBe("sentence");
    expect(chatOrbBeat("sentence", 5100, sentence.beats, reduce).beat).toBeNull();
  });

  it("받은 시각 묶음을 바꾸지 않는다", () => {
    const beats: OrbBeats = Object.freeze({ pulse: 0, sentence: 0 });
    expect(() => chatOrbBeat("sentence", 2000, beats, OPTIONS)).not.toThrow();
    expect(() => chatOrbBeat("pulse", 2000, beats, OPTIONS)).not.toThrow();
    expect(beats).toEqual({ pulse: 0, sentence: 0 });
  });
});

describe("대화 오브의 기분(chatOrbMood)", () => {
  it("답을 받는 중이 아니면 조용하다", () => {
    expect(chatOrbMood(null, null)).toBe("calm");
    expect(chatOrbMood(null, "안녕하세요")).toBe("calm");
  });

  it("답을 받는데 보이는 글이 없으면 생각하느라 빨리 돈다", () => {
    expect(chatOrbMood("", null)).toBe("working");
    expect(chatOrbMood("  \n", null)).toBe("working");
  });

  it("글자가 오는 동안은 말하고, 멎은 글이 지금 글과 같으면 다 말한 것으로 보고 조용하다", () => {
    expect(chatOrbMood("안녕하세요", null)).toBe("speaking");
    expect(chatOrbMood("안녕하세요", "안녕")).toBe("speaking");
    expect(chatOrbMood("안녕하세요", "안녕하세요")).toBe("calm");
  });
});
