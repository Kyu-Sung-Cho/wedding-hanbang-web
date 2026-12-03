import { describe, expect, it } from "vitest";
import { countSentenceStarts, orbSpeechCue } from "@hanbang/shared/invitation";

/**
 * 말하는 오브가 아모라의 글을 따라가는 규칙(2026-12-03 구슬 시안 ②). 대화 화면의 오브는 `liveChatOrb.test.tsx`,
 * 오브의 숨·물결은 `AmoraOrb.test.tsx` 가 본다.
 */

describe("문장이 시작되는 자리(countSentenceStarts)", () => {
  it("빈 글은 0이고, 글의 첫 글자에서 한 문장이 시작된다", () => {
    expect(countSentenceStarts("")).toBe(0);
    expect(countSentenceStarts("  \n ")).toBe(0);
    expect(countSentenceStarts("안")).toBe(1);
    expect(countSentenceStarts("  안녕")).toBe(1);
  });

  it("마침표·물음표·느낌표 뒤 빈칸 다음 글자와 줄을 바꾼 뒤 글자에서 새 문장이 시작된다", () => {
    expect(countSentenceStarts("안녕하세요. 반가워요")).toBe(2);
    expect(countSentenceStarts("정하셨어요? 네! 좋아요")).toBe(3);
    expect(countSentenceStarts("첫 줄\n둘째 줄")).toBe(2);
    expect(countSentenceStarts("첫 줄.\n\n둘째 줄")).toBe(2);
  });

  it("부호 뒤에 아직 글자가 오지 않았거나, 3.5처럼 부호에 글자가 붙으면 새 문장이 아니다", () => {
    expect(countSentenceStarts("안녕하세요.")).toBe(1);
    expect(countSentenceStarts("안녕하세요. ")).toBe(1);
    expect(countSentenceStarts("식대는 3.5만 원이에요")).toBe(1);
    expect(countSentenceStarts("www.example.com 을 보세요")).toBe(1);
  });
});

describe("글이 바뀔 때 오브가 할 일(orbSpeechCue)", () => {
  it("첫 글자는 새 문장이다(물결)", () => {
    expect(orbSpeechCue("", "안")).toBe("sentence");
  });

  it("같은 문장에 글자만 늘면 숨이다", () => {
    expect(orbSpeechCue("안", "안녕하")).toBe("pulse");
    expect(orbSpeechCue("안녕하세요", "안녕하세요.")).toBe("pulse");
    expect(orbSpeechCue("안녕하세요.", "안녕하세요. ")).toBe("pulse");
  });

  it("다음 문장의 첫 글자가 오면 새 문장이다", () => {
    expect(orbSpeechCue("안녕하세요.", "안녕하세요. 반")).toBe("sentence");
    expect(orbSpeechCue("안녕하세요. ", "안녕하세요. 반")).toBe("sentence");
    expect(orbSpeechCue("첫 줄", "첫 줄\n둘")).toBe("sentence");
  });

  it("조각 여럿이 한 번에 와서 문장이 둘 이상 시작돼도 한 번만 알린다", () => {
    expect(orbSpeechCue("", "안녕하세요. 반가워요. 시작해요")).toBe("sentence");
  });

  it("글이 늘지 않으면 할 일이 없다(그대로, 도구를 쓰느라 비움, 빈칸만)", () => {
    expect(orbSpeechCue("안녕", "안녕")).toBe("none");
    expect(orbSpeechCue("찾아볼게요.", "")).toBe("none");
    expect(orbSpeechCue("", "  ")).toBe("none");
  });

  it("화면이 내부 표시를 걷어 내며 끝을 다듬어 글이 줄면 다시 알리지 않는다", () => {
    // 줄어든 글을 처음부터 말하는 것으로 보면 이미 낸 물결과 진동을 또 낸다.
    expect(orbSpeechCue("안녕하세요.\n\n", "안녕하세요.")).toBe("none");
    expect(orbSpeechCue("안녕하세요. 반가", "안녕하세요.")).toBe("none");
  });

  it("비운 뒤 새 글이 한꺼번에 오면 처음부터 말하는 것으로 본다", () => {
    expect(orbSpeechCue("찾아볼게요.", "다시 정리해 볼게요")).toBe("sentence");
  });
});
