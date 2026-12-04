// @vitest-environment node
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FIRST_MEETING_TTL_MS, firstMeetingTiming, serializeFirstMeetingAnswers } from "@hanbang/shared/invitation";

import PrivacyPage from "../page";

/**
 * 랜딩 첫 대화(2026-12-03 구슬 시안 ①)의 브라우저 보관을 처리방침 제8조가 코드와 같게 말한다.
 * 문장은 2026-12-03 파운더 승인(D-25, 원문 "권함대로")으로 PR #543 표의 것을 넣었다. 말끝 둘은 같은 목록의
 * 합니다체로 고쳤고(써요 → 씁니다, 지워요 → 지웁니다) 그 고침은 2026-12-04 파운더 승인(D-25, 원문 '승인하고 병합')이다.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const code = (path: string) =>
  readFileSync(resolve(process.cwd(), path), "utf8").replace(/\/\*[\s\S]*?\*\//gu, "").replace(/^\s*\/\/.*$/gmu, "");

function notice(): string {
  const markup = renderToStaticMarkup(<PrivacyPage />);
  const item = markup.match(/<li>랜딩 첫 대화[\s\S]*?<\/li>/u)?.[0];
  expect(item, "랜딩 첫 대화의 브라우저 보관이 처리방침에 표시돼야 한다").toBeDefined();
  return (item ?? "").replace(/<[^>]+>/gu, " ").replace(/<!-- -->/gu, "").replace(/\s+/gu, " ");
}

describe("랜딩 첫 대화의 실제 개인정보 고지(제8조)", () => {
  it("담는 것과 두는 곳을 코드와 같게 말한다", () => {
    const text = notice();
    expect(text).toContain("랜딩 첫 대화(2026년 12월 추가 안내)");
    expect(text).toContain("준비 단계와 예식 시기, 고른 시각");
    expect(text).toContain("이 브라우저의 저장소(localStorage)");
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

  it("보관 기간을 코드의 기간에서 읽는다", () => {
    expect(FIRST_MEETING_TTL_MS % DAY_MS, "기간이 날 단위가 아니면 '…일 동안' 문장이 틀린다").toBe(0);
    expect(notice()).toContain(`${FIRST_MEETING_TTL_MS / DAY_MS}일 동안 보관하고`);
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
});
