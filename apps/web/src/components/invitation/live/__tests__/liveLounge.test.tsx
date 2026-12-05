import { act, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ASK_CONDITIONS_COPY,
  FIRST_CHAT_COPY,
  FIRST_CHAT_INPUT_COPY,
  HOME_COPY,
  HOME_STATE_COPY,
  HOME_TODAY_COPY,
  WEB_COPY,
} from "@hanbang/shared/invitation";

import type { ComputedNotification } from "@/hooks/useNotifications";

import {
  FIRST_CHAT_CARRY_COPY,
  FIRST_MEETING_STORAGE_KEY,
  firstMeetingTiming,
  serializeFirstMeetingAnswers,
  type FirstMeetingTimingChoice,
  type PreparationStartStage,
} from "@hanbang/shared/invitation";

import { ymdInKst } from "@/lib/utils/kstDate";

import { readFirstChatLater, resetFirstChatLaterForTest } from "../firstChatLater";
import { homeVoiceStorageKey, resetHomeVoiceMemoryForTest } from "../homeVoiceMemory";
import LiveHomeToday from "../LiveHomeToday";
import LiveLounge from "../LiveLounge";
import { ACTIVITY, MISSING_CONDITIONS, conditionsResponse, hallsResponse, homeResponse, journeyResponse } from "./liveFixtures";
import { apiError, buttonNamed, cleanup, clearWide, click, flush, json, linkTo, mockApi, mockWide, render, text } from "./liveTestKit";

/**
 * 웨딩 라운지의 첫 대화에서 나가는 길과 사진 머리 아래 알림 자리(2026-11-17 파운더 디자인 아티팩트, 원문 "이 디자인
 * 완전 같아야해", 같은 날 리드 지시). 지운 옛 라운지 시험 넷(`page.first-arrival`·`page.solo-couple-handoff` 등)에서
 * 새 화면에도 맞는 약속을 여기로 옮겼다.
 */

const COUPLE = "20000000-0000-4000-8000-000000000001";

type AuthState = {
  isDemo: boolean;
  user: { id: string; email: string } | null;
  profile: Record<string, unknown> | null;
  partner: Record<string, unknown> | null;
  journey: Record<string, unknown> | null;
};

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  params: new URLSearchParams(),
  auth: {} as AuthState,
  notifications: {
    notifications: [] as ComputedNotification[],
    newCount: 0,
    dismiss: vi.fn(),
    dismissAll: vi.fn(),
  },
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mocks.push, replace: mocks.replace }),
  useSearchParams: () => mocks.params,
  usePathname: () => "/wedding/lounge",
}));

// 실제 링크처럼 `as`(보이는 주소)가 있으면 그것을 주소로 그린다(`weddingLinkProps`).
vi.mock("next/link", () => ({
  default: ({ href, as, children, ...rest }: { href: string; as?: string; children?: ReactNode }) => {
    const attributes: Record<string, unknown> = { ...rest };
    delete attributes.prefetch;
    return (
      <a href={as ?? href} {...attributes}>
        {children}
      </a>
    );
  },
}));

vi.mock("@/stores/authStore", () => ({
  useAuthStore: (selector?: (state: AuthState) => unknown) => (selector ? selector(mocks.auth) : mocks.auth),
}));

vi.mock("@/stores/chatStore", () => ({
  useChatStore: (selector: (state: { isStreaming: boolean }) => unknown) => selector({ isStreaming: false }),
}));

vi.mock("@/components/app/chat/ChatSidePanel", () => ({
  default: ({ presentation }: { presentation?: string }) => <div data-chat-panel={presentation ?? "overlay"} />,
}));

vi.mock("@/components/app/chat/ChatContent", () => ({ default: () => <div data-full-chat /> }));
vi.mock("@/lib/care/requestProactiveCare", () => ({ requestProactiveCare: vi.fn() }));
vi.mock("@/lib/analytics", () => ({ captureEvent: vi.fn() }));

// 안내 엔진 자체는 `FirstRunLoungeTutorial.test.tsx` 가 잰다. 여기서는 홈이 어떤 단계로 다는지만 본다.
vi.mock("@/components/app/FirstRunLoungeTutorial", () => ({
  default: ({ stepIds }: { stepIds?: readonly string[] }) => <div data-first-run-tutorial={(stepIds ?? []).join(",")} />,
}));

vi.mock("@/hooks/useNotifications", () => ({
  useNotificationPrefs: () => ({ prefs: { schedule: true, budget: true }, togglePref: vi.fn() }),
  useNotifications: () => mocks.notifications,
}));

// 알림창 자체(확인·거절 경로)는 `NotificationPanel.test.tsx` 가 잰다. 여기서는 알림 자리가 그 창을 어떻게 여닫는지 본다.
vi.mock("@/components/app/NotificationPanel", () => ({
  default: ({
    notifications,
    onOpen,
    onClose,
  }: {
    notifications: ComputedNotification[];
    onOpen?: (notification: ComputedNotification) => void;
    onClose: () => void;
  }) => (
    <div data-notification-panel>
      {notifications.map((notification) => (
        <button key={notification.id} type="button" onClick={() => onOpen?.(notification)}>
          {notification.title}
        </button>
      ))}
      <button type="button" onClick={onClose}>
        알림 닫기
      </button>
    </div>
  ),
}));

