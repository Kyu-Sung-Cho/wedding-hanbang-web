import { act, type AnchorHTMLAttributes, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { START_COPY } from "@hanbang/shared/invitation";
import { START_HERE_DATE_HANDOFF_KEY } from "@/lib/marketing/startHereDateHandoff";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean })
  .IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({
  captureEvent: vi.fn(),
  linkProps: [] as Array<{ href: string; prefetch?: boolean }>,
}));

vi.mock("@/lib/analytics", () => ({ captureEvent: mocks.captureEvent }));
// `next/link` 에 실제로 무엇이 넘어가는지 본다(공유 Button 의 타입에는 prefetch 가 없다).
vi.mock("next/link", () => ({
  default: ({ children, href, prefetch, onClick, ...props }:
    AnchorHTMLAttributes<HTMLAnchorElement> & { href: string; prefetch?: boolean; children: ReactNode }) => {
    mocks.linkProps.push({ href, prefetch });
    return <a href={href} {...props} onClick={(event) => {
      event.preventDefault();
      onClick?.(event);
    }}>{children}</a>;
  },
}));
// 세션 확인 전·후 라벨 변화는 LandingSession.test.tsx 가 본다. 여기서는 확인된 비로그인의 계측을 본다.
vi.mock("./LandingSession", () => ({
  default: ({ children }: { children: ReactNode }) => children,
  useLandingSession: () => "signed_out",
}));

import TrackedLandingLink from "./TrackedLandingLink";
import ClosingSection from "./ClosingSection";
import LandingHeader from "./LandingHeader";

describe("TrackedLandingLink", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.linkProps.length = 0;
    window.sessionStorage.clear();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
  });

  async function click(link: Element | null | undefined) {
    expect(link, "누를 링크가 없다").toBeTruthy();
    await act(async () => {
      link?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    });
  }

  it("drops a stale landing date before entry and records only the slot name", async () => {
    window.sessionStorage.setItem(START_HERE_DATE_HANDOFF_KEY, "2027-05-01");
    await act(async () => {
      root.render(
        <TrackedLandingLink href="/wedding/chat" source="landing_hero_primary" variant="ink" size="pill-56">
          시작하기
        </TrackedLandingLink>,
      );
    });
    await click(container.querySelector("a"));
    expect(window.sessionStorage.getItem(START_HERE_DATE_HANDOFF_KEY)).toBeNull();
    expect(mocks.captureEvent.mock.calls).toEqual([["landing_cta_click", { source: "landing_hero_primary" }]]);
  });

  // 첫 화면의 두 행동(2026-12-03 부터 첫 만남 대화 끝의 "이어서 시작하기"·"예시 커플로 둘러보기")은 대화를 끝까지
  // 눌러야 나온다. 공유 알약 모양·미리 받기·자리 이름은 `FirstMeeting.test.tsx` 가 그 흐름 안에서 잰다.

  it("counts the closing section's two actions under their own slot names", async () => {
    // 2026-11-18 파운더 요청("랜딩도 만들어야지 비슷하게")으로 생긴 마무리. 첫 화면과 같은 목적지·글자,
    // 다른 자리 이름이다. 2026-12-03 파운더 승인(원문 "권함대로")으로 시작하기는 첫 만남의 "이어서 시작하기"와
    // 같은 첫 대화로 간다. 로그인이 필요한 보호 경로라 첫 화면처럼 미리 받지 않는다.
    await act(async () => root.render(<ClosingSection />));
    const start = [...container.querySelectorAll("a")].find((a) => a.textContent === START_COPY.start);
    const example = [...container.querySelectorAll("a")].find((a) => a.textContent === START_COPY.example);
    expect(start?.getAttribute("href"), "마무리 시작하기가 첫 대화로 가지 않는다").toBe("/wedding/lounge?conditions=1");
    expect(example?.getAttribute("href")).toBe("/example");
    for (const token of ["h-14", "rounded-[28px]", "bg-inv-ink", "text-inv-white", "font-bold"]) {
      expect(start?.classList.contains(token), `마무리 시작하기에 ${token} 이 없다`).toBe(true);
    }
    expect(mocks.linkProps.find((props) => props.href === "/wedding/lounge?conditions=1")?.prefetch).toBe(false);
    await click(start);
    await click(example);
    expect(mocks.captureEvent.mock.calls).toEqual([
      ["landing_cta_click", { source: "landing_closing_primary" }],
      ["landing_cta_click", { source: "landing_closing_secondary" }],
    ]);
  });

  it("counts the login pill under the header slot", async () => {
    await act(async () => root.render(<LandingHeader />));
    const login = container.querySelector('header a[href="/login?redirect=%2Fwedding%2Fchat"]');
    expect(login?.textContent).toBe("로그인");
    await click(login);
    expect(mocks.captureEvent.mock.calls).toEqual([["landing_cta_click", { source: "landing_header" }]]);
  });
});
