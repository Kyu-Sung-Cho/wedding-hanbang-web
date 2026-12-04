// @vitest-environment node
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FIRST_MEETING_TTL_MS, firstMeetingTiming, serializeFirstMeetingAnswers } from "@hanbang/shared/invitation";

import PrivacyPage from "../page";

/**
 * 랜딩과 앱 시작 화면 첫 대화(2026-12-03 구슬 시안 ①)의 기기 보관을 처리방침 제8조가 코드와 같게 말한다.
 * 문장은 2026-12-03 파운더 승인(D-25, 원문 "권함대로")으로 PR #543 표의 것을 넣었다. 말끝 둘은 같은 목록의
 * 합니다체로 고쳤고(써요 → 씁니다, 지워요 → 지웁니다) 그 고침은 2026-12-04 파운더 승인(D-25, 원문 '승인하고 병합')이다.
 * 앱 시작 화면도 같은 답을 이 기기의 앱 저장소(AsyncStorage)에 남겨서, 줄 이름과 두는 곳을 PR #547 표의 '고친 안(웹·앱)'으로
 * 고쳤다(2026-12-04 16:42 파운더 승인, D-25, 원문 "고친 안 승인"). 그래서 앱 저장 모듈과 그것을 부르는 앱 화면도 여기서 대조한다.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const code = (path: string) =>
  readFileSync(resolve(process.cwd(), path), "utf8").replace(/\/\*[\s\S]*?\*\//gu, "").replace(/^\s*\/\/.*$/gmu, "");
/** 앱 파일. vitest 는 apps/web 에서 돌아서 앱은 한 칸 위다(앱 루트 판정 시험 mobileRootConsentLifecycle 과 같은 길). */
const app = (path: string) => code(`../mobile/${path}`);
const APP_STORAGE = "src/lib/firstMeetingAnswers.ts";

function notice(): string {
  const markup = renderToStaticMarkup(<PrivacyPage />);
  const item = markup.match(/<li>랜딩과 앱 시작 화면의 첫 대화[\s\S]*?<\/li>/u)?.[0];
  expect(item, "랜딩과 앱 시작 화면 첫 대화의 기기 보관이 처리방침에 표시돼야 한다").toBeDefined();
  return (item ?? "").replace(/<[^>]+>/gu, " ").replace(/<!-- -->/gu, "").replace(/\s+/gu, " ");
}