const PROFILE = { id: "user-1", name: "민지", onboarding_completed: true, couple_id: COUPLE };
const PARTNER = { id: "user-2", name: "준호", couple_id: COUPLE };
const JOURNEY = {
  id: "journey-1",
  couple_id: COUPLE,
  wedding_date: "2026-12-20",
  venue: "라온제나 강남",
  total_budget: 30_000_000,
  progress: { venue: { category: "venue", status: "completed", spent: 10_000_000 } },
  state_revision: 3,
  updated_at: "2026-11-17T00:00:00Z",
};
/** 온보딩만 끝낸 상태 — 단계와 분위기만 있고 커플이 만든 자료는 아직 없다(옛 첫 도착 시험과 같은 값). */
const EMPTY_JOURNEY = {
  ...JOURNEY,
  venue: null,
  total_budget: 0,
  progress: { __stage: "venue_booked", __preferences: { weddingStyle: "natural" } },
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.restoreAllMocks();
  resetFirstChatLaterForTest();
  resetHomeVoiceMemoryForTest();
  window.localStorage.clear();
  window.sessionStorage.clear();
  window.history.replaceState(null, "", "/wedding/lounge");
  mocks.params = new URLSearchParams();
  mocks.auth = {
    isDemo: false,
    user: { id: "user-1", email: "user@example.test" },
    profile: { ...PROFILE },
    partner: { ...PARTNER },
    journey: { ...JOURNEY },
  };
  mocks.notifications.notifications = [];
  mocks.notifications.newCount = 0;
  clearWide();
});

afterEach(async () => {
  await cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  clearWide();
});

function routes(overrides: Parameters<typeof mockApi>[0] = {}) {
  return mockApi({
    "GET /api/invitation/conditions": json(conditionsResponse()),
    "GET /api/invitation/home": json(homeResponse()),
    // 홈의 오늘의 준비 순서 줄과 다음 안내(조건을 다 알려 주고 상대가 합류한 커플: 지금은 웨딩홀 단계).
    "GET /api/invitation/journey": json(journeyResponse()),
    // 홈 알림 자리의 오늘의 한 가지. 운영의 지금 상태(서버 스위치 꺼짐)다.
    "GET /api/amora/today-one": json({ available: false }),
    ...overrides,
  });
}

function decisionIds(scope: ParentNode): string[] {
  return Array.from(scope.querySelectorAll("[data-decision]")).map((row) => row.getAttribute("data-decision") ?? "");
}

