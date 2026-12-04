import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  hasSpokenToday,
  homeVoiceStorageKey,
  rememberSpokeToday,
  resetHomeVoiceMemoryForTest,
} from "../homeVoiceMemory";

/**
 * 홈 구슬이 하루에 한 번만 말하게 하는 기억(2026-12-03 구슬 시안 ③). 사람마다, 한국 날짜로 센다. 이 브라우저에 날짜 하나만
 * 적고 서버로 보내지 않는다. 라운지에 붙은 모습은 `liveLounge.test.tsx` 가 본다.
 */

beforeEach(() => {
  resetHomeVoiceMemoryForTest();
  window.localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("하루 한 번 기억", () => {
  it("같은 사람에게는 같은 날 한 번만 말하고, 다음 날이나 다른 사람에게는 다시 말한다", () => {
    expect(hasSpokenToday("user-1", "2026-12-04")).toBe(false);
    rememberSpokeToday("user-1", "2026-12-04");
    expect(hasSpokenToday("user-1", "2026-12-04")).toBe(true);
    expect(hasSpokenToday("user-1", "2026-12-05")).toBe(false);
    expect(hasSpokenToday("user-2", "2026-12-04")).toBe(false);
  });

  it("이 브라우저에는 그 사람의 열쇠에 날짜 하나만 적는다(말한 글이나 정할 것은 적지 않는다)", () => {
    rememberSpokeToday("user-1", "2026-12-04");
    expect(window.localStorage.length).toBe(1);
    expect(window.localStorage.getItem(homeVoiceStorageKey("user-1"))).toBe("2026-12-04");
    expect(homeVoiceStorageKey("user-1")).toBe("hanbang_invitation_home_voice:user-1");
  });

  it("다른 탭에서 오늘 말했으면(저장소에 오늘 날짜가 있으면) 이 탭에서도 말하지 않는다", () => {
    window.localStorage.setItem(homeVoiceStorageKey("user-1"), "2026-12-04");
    expect(hasSpokenToday("user-1", "2026-12-04")).toBe(true);
  });

  it("저장소를 읽지 못하면 이미 말한 것으로 본다(열 때마다 말하지 않게)", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(hasSpokenToday("user-1", "2026-12-04")).toBe(true);
  });

  it("저장소에 적지 못해도 이 탭에서는 기억한다", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    rememberSpokeToday("user-1", "2026-12-04");
    expect(hasSpokenToday("user-1", "2026-12-04")).toBe(true);
    expect(hasSpokenToday("user-1", "2026-12-05")).toBe(false);
  });

  it("날짜를 넘기지 않으면 한국 날짜로 센다", () => {
    vi.useFakeTimers();
    try {
      // 한국 시각 2026-12-05 08:30 = 세계 시각 12-04 23:30. 세계 날짜로 세면 어제가 된다.
      vi.setSystemTime(new Date("2026-12-04T23:30:00Z"));
      rememberSpokeToday("user-1");
      expect(window.localStorage.getItem(homeVoiceStorageKey("user-1"))).toBe("2026-12-05");
      expect(hasSpokenToday("user-1")).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
});
