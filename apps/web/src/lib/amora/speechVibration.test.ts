import { afterEach, describe, expect, it, vi } from "vitest";

import { buzzSpeech } from "./speechVibration";

/**
 * 말하는 오브의 웹 진동(2026-12-03 구슬 시안, 파운더 "권함대로"). 되는 기기에서만, 처음 누른 뒤부터, 아주 짧게 한 번.
 * 랜딩 첫 만남(`FirstMeeting.test.tsx`)과 아모라 대화(`liveChatOrb.test.tsx`)가 이것을 부른다.
 */

function stubDevice({ vibrate, active }: { vibrate?: (pattern: number) => boolean; active?: boolean }) {
  if (vibrate) Object.defineProperty(navigator, "vibrate", { configurable: true, value: vibrate });
  if (active !== undefined) {
    Object.defineProperty(navigator, "userActivation", { configurable: true, value: { hasBeenActive: active } });
  }
}

afterEach(() => {
  Reflect.deleteProperty(navigator, "vibrate");
  Reflect.deleteProperty(navigator, "userActivation");
});

describe("말할 때의 웹 진동(buzzSpeech)", () => {
  it("처음 누른 뒤에는 아주 짧게(10ms) 한 번 떤다", () => {
    const vibrate = vi.fn<(pattern: number) => boolean>(() => true);
    stubDevice({ vibrate, active: true });
    buzzSpeech();
    expect(vibrate).toHaveBeenCalledTimes(1);
    expect(vibrate).toHaveBeenCalledWith(10);
  });

  it("처음 누르기 전에는 부르지 않는다(브라우저가 막고 경고를 남긴다)", () => {
    const vibrate = vi.fn(() => true);
    stubDevice({ vibrate, active: false });
    buzzSpeech();
    expect(vibrate).not.toHaveBeenCalled();
  });

  it("누른 적이 있는지 알려 주지 않는 브라우저에서는 부르고 판단을 브라우저에 맡긴다", () => {
    const vibrate = vi.fn(() => true);
    stubDevice({ vibrate });
    buzzSpeech();
    expect(vibrate).toHaveBeenCalledTimes(1);
  });

  it("진동이 없는 기기(아이폰·데스크톱)와 진동을 막아 둔 브라우저에서도 말은 그대로 이어 간다", () => {
    stubDevice({ active: true });
    expect(() => buzzSpeech()).not.toThrow();
    stubDevice({
      vibrate: () => {
        throw new Error("blocked");
      },
      active: true,
    });
    expect(() => buzzSpeech()).not.toThrow();
  });
});