describe("첫 대화에서 나가는 길(이미 쓰던 커플이 갇히지 않게)", () => {
  it("나중에 할게요는 이 사람만 이 브라우저에 기억하고 홈을 연다. 홈의 정할 것 맨 앞에 조건 묻기 줄(함께)이 온다", async () => {
    routes({ "GET /api/invitation/conditions": json(MISSING_CONDITIONS) });
    const { container } = await render(<LiveLounge />);
    const chat = container.querySelector('[data-invitation-screen="chat"]');
    expect(chat).not.toBeNull();
    // 갇혀 있는 동안에도 다른 화면·설정으로 가는 링크와 AI 서비스 고지가 있다.
    expect(chat?.querySelector("[data-live-footer]")).not.toBeNull();
    expect(linkTo(chat as Element, "/wedding/settings")).not.toBeNull();

    await click(buttonNamed(container, FIRST_CHAT_INPUT_COPY.later));
    expect(container.querySelector('[data-invitation-screen="chat"]')).toBeNull();
    expect(container.querySelector('[data-invitation-screen="home"]')).not.toBeNull();
    expect(window.localStorage.getItem("hanbang_invitation_first_chat_later:user-1")).toBe("1");
    // 사람마다 기억한다. 같은 브라우저의 다른 사람에게는 첫 대화가 그대로 열린다.
    expect(readFirstChatLater("user-9")).toBe(false);

    const rows = decisionIds(container);
    expect(rows[0]).toBe("ask-conditions");
    expect(rows.length).toBeGreaterThan(1);
    const ask = container.querySelector('[data-decision="ask-conditions"]');
    expect(ask?.getAttribute("href")).toBe("/wedding/lounge?conditions=1");
    expect(text(ask)).toContain(ASK_CONDITIONS_COPY.title);
    expect(text(ask)).toContain(ASK_CONDITIONS_COPY.sub);
    expect(text(ask)).toContain(HOME_COPY.together);
    expect(mocks.replace).not.toHaveBeenCalled();
  });

  it("뒤로는 로그아웃 화면(랜딩)이 아니라 홈으로 가고, 건너뛴 것을 기억해 홈이 다시 첫 대화를 열지 않는다", async () => {
    routes({ "GET /api/invitation/conditions": json(MISSING_CONDITIONS) });
    const { container } = await render(<LiveLounge />);
    const back = container.querySelector<HTMLAnchorElement>(`a[aria-label="${FIRST_CHAT_COPY.back}"]`);
    expect(back?.getAttribute("href")).toBe("/wedding/lounge");
    expect(container.querySelector('a[href="/landing"]')).toBeNull();

    back?.addEventListener("click", (event) => event.preventDefault());
    await click(back);
    expect(readFirstChatLater("user-1")).toBe(true);
    expect(container.querySelector('[data-invitation-screen="home"]')).not.toBeNull();
  });

  it("건너뛴 기록을 읽지 못하는 브라우저는 첫 대화에 가두지 않고 홈을 연다(조건 묻기 줄로 다시 열 수 있다)", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    routes({ "GET /api/invitation/conditions": json(MISSING_CONDITIONS) });
    const { container } = await render(<LiveLounge />);
    expect(container.querySelector('[data-invitation-screen="chat"]')).toBeNull();
    expect(decisionIds(container)[0]).toBe("ask-conditions");
  });

  it("건너뛴 것을 적지 못하는 브라우저도 이 탭에서는 기억하고 홈을 연다", async () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    routes({ "GET /api/invitation/conditions": json(MISSING_CONDITIONS) });
    const { container } = await render(<LiveLounge />);
    await click(buttonNamed(container, FIRST_CHAT_INPUT_COPY.later));
    expect(container.querySelector('[data-invitation-screen="home"]')).not.toBeNull();
  });

  it("건너뛰었어도 ?conditions=1(조건 묻기 줄·조건 알려 주기)이면 첫 대화를 다시 열고, 나중에 할게요는 주소의 표시를 지운다", async () => {
    window.localStorage.setItem("hanbang_invitation_first_chat_later:user-1", "1");
    routes({ "GET /api/invitation/conditions": json(MISSING_CONDITIONS) });
    const plain = await render(<LiveLounge />);
    expect(plain.container.querySelector('[data-invitation-screen="home"]')).not.toBeNull();
    await cleanup();

    mocks.params = new URLSearchParams("conditions=1");
    const { container } = await render(<LiveLounge />);
    expect(container.querySelector('[data-invitation-screen="chat"]')).not.toBeNull();
    await click(buttonNamed(container, FIRST_CHAT_INPUT_COPY.later));
    expect(mocks.replace).toHaveBeenCalledWith("/wedding/lounge");
  });

  it("다시 연 첫 대화(?conditions=1)에서 좋아요를 누르면 저장하고 주소의 표시를 지워 홈을 연다(웨딩홀 비교로 가지 않는다)", async () => {
    // 2026-12-05 파운더 결정(원문 "홈으로 바꿔 줘"): 저장 뒤 웨딩홀 비교 대신 홈이다. 앱 라운지도 저장 뒤 홈으로 간다.
    window.localStorage.setItem("hanbang_invitation_first_chat_later:user-1", "1");
    mocks.params = new URLSearchParams("conditions=1");
    routes({
      "GET /api/invitation/conditions": json(MISSING_CONDITIONS),
      "PATCH /api/invitation/conditions": json(conditionsResponse()),
    });
    const { container } = await render(<LiveLounge />);
    await click(buttonNamed(container, FIRST_CHAT_COPY.monthLabel(5)));
    await click(buttonNamed(container, "서울"));
    await click(buttonNamed(container, FIRST_CHAT_INPUT_COPY.guestChoiceLabel(200)));
    await click(buttonNamed(container, FIRST_CHAT_COPY.confirm));
    await flush();
    expect(mocks.replace).toHaveBeenCalledWith("/wedding/lounge");
    expect(mocks.push).not.toHaveBeenCalledWith("/wedding/halls");
    expect(container.querySelector('[data-invitation-screen="chat"]')).toBeNull();
    expect(container.querySelector('[data-invitation-screen="home"]')).not.toBeNull();
  });

  it("조건이 다 있으면 조건 묻기 줄이 없다", async () => {
    routes();
    const { container } = await render(<LiveLounge />);
    expect(decisionIds(container)).not.toContain("ask-conditions");
  });

  it("넓은 화면: 조건 묻기 줄이 두 분이 정할 것 맨 앞에 오고, 그 줄과 어긋나는 '정할 것이 없어요'는 빼 둔다", async () => {
    mockWide(true);
    window.localStorage.setItem("hanbang_invitation_first_chat_later:user-1", "1");
    routes({
      "GET /api/invitation/conditions": json(MISSING_CONDITIONS),
      "GET /api/invitation/home": json(homeResponse({ home: { ...homeResponse().home, decisions: [] } })),
      "GET /api/invitation/activity": json(ACTIVITY),
      "GET /api/invitation/halls": json(hallsResponse({ compare: null, missing: ["region"] })),
      "GET /api/invitation/journey": json(journeyResponse()),
    });
    const { container } = await render(<LiveLounge />);
    const today = container.querySelector('[data-panel="today"]');
    expect(decisionIds(today as Element)).toEqual(["ask-conditions"]);
    expect(today?.textContent).not.toContain(HOME_STATE_COPY.noDecisions);
    // 웨딩홀 후보 칸의 "조건 알려 주기"도 첫 대화를 다시 연다.
    expect(linkTo(container.querySelector('[data-panel="halls"]') as Element, "/wedding/lounge?conditions=1")).not.toBeNull();
  });
});