describe("랜딩과 앱 시작 화면 첫 대화의 실제 개인정보 고지(제8조)", () => {
  it("담는 것과 두는 곳을 코드와 같게 말한다", () => {
    const text = notice();
    expect(text).toContain("랜딩과 앱 시작 화면의 첫 대화(2026년 12월 추가 안내)");
    expect(text).toContain("준비 단계와 예식 시기, 고른 시각");
    expect(text).toContain("웹에서는 이 브라우저의 저장소(localStorage)에, 앱에서는 이 기기의 앱 저장소에");
    expect(text).toContain("같은 질문을 다시 하지 않는 데만 씁니다");
    // 코드가 실제로 담는 칸: 모양 판(v)·단계·시기·고른 시각. 고지에 없는 칸이 생기면 여기서 운다.
    const stored = JSON.parse(
      serializeFirstMeetingAnswers({ stage: "start", timing: firstMeetingTiming("unknown", 0), savedAt: 0 }),
    ) as Record<string, unknown>;
    expect(Object.keys(stored).sort()).toEqual(["savedAt", "stage", "timing", "v"]);
    const storage = code("src/lib/amora/firstMeetingAnswers.ts");
    expect(storage).toContain("window.localStorage");
    expect(storage).not.toContain("sessionStorage");
  });

  it("앱도 같은 칸을 이 기기의 앱 저장소에만 둔다", () => {
    // 앱 저장 모듈은 웹과 같은 공유 열쇠와 모양으로 적는다(위에서 센 네 칸 그대로).
    const storage = app(APP_STORAGE);
    expect(storage).toMatch(/storage\.setItem\(FIRST_MEETING_STORAGE_KEY, serializeFirstMeetingAnswers\(answers\)\);/u);
    expect([...storage.matchAll(/from "([^"]+)"/gu)].map((match) => match[1])).toEqual(["@hanbang/shared/invitation"]);
    for (const other of ["localStorage", "sessionStorage", "SecureStore", "FileSystem", "MMKV", "SQLite"]) {
      expect(storage, `앱 저장 모듈이 ${other} 를 쓴다`).not.toContain(other);
    }
    // 저장소는 부르는 앱 화면이 넘긴다. 넘기는 것은 이 기기의 앱 저장소(AsyncStorage) 하나뿐이다.
    const root = app("app/index.tsx");
    const lounge = app("app/(tabs)/lounge.tsx");
    expect(root).toMatch(/rememberFirstMeetingAnswers\(AsyncStorage, stage, timing\)/u);
    expect(root).toMatch(/clearFirstMeetingAnswers\(AsyncStorage\)/u);
    expect(lounge).toMatch(/readFirstMeetingAnswers\(AsyncStorage\)/u);
    for (const screen of [root, lounge]) {
      expect(screen).toMatch(/^import AsyncStorage from "@react-native-async-storage\/async-storage";/mu);
      const calls = screen.match(/(?:remember|read|clear)FirstMeetingAnswers\(\w*/gu) ?? [];
      expect(calls.length).toBeGreaterThan(0);
      expect(calls.filter((call) => !call.endsWith("(AsyncStorage")), "다른 저장소를 넘기는 자리").toEqual([]);
    }
  });

  it("보관 기간을 코드의 기간에서 읽는다", () => {
    expect(FIRST_MEETING_TTL_MS % DAY_MS, "기간이 날 단위가 아니면 '…일 동안' 문장이 틀린다").toBe(0);
    expect(notice()).toContain(`${FIRST_MEETING_TTL_MS / DAY_MS}일 동안 보관하고`);
    // 앱도 같은 공유 해석기로 읽어 기간이 지난 답은 버리고 그 자리에서 지운다(앱만의 기간을 두지 않는다).
    const storage = app(APP_STORAGE);
    expect(storage).toMatch(
      /const answers = parseFirstMeetingAnswers\(raw, now\);\s*if \(!answers\) await storage\.removeItem\(FIRST_MEETING_STORAGE_KEY\);/u,
    );
    expect(storage).not.toMatch(/TTL|86_?400_?000/u);
  });

  it("보내지 않는다는 말과 지우는 때가 코드에 있다", () => {
    const text = notice();
    expect(text).toContain("서버나 이용 통계로 보내지 않으며");
    expect(text).toContain("첫 대화에서 조건을 저장하거나 건너뛰면 지웁니다");
    const storage = code("src/lib/amora/firstMeetingAnswers.ts");
    for (const sender of ["fetch(", "sendBeacon", "captureEvent", "@/lib/analytics"]) expect(storage).not.toContain(sender);
    // 첫 대화: 저장에 성공했을 때와 건너뛸 때(나중에 할게요·뒤로) 지운다.
    const lounge = code("src/components/invitation/live/LiveLounge.tsx");
    expect(lounge).toMatch(/if \(result\.ok\) \{\s*clearFirstMeetingAnswers\(\);/u);
    expect(lounge).toMatch(/function leaveWithout\(next: \(\) => void\) \{\s*clearFirstMeetingAnswers\(\);/u);
  });

  it("앱도 보내지 않고, 첫 대화에서 저장하거나 건너뛰면 지운다", () => {
    const storage = app(APP_STORAGE);
    for (const sender of ["fetch(", "XMLHttpRequest", "sendBeacon", "supabase", "@/lib/api", "analytics", "posthog", "Sentry", "console."]) {
      expect(storage, `앱 저장 모듈이 ${sender} 를 쓴다`).not.toContain(sender);
    }
    const lounge = app("app/(tabs)/lounge.tsx");
    // 지우는 곳은 하나다: 이 기기의 앱 저장소에서 지운다.
    expect(lounge).toMatch(/const forgetFirstMeeting = useCallback\(\(\) => \{\s*void clearFirstMeetingAnswers\(AsyncStorage\);/u);
    // 조건을 저장했을 때.
    expect(lounge).toMatch(/if \(!result\.ok\) \{\s*setFirstChatFailed\(true\);\s*return;\s*\}\s*forgetFirstMeeting\(\);/u);
    // 건너뛸 때: "나중에 할게요"와 첫 대화의 뒤로가 같은 함수를 부른다.
    expect(lounge).toMatch(/const skipFirstChat = useCallback\(\(\) => \{(?:(?!useCallback\()[\s\S])*?forgetFirstMeeting\(\);\s*\}, \[/u);
    expect(lounge).toContain("onBack={skipFirstChat}");
    expect(lounge).toContain("onLater: skipFirstChat,");
  });
});
