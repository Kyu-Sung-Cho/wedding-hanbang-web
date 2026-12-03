import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { FIRST_MEETING_STORAGE_KEY, FIRST_MEETING_TTL_MS } from "@hanbang/shared/invitation";

import {
  clearFirstMeetingAnswers,
  readFirstMeetingAnswers,
  rememberFirstMeetingAnswers,
  type FirstMeetingStorage,
} from "./firstMeetingAnswers";

/**
 * 랜딩 첫 만남의 답은 이 브라우저에만 둔다(2026-12-03 지시: 가입 전 답은 그 브라우저 안에만 두고 서버나 분석 도구로
 * 보내지 않는다). 규칙 자체(모양·기간·시기)는 `lib/invitation/__tests__/firstMeeting.test.ts` 가 본다.
 */

const NOW = Date.UTC(2026, 11, 3, 3, 0);

function memoryStorage(): FirstMeetingStorage & { entries: Map<string, string> } {
  const entries = new Map<string, string>();
  return {
    entries,
    getItem: (key) => entries.get(key) ?? null,
    setItem: (key, value) => void entries.set(key, value),
    removeItem: (key) => void entries.delete(key),
  };
}

afterEach(() => {
  window.localStorage.clear();
});

describe("첫 만남의 답을 이 브라우저에 두기", () => {
  it("한 열쇠에 단계·시기·고른 시각만 적고, 같은 브라우저에서 되읽는다", () => {
    const storage = memoryStorage();
    const saved = rememberFirstMeetingAnswers("researching", "next-second-half", { storage, now: NOW });
    expect([...storage.entries.keys()]).toEqual([FIRST_MEETING_STORAGE_KEY]);
    expect(JSON.parse(storage.entries.get(FIRST_MEETING_STORAGE_KEY) ?? "{}")).toEqual({
      v: 1,
      stage: "researching",
      timing: { kind: "second-half", year: 2027 },
      savedAt: NOW,
    });
    expect(readFirstMeetingAnswers({ storage, now: NOW + 60_000 })).toEqual(saved);
  });

  it("기본 저장소는 localStorage 다(가입 메일 링크가 새 탭에서 열려도 이어진다)", () => {
    rememberFirstMeetingAnswers("start", "unknown", { now: NOW });
    expect(window.localStorage.getItem(FIRST_MEETING_STORAGE_KEY)).not.toBeNull();
    expect(window.sessionStorage.getItem(FIRST_MEETING_STORAGE_KEY)).toBeNull();
    expect(readFirstMeetingAnswers({ now: NOW })?.timing).toEqual({ kind: "unknown" });
    clearFirstMeetingAnswers();
    expect(window.localStorage.getItem(FIRST_MEETING_STORAGE_KEY)).toBeNull();
  });

  it("기간이 지났거나 깨진 값은 읽을 때 지운다", () => {
    const storage = memoryStorage();
    rememberFirstMeetingAnswers("start", "this-year", { storage, now: NOW });
    expect(readFirstMeetingAnswers({ storage, now: NOW + FIRST_MEETING_TTL_MS + 1 })).toBeNull();
    expect(storage.entries.size).toBe(0);

    storage.setItem(FIRST_MEETING_STORAGE_KEY, "{broken");
    expect(readFirstMeetingAnswers({ storage, now: NOW })).toBeNull();
    expect(storage.entries.size).toBe(0);
  });

  it("저장소가 막힌 브라우저에서도 던지지 않는다(가입 뒤 첫 대화가 처음부터 묻는다)", () => {
    const blocked: FirstMeetingStorage = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("quota");
      },
      removeItem: () => {
        throw new Error("blocked");
      },
    };
    expect(() => rememberFirstMeetingAnswers("booked", "this-year", { storage: blocked, now: NOW })).not.toThrow();
    expect(readFirstMeetingAnswers({ storage: blocked, now: NOW })).toBeNull();
    expect(() => clearFirstMeetingAnswers({ storage: blocked })).not.toThrow();
    expect(readFirstMeetingAnswers({ storage: null, now: NOW })).toBeNull();
  });

  it("이 파일은 네트워크·이용 통계·다른 저장소를 부르지 않는다", () => {
    const source = readFileSync(resolve(process.cwd(), "src/lib/amora/firstMeetingAnswers.ts"), "utf8")
      .replace(/\/\*[\s\S]*?\*\//gu, "")
      .replace(/^\s*\/\/.*$/gmu, "");
    for (const forbidden of [
      "fetch(", "sendBeacon", "XMLHttpRequest", "captureEvent", "posthog", "Sentry", "sessionStorage",
      "document.cookie", "indexedDB", "@/lib/analytics",
    ]) {
      expect(source, `${forbidden} 를 부른다`).not.toContain(forbidden);
    }
    // 적는 곳은 정해 둔 열쇠 하나뿐이다.
    const writes = [...source.matchAll(/\.setItem\(([^,]+),/gu)].map((m) => m[1].trim());
    expect(writes).toEqual(["FIRST_MEETING_STORAGE_KEY"]);
  });
});