describe("홈의 오늘(구슬 시안 ③: 하루 한 번 말하는 구슬과 네 칸)", () => {
  const sectionKeys = (scope: ParentNode) =>
    Array.from(scope.querySelectorAll("[data-home-today-section]")).map((node) => node.getAttribute("data-home-today-section"));
  const spokenLines = (scope: ParentNode) =>
    Array.from(scope.querySelectorAll("[data-home-voice] .sr-only")).map((node) => node.textContent);

  it("좁은 화면: 알림 자리 아래에서 구슬이 오늘의 한 가지를 짚고, 그 아래를 칸으로 나눈다(빈 칸은 숨긴다)", async () => {
    routes();
    const { container } = await render(<LiveLounge />);
    const today = container.querySelector('[data-home-today="home"]') as Element;
    expect(today).not.toBeNull();
    const first = homeResponse().home.decisions[0];
    expect(spokenLines(today)).toEqual([HOME_TODAY_COPY.greeting("민지"), HOME_TODAY_COPY.focus(first.title)]);
    // 오늘 운영에는 답을 기다리는 문의가 없어 그 칸은 숨긴다.
    expect(sectionKeys(today)).toEqual(["decide", "prepared", "next"]);
    expect(today.querySelector("[data-today-one]")?.getAttribute("data-decision")).toBe(first.id);
    expect(text(today.querySelector('[data-home-today-item="journey"]'))).toContain("지금은 웨딩홀 상담과 계약 차례예요");
    expect(text(today.querySelector('[data-home-today-item="journey-families"]'))).toContain("첫인사와 상견례");
    expect(today.querySelector('[data-home-today-item="journey"]')?.getAttribute("href")).toBe("/wedding/journey");
    // 원래의 "두 분이 정할 것" 목록은 지금 정할 일 칸이 대신한다(같은 줄, 같은 꼬리표).
    expect(container.textContent).not.toContain(HOME_COPY.decisionsHeading);
    expect(decisionIds(today)).toEqual(homeResponse().home.decisions.map((decision) => decision.id));
    // 알림 자리(첫 실행 안내가 사는 곳)는 그대로 홈의 오늘 위에 있다.
    const notices = container.querySelector("[data-live-notices]") as Element;
    expect(notices.compareDocumentPosition(today) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(container.querySelector('[data-first-run-tutorial="lounge-invite,amora-fab"]')).not.toBeNull();
  });

  it("구슬은 사람마다 하루에 한 번(한국 날짜) 말하고, 같은 날 다시 열면 글만 보인다. 이 브라우저에는 날짜만 남는다", async () => {
    routes();
    const first = await render(<LiveLounge />);
    expect(first.container.querySelector("[data-home-voice]")?.getAttribute("data-home-voice")).toBe("speak");
    // 그날은 구슬이 정말 말을 시작할 때(들어오고 0.9초 뒤) 적는다.
    expect(window.localStorage.getItem(homeVoiceStorageKey("user-1"))).toBeNull();
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 1000));
    });
    expect(window.localStorage.getItem(homeVoiceStorageKey("user-1"))).toBe(ymdInKst());
    await cleanup();

    routes();
    const second = await render(<LiveLounge />);
    expect(second.container.querySelector("[data-home-voice]")?.getAttribute("data-home-voice")).toBe("still");
    expect(spokenLines(second.container)).toHaveLength(2);
  });

  it("말을 시작한 뒤 할 일을 다시 읽어 줄이 바뀌거나 처음 줄로 돌아와도 같은 날 다시 말하지 않는다", async () => {
    const voiceState = (scope: ParentNode) => scope.querySelector("[data-home-voice]")?.getAttribute("data-home-voice");
    const homeA = homeResponse();
    const homeB = homeResponse({ home: { ...homeA.home, decisions: homeA.home.decisions.slice(1) } });
    const view = await render(<LiveHomeToday variant="home" home={homeA} journeyRows={[]} onRetry={() => undefined} />);
    expect(voiceState(view.container)).toBe("speak");
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 1000));
    });
    await view.rerender(<LiveHomeToday variant="home" home={homeB} journeyRows={[]} onRetry={() => undefined} />);
    expect(spokenLines(view.container)[1]).toBe(HOME_TODAY_COPY.focus(homeB.home.decisions[0].title));
    expect(voiceState(view.container), "바뀐 줄을 또 말했다").toBe("still");
    await view.rerender(<LiveHomeToday variant="home" home={homeA} journeyRows={[]} onRetry={() => undefined} />);
    expect(voiceState(view.container), "처음 줄로 돌아오자 또 말했다").toBe("still");
  });

  it("말을 시작하기 전에(0.9초 안에) 떠나면 그날은 아직 말하지 않은 날로 남아 다음에 열 때 말한다", async () => {
    routes();
    await render(<LiveLounge />);
    await cleanup();
    expect(window.localStorage.getItem(homeVoiceStorageKey("user-1"))).toBeNull();

    routes();
    const again = await render(<LiveLounge />);
    expect(again.container.querySelector("[data-home-voice]")?.getAttribute("data-home-voice")).toBe("speak");
  });

  it("조건이 비어 있으면 조건 묻기 줄이 오늘의 한 가지가 되고, 준비 순서 줄은 두 분 것이 아니라 빠진다", async () => {
    window.localStorage.setItem("hanbang_invitation_first_chat_later:user-1", "1");
    routes({
      "GET /api/invitation/conditions": json(MISSING_CONDITIONS),
      "GET /api/invitation/journey": json({
        ...journeyResponse(),
        journey: {
          ...journeyResponse().journey,
          rows: journeyResponse().journey.rows.map((row, index) =>
            index === 0 ? { ...row, state: "now" as const } : { ...row, state: "next" as const },
          ),
        },
      }),
    });
    const { container } = await render(<LiveLounge />);
    const today = container.querySelector('[data-home-today="home"]') as Element;
    expect(today.querySelector("[data-today-one]")?.getAttribute("data-decision")).toBe("ask-conditions");
    expect(spokenLines(today)[1]).toBe(HOME_TODAY_COPY.focus(ASK_CONDITIONS_COPY.title));
    expect(sectionKeys(today)).toEqual(["decide", "next"]);
  });

  it("정할 것이 정말 없으면 구슬이 그렇다고 말하고, 지금 정할 일 칸은 빈 칸으로 그리지 않는다", async () => {
    routes({ "GET /api/invitation/home": json(homeResponse({ home: { ...homeResponse().home, decisions: [] } })) });
    const { container } = await render(<LiveLounge />);
    const today = container.querySelector('[data-home-today="home"]') as Element;
    expect(spokenLines(today)).toEqual([HOME_STATE_COPY.noDecisions]);
    expect(sectionKeys(today)).toEqual(["prepared", "next"]);
  });

  it("준비 순서를 읽지 못해도 홈은 그대로이고 그 두 줄만 빠진다", async () => {
    routes({ "GET /api/invitation/journey": apiError(503, "JOURNEY_UNAVAILABLE", "준비 순서를 불러오지 못했어요.") });
    const { container } = await render(<LiveLounge />);
    const today = container.querySelector('[data-home-today="home"]') as Element;
    expect(sectionKeys(today)).toEqual(["decide"]);
    expect(spokenLines(today)).toHaveLength(2);
  });

  it("넓은 화면: 오늘 칸의 정할 것 카드 자리에 같은 구슬(작은 크기)과 칸이 오고, 오늘 한 일 카드는 그대로다", async () => {
    mockWide(true);
    routes({
      "GET /api/invitation/activity": json(ACTIVITY),
      "GET /api/invitation/halls": json(hallsResponse()),
    });
    const { container } = await render(<LiveLounge />);
    const panel = container.querySelector('[data-panel="today"]') as Element;
    const today = panel.querySelector('[data-home-today="web"]') as Element;
    expect(today).not.toBeNull();
    expect(today.querySelector("svg.amora-orb")?.getAttribute("width")).toBe("36");
    expect(sectionKeys(today)).toEqual(["decide", "prepared", "next"]);
    expect(text(panel)).toContain(WEB_COPY.activityHeading);
    expect(text(panel)).not.toContain(WEB_COPY.decisionsHeading);
  });
});

describe("사진 머리 아래 알림 자리", () => {
  it("파트너 합류 직후(?joined=1, 상대가 실제로 들어와 있음): 함께 보게 된 계획을 읽어 주고 저장했다고 말하지 않으며, 확인하면 표시만 지운다", async () => {
    window.history.replaceState(null, "", "/wedding/lounge?joined=1");
    routes();
    const { container } = await render(<LiveLounge />);
    const handoff = container.querySelector<HTMLElement>('[data-testid="joined-plan-handoff"]');
    expect(handoff?.textContent).toContain("이제 이 계획을 함께 봐요");
    expect(handoff?.textContent).toContain("2026년 12월 20일");
    expect(handoff?.textContent).toContain("라온제나 강남");
    expect(handoff?.textContent).toContain("3,000만원");
    expect(handoff?.textContent).toContain("새로 저장하거나 변경한 내용은 없어요");
    expect(handoff?.textContent).not.toMatch(/저장했|반영했|변경했어요/);

    const review = Array.from(handoff?.querySelectorAll("a") ?? []).find((link) => link.textContent?.includes("함께 확인할 내용 찾기"));
    expect(new URL(review?.getAttribute("href") ?? "", "https://hanbang.ai").searchParams.get("prefill")).toContain("변경하거나 담당자를 정하지 말고");
    // 합류 안내가 떠 있을 때는 오늘의 한 가지와 첫 도착 카드를 접는다(환영 카드가 겹치지 않게).
    expect(container.querySelector("[data-live-today-one]")).toBeNull();
    expect(container.querySelector('[data-testid="lounge-first-arrival"]')).toBeNull();

    await click(buttonNamed(handoff as Element, "이 내용 확인했어요"));
    expect(container.querySelector('[data-testid="joined-plan-handoff"]')).toBeNull();
    expect(window.location.search).toBe("");
    expect(container.querySelector("[data-live-today-one]")).not.toBeNull();
  });

  it("합류 표시가 있어도 상대가 이 커플에 없으면 함께 봐요 카드를 띄우지 않는다", async () => {
    window.history.replaceState(null, "", "/wedding/lounge?joined=1");
    mocks.auth.partner = null;
    routes();
    const solo = await render(<LiveLounge />);
    expect(solo.container.querySelector('[data-testid="joined-plan-handoff"]')).toBeNull();
    await cleanup();

    mocks.auth.partner = { ...PARTNER, couple_id: "previous-couple" };
    const other = await render(<LiveLounge />);
    expect(other.container.querySelector('[data-testid="joined-plan-handoff"]')).toBeNull();
  });

  it("계정·커플을 바꾸는 사이 이전 커플의 계획(장소·체크 내용)을 알림 자리에 보이지 않는다", async () => {
    window.history.replaceState(null, "", "/wedding/lounge?joined=1");
    mocks.auth.journey = {
      ...JOURNEY,
      couple_id: "previous-couple",
      venue: "이전 커플의 장소",
      progress: { venue: { status: "in_progress", checklist: [{ id: "private", label: "이전 커플의 확인 내용", done: false }], budget: 990_001 } },
    };
    routes();
    const { container } = await render(<LiveLounge />);
    const notices = container.querySelector("[data-live-notices]");
    expect(notices?.textContent).not.toContain("이전 커플의 장소");
    expect(notices?.textContent).not.toContain("이전 커플의 확인 내용");
    expect(notices?.textContent).not.toContain("99만1원");
    expect(container.querySelector('[data-testid="joined-plan-handoff"]')?.textContent).toContain("장소 미정");
  });

  it("첫 도착: 자료가 없으면 말한 것을 되읽고 다음 걸음 하나를 세운다. 판정·추천·지어낸 금액이 없고, 혼자면 초대 카드가 안내의 초대 단계를 받는다", async () => {
    mocks.auth.partner = null;
    mocks.auth.journey = { ...EMPTY_JOURNEY };
    routes();
    const { container } = await render(<LiveLounge />);
    const card = container.querySelector<HTMLElement>('[data-testid="lounge-first-arrival"]');
    expect(card).not.toBeNull();
    expect(card?.textContent).toContain("말씀해주신 내용이에요");
    expect(card?.textContent).toContain("12월 20일");
    expect(card?.textContent).not.toContain("2026-12-20");
    expect(card?.textContent).toContain("결혼식장을 계약했어요");
    expect(card?.textContent).toContain("편안한 분위기");
    expect(card?.textContent).toContain("다음 걸음 하나");
    expect(card?.textContent).toContain("체크리스트 열기");
    expect(card?.textContent).not.toContain("늦");
    expect(card?.textContent).not.toContain("추천");
    expect(card?.textContent).not.toMatch(/\d+만원/);
    expect(card?.querySelector('[data-tutorial-target="lounge-invite"]')?.getAttribute("href")).toBe("/wedding/settings");
  });

  it("첫 도착: 커플이 무언가 남기는 순간 저절로 사라진다", async () => {
    mocks.auth.journey = {
      ...EMPTY_JOURNEY,
      total_budget: 30_000_000,
      progress: { ...EMPTY_JOURNEY.progress, venue: { category: "venue", status: "in_progress" } },
    };
    routes();
    const { container } = await render(<LiveLounge />);
    expect(container.querySelector('[data-testid="lounge-first-arrival"]')).toBeNull();
  });

  it("오늘의 한 가지: 혼자면 혼자 할 한 가지를, 둘이면 담당자를 정하지 않고 나눌 일을 아모라에게 묻는 길이다", async () => {
    mocks.auth.partner = null;
    routes();
    const solo = await render(<LiveLounge />);
    const soloLink = Array.from(solo.container.querySelectorAll("[data-live-today-one] a")).find((link) => link.textContent?.includes("오늘 한 가지 시작하기"));
    expect(new URL(soloLink?.getAttribute("href") ?? "", "https://hanbang.ai").searchParams.get("prefill")).toContain("오늘 제가 먼저 해야 할 일 한 가지만");
    await cleanup();

    mocks.auth.partner = { ...PARTNER };
    const couple = await render(<LiveLounge />);
    const coupleLink = Array.from(couple.container.querySelectorAll("[data-live-today-one] a")).find((link) => link.textContent?.includes("오늘 할 일 같이 나누기"));
    const prompt = new URL(coupleLink?.getAttribute("href") ?? "", "https://hanbang.ai").searchParams.get("prefill");
    expect(prompt).toContain("같이 볼 것과 나눠 맡아도 되는 일");
    expect(prompt).toContain("담당자는 정하지 말고");
  });

  it("알림: 새 알림도 내가 답할 변경 요청도 없으면 자리를 만들지 않는다. 있으면 한 줄로 알리고 옛 알림창을 연다", async () => {
    routes();
    const quiet = await render(<LiveLounge />);
    expect(quiet.container.querySelector("[data-live-notifications]")).toBeNull();
    await cleanup();

    mocks.notifications.newCount = 2;
    mocks.notifications.notifications = [
      { id: "partner-1", type: "partner", title: "준호 님이 총예산을 바꿨어요", message: "3,000만원 → 3,200만원", priority: "medium", href: "/budget", isNew: true },
      { id: "schedule-1", type: "schedule", title: "예식장 확인 시점이에요", message: "확인해 주세요", priority: "low", isNew: true },
    ];
    const { container } = await render(<LiveLounge />);
    await click(buttonNamed(container, "새 알림 2개"));
    const panel = container.querySelector("[data-notification-panel]");
    expect(panel).not.toBeNull();
    await click(buttonNamed(panel as Element, "준호 님이 총예산을 바꿨어요"));
    expect(mocks.notifications.dismiss).toHaveBeenCalledWith("partner-1");
    expect(mocks.push).toHaveBeenCalledWith("/wedding/budget");
    expect(container.querySelector("[data-notification-panel]")).toBeNull();
  });

  it("알림: 읽었어도 내가 답해야 하는 계획 변경 요청이 있으면 자리가 남고, 열어도 읽음으로 지우지 않는다", async () => {
    mocks.notifications.notifications = [
      { id: "plan-1", type: "partner", title: "준호 님이 예산 변경을 요청했어요", message: "확인해 주세요", priority: "medium", href: "/budget", eventKind: "approval_requested", toolName: "manual_plan_change", actionId: "action-1", isNew: false },
    ];
    routes();
    const { container } = await render(<LiveLounge />);
    await click(buttonNamed(container, "알림"));
    await click(buttonNamed(container.querySelector("[data-notification-panel]") as Element, "준호 님이 예산 변경을 요청했어요"));
    expect(mocks.notifications.dismiss).not.toHaveBeenCalled();
    expect(mocks.push).toHaveBeenCalledWith("/wedding/budget");
  });

  it("첫 실행 안내는 홈에 있는 자리(초대 카드·아모라)만 가리키고, 그 자리가 실제로 있다", async () => {
    routes();
    const narrow = await render(<LiveLounge />);
    expect(narrow.container.querySelector("[data-first-run-tutorial]")?.getAttribute("data-first-run-tutorial")).toBe("lounge-invite,amora-fab");
    const nav = narrow.container.querySelector(`nav[aria-label="${HOME_COPY.nav.label}"]`);
    expect(nav?.querySelector('[data-tutorial-target="amora-fab"]')?.getAttribute("href")).toBe("/wedding/chat");
    await cleanup();

    mockWide(true);
    routes({
      "GET /api/invitation/activity": json(ACTIVITY),
      "GET /api/invitation/halls": json(hallsResponse()),
      "GET /api/invitation/journey": json(journeyResponse()),
    });
    const wide = await render(<LiveLounge />);
    expect(wide.container.querySelector('[data-tutorial-target="amora-fab"] [data-chat-panel="invitation"]')).not.toBeNull();
    expect(wide.container.querySelector("[data-first-run-tutorial]")).not.toBeNull();
  });

  // 2026-11-22: 웨딩코드(→ 준비 스타일)를 내렸고(2026-11-21 파운더 결정), 견적 확인은 커뮤니티 밖 새 주소로 옮겼다.
  it("라운지는 커뮤니티·웨딩코드를 부르지 않고, 견적 확인 도구는 바닥 링크로 연다", async () => {
    const api = routes();
    const { container } = await render(<LiveLounge />);
    expect(api.calls.some((call) => call.url.startsWith("/api/community/"))).toBe(false);
    expect(linkTo(container, "/wedding/preparation-style")).toBeNull();
    expect(container.textContent).not.toContain("웨딩코드");
    expect(linkTo(container, "/wedding/quote-check")).not.toBeNull();
    expect(linkTo(container, "/wedding/community/quote-check")).toBeNull();
  });

  it("체험 모드(예시 커플)에는 알림 자리를 그리지 않는다", async () => {
    mocks.auth.isDemo = true;
    mockApi({});
    const { container } = await render(<LiveLounge />);
    expect(container.querySelector("[data-live-notices]")).toBeNull();
    expect(container.querySelector("[data-first-run-tutorial]")).toBeNull();
  });
});

/**
 * 랜딩 첫 만남(2026-12-03 구슬 시안, 파운더 "시안대로 시작")에서 고른 준비 단계와 예식 시기를 가입 뒤 첫 대화가 이어
 * 받는다. 같은 것을 다시 묻지 않는다: 단계는 골라 둔 채로, 시기는 그 안의 달로 좁혀 묻는다. 답은 이 브라우저에만 있었고
 * 서버에는 사람이 "좋아요"를 누를 때 원래 첫 대화가 보내던 칸만 간다.
 */
describe("랜딩 첫 만남의 답을 이어 받는 첫 대화", () => {
  function rememberLanding(stage: PreparationStartStage, choice: FirstMeetingTimingChoice, at = Date.now()) {
    window.localStorage.setItem(
      FIRST_MEETING_STORAGE_KEY,
      serializeFirstMeetingAnswers({ stage, timing: firstMeetingTiming(choice, at), savedAt: at }),
    );
  }
  const kstYear = () => Number(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul", year: "numeric" }).format(new Date()));
  const monthLabels = (scope: ParentNode) =>
    [...scope.querySelectorAll("button")].map((button) => button.textContent ?? "").filter((label) => /^\d{1,2}월$/u.test(label));
  const ALL_MONTHS = FIRST_CHAT_COPY.months.map((month) => FIRST_CHAT_COPY.monthLabel(month));

  it("단계는 다시 묻지 않고 골라 둔 채로 두고, 시기는 그 안의 달로 좁혀 묻는다", async () => {
    rememberLanding("researching", "next-first-half");
    routes({ "GET /api/invitation/conditions": json(MISSING_CONDITIONS) });
    const { container } = await render(<LiveLounge />);
    const chat = container.querySelector('[data-invitation-screen="chat"]');
    expect(chat).not.toBeNull();
    expect(text(chat)).toContain(FIRST_CHAT_CARRY_COPY.greeting);
    expect(text(chat), "단계를 다시 묻는다").not.toContain(FIRST_CHAT_COPY.greeting);
    expect(buttonNamed(container, FIRST_CHAT_COPY.stages[1].label).getAttribute("aria-pressed")).toBe("true");
    expect(text(chat)).toContain(FIRST_CHAT_COPY.stages[1].answer);
    expect(text(chat)).toContain("내년 상반기라고 하셨죠. 몇 월이 좋으세요?");
    expect(text(chat), "언제쯤이냐고 다시 묻는다").not.toContain(FIRST_CHAT_COPY.askWhen);
    expect(monthLabels(container)).toEqual(["3월", "4월", "5월", "6월"]);
    expect(text(chat)).toContain(String(kstYear() + 1));
  });

  it("좋아요는 원래 첫 대화가 보내던 칸만 보내고(새로 모으는 것 없음), 이 브라우저의 답을 지운다", async () => {
    rememberLanding("researching", "next-first-half");
    const api = routes({
      "GET /api/invitation/conditions": json(MISSING_CONDITIONS),
      "PATCH /api/invitation/conditions": json(conditionsResponse()),
    });
    const { container } = await render(<LiveLounge />);
    await click(buttonNamed(container, FIRST_CHAT_COPY.monthLabel(4)));
    await click(buttonNamed(container, "서울"));
    await click(buttonNamed(container, FIRST_CHAT_INPUT_COPY.guestChoiceLabel(200)));
    await click(buttonNamed(container, FIRST_CHAT_COPY.confirm));
    expect(api.last("PATCH", "/api/invitation/conditions")?.body).toEqual({
      hopedYear: kstYear() + 1,
      hopedMonth: 4,
      region: "서울",
      guestCount: 200,
      startStage: "researching",
    });
    expect(window.localStorage.getItem(FIRST_MEETING_STORAGE_KEY)).toBeNull();
    // 저장한 조건으로 홈이 열린다(2026-12-05 파운더 "홈으로 바꿔 줘"). 웨딩홀 비교로 보내지 않는다.
    await flush();
    expect(mocks.push).not.toHaveBeenCalledWith("/wedding/halls");
    expect(container.querySelector('[data-invitation-screen="home"]')).not.toBeNull();
  });

  it("저장에 성공하면 서버가 돌려준 조건이 덜 채워져도 이 브라우저의 답을 지운다(조건이 다 찼을 때 지우기에 기대지 않는다)", async () => {
    // 저장 뒤 서버 응답의 조건이 아직 모자라면 "조건이 다 있으면 지운다"는 돌지 않는다. 그래도 랜딩 답은 이미 커플
    // 조건으로 보냈으니 남길 이유가 없다.
    rememberLanding("start", "next-second-half");
    routes({
      "GET /api/invitation/conditions": json(MISSING_CONDITIONS),
      "PATCH /api/invitation/conditions": json(conditionsResponse({
        conditions: { hopedYear: kstYear() + 1, hopedMonth: 10, region: null, guestCount: 200, timeLabel: null, startStage: "start" },
        summary: null,
        missing: ["region"],
      })),
    });
    const { container } = await render(<LiveLounge />);
    await click(buttonNamed(container, FIRST_CHAT_COPY.monthLabel(10)));
    await click(buttonNamed(container, "부산"));
    await click(buttonNamed(container, FIRST_CHAT_INPUT_COPY.guestChoiceLabel(200)));
    await click(buttonNamed(container, FIRST_CHAT_COPY.confirm));
    expect(mocks.push).not.toHaveBeenCalledWith("/wedding/halls");
    expect(window.localStorage.getItem(FIRST_MEETING_STORAGE_KEY)).toBeNull();
  });

  it("아직 모른다고 했으면 다시 언제냐고 묻지 않고 마음에 둔 달을 고르게 한다(달은 다 보인다)", async () => {
    rememberLanding("start", "unknown");
    routes({ "GET /api/invitation/conditions": json(MISSING_CONDITIONS) });
    const { container } = await render(<LiveLounge />);
    expect(text(container)).toContain(FIRST_CHAT_CARRY_COPY.unknownWhen);
    expect(text(container)).not.toContain(FIRST_CHAT_COPY.askWhen);
    expect(monthLabels(container)).toEqual(ALL_MONTHS);
  });

  it("고칠게요는 랜딩에서 고른 시기 밖의 달도 고르게 원래 물음과 달 목록으로 돌아간다", async () => {
    rememberLanding("booked", "next-second-half");
    routes({ "GET /api/invitation/conditions": json(MISSING_CONDITIONS) });
    const { container } = await render(<LiveLounge />);
    expect(monthLabels(container)).toEqual(["9월", "10월", "11월", "12월"]);
    await click(buttonNamed(container, FIRST_CHAT_COPY.edit));
    expect(monthLabels(container)).toEqual(ALL_MONTHS);
    expect(text(container)).toContain(FIRST_CHAT_COPY.askWhen);
    // 단계는 그대로 이어 받은 채다.
    expect(buttonNamed(container, FIRST_CHAT_COPY.stages[2].label).getAttribute("aria-pressed")).toBe("true");
  });

  it("나중에 할게요로 건너뛰면 이 브라우저의 답을 남기지 않는다", async () => {
    rememberLanding("start", "next-first-half");
    routes({ "GET /api/invitation/conditions": json(MISSING_CONDITIONS) });
    const { container } = await render(<LiveLounge />);
    await click(buttonNamed(container, FIRST_CHAT_INPUT_COPY.later));
    expect(window.localStorage.getItem(FIRST_MEETING_STORAGE_KEY)).toBeNull();
  });

  it("커플이 이미 저장한 값이 이긴다(확인된 값을 가입 전 답으로 덮지 않는다)", async () => {
    rememberLanding("start", "next-first-half");
    routes({
      "GET /api/invitation/conditions": json(conditionsResponse({
        conditions: { hopedYear: null, hopedMonth: null, region: null, guestCount: null, timeLabel: null, startStage: "booked" },
        summary: null,
        missing: ["month", "region", "guests"],
      })),
    });
    const { container } = await render(<LiveLounge />);
    expect(buttonNamed(container, FIRST_CHAT_COPY.stages[2].label).getAttribute("aria-pressed")).toBe("true");
    expect(buttonNamed(container, FIRST_CHAT_COPY.stages[0].label).getAttribute("aria-pressed")).toBe("false");
    // 단계는 이어 받지 않았으니 원래 인사다. 시기는 아직 정하지 않아 이어 받는다.
    expect(text(container)).toContain(FIRST_CHAT_COPY.greeting);
    expect(text(container)).toContain("내년 상반기라고 하셨죠. 몇 월이 좋으세요?");
  });

  it("기간(7일)이 지난 답은 쓰지 않고 지운다", async () => {
    rememberLanding("researching", "next-first-half", Date.now() - 8 * 24 * 60 * 60 * 1000);
    routes({ "GET /api/invitation/conditions": json(MISSING_CONDITIONS) });
    const { container } = await render(<LiveLounge />);
    expect(text(container)).toContain(FIRST_CHAT_COPY.greeting);
    expect(buttonNamed(container, FIRST_CHAT_COPY.stages[1].label).getAttribute("aria-pressed")).toBe("false");
    expect(monthLabels(container)).toEqual(ALL_MONTHS);
    expect(window.localStorage.getItem(FIRST_MEETING_STORAGE_KEY)).toBeNull();
  });

  it("조건이 이미 다 있는 커플(먼저 정한 파트너)은 홈을 열고, 이어 받을 곳이 없으니 답을 지운다", async () => {
    rememberLanding("start", "next-first-half");
    routes();
    const { container } = await render(<LiveLounge />);
    expect(container.querySelector('[data-invitation-screen="chat"]')).toBeNull();
    expect(window.localStorage.getItem(FIRST_MEETING_STORAGE_KEY)).toBeNull();
  });
});
