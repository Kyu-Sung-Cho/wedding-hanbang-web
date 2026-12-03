import { act, type AnchorHTMLAttributes, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  FIRST_CHAT_COPY,
  FIRST_MEETING_COPY,
  FIRST_MEETING_STORAGE_KEY,
  START_COPY,
} from "@hanbang/shared/invitation";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({
  captureEvent: vi.fn(),
  linkProps: [] as Array<{ href: string; prefetch?: boolean }>,
}));

vi.mock("@/lib/analytics", () => ({ captureEvent: mocks.captureEvent }));
vi.mock("next/link", () => ({
  default: ({ children, href, prefetch, onClick, ...props }:
    AnchorHTMLAttributes<HTMLAnchorElement> & { href: string; prefetch?: boolean; children: ReactNode }) => {
    mocks.linkProps.push({ href, prefetch });
    return (
      <a
        href={href}
        {...props}
        onClick={(event) => {
          event.preventDefault();
          onClick?.(event);
        }}
      >
        {children}
      </a>
    );
  },
}));

import FirstMeeting from "./FirstMeeting";

/**
 * 랜딩 첫 만남(2026-12-03 아모라 구슬 시안 ①, 파운더 "시안대로 시작")을 처음부터 끝까지 눌러 본다. 문장 규칙은
 * `lib/invitation/__tests__/firstMeeting.test.ts`, 저장소는 `lib/amora/firstMeetingAnswers.test.ts`, 서버 그림(첫 화면의
 * 짜임)은 `app/landing/__tests__` 가 본다.
 */

/** 한국 2026-12-03 12:00. */
const DEC_3 = Date.UTC(2026, 11, 3, 3, 0);

let container: HTMLDivElement;
let root: Root;
let reduceMotion = false;
const fetchSpy = vi.fn();

function setReducedMotion(value: boolean) {
  reduceMotion = value;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(DEC_3);
  vi.spyOn(Math, "random").mockReturnValue(0.5);
  vi.clearAllMocks();
  mocks.linkProps.length = 0;
  window.localStorage.clear();
  setReducedMotion(false);
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: (query: string) => ({
      matches: query.includes("prefers-reduced-motion") ? reduceMotion : false,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }),
  });
  vi.stubGlobal("fetch", fetchSpy);
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
  Reflect.deleteProperty(window, "matchMedia");
  Reflect.deleteProperty(navigator, "vibrate");
  Reflect.deleteProperty(navigator, "userActivation");
});

async function mount() {
  await act(async () => root.render(<FirstMeeting />));
}

/** 그 상태가 될 때까지 시계를 50ms 씩 민다. 정해 둔 시간 안에 안 되면 실패한다. */
async function advanceUntil(check: () => boolean, what: string, limitMs = 30_000) {
  for (let spent = 0; spent <= limitMs; spent += 50) {
    if (check()) return;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(50);
    });
  }
  throw new Error(`${limitMs}ms 안에 ${what} 상태가 되지 않았다`);
}

const card = () => container.querySelector<HTMLElement>("section[data-first-meeting]");
const amoraLines = () =>
  [...(card()?.querySelectorAll("p") ?? [])].filter((p) => p.querySelector('span[aria-hidden="true"]'));
const visible = (p: Element | undefined) => p?.querySelector('span[aria-hidden="true"]')?.textContent ?? "";
const spoken = (p: Element | undefined) => p?.querySelector("span.sr-only")?.textContent ?? "";
const chips = () => [...(card()?.querySelectorAll("[data-first-meeting-choice] button") ?? [])] as HTMLButtonElement[];
const chip = (label: string) => chips().find((button) => button.textContent === label);
const links = () => [...(card()?.querySelectorAll("[data-first-meeting-continue] a") ?? [])] as HTMLAnchorElement[];
const bubbles = () =>
  [...(card()?.querySelectorAll("p") ?? [])].filter((p) => !p.querySelector("span")).map((p) => p.textContent);

async function press(button: HTMLElement | undefined) {
  expect(button, "누를 칩이 없다").toBeTruthy();
  await act(async () => {
    button?.focus();
    button?.click();
  });
}

async function playTo(stageLabel: string, timingLabel: string) {
  await mount();
  await advanceUntil(() => chips().length === 3, "준비 단계 칩");
  await press(chip(stageLabel));
  await advanceUntil(() => chips().length === 4, "예식 시기 칩");
  await press(chip(timingLabel));
  await advanceUntil(() => links().length === 2, "이어서 시작하기");
}

describe("들어오면 아모라가 먼저 말을 건다", () => {
  it("인사 두 줄은 처음부터 읽히고, 보이는 글자는 한 글자씩 나온 뒤 준비 단계 칩 셋을 보인다", async () => {
    await mount();
    // 처음 그림: 보이는 글자는 비어 있고 읽어 주는 글은 다 있다(글자마다 읽히지 않는다).
    expect(amoraLines().map(spoken)).toEqual([...FIRST_MEETING_COPY.greeting]);
    expect(amoraLines().map(visible)).toEqual(["", ""]);
    expect(card()?.getAttribute("aria-label")).toBe(FIRST_MEETING_COPY.region);
    expect(card()?.querySelector('[aria-live="polite"]'), "대화 칸이 새 줄을 알려 주지 않는다").toBeTruthy();

    // 오브가 피어나는 동안(1초)은 말하지 않는다.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(900);
    });
    expect(visible(amoraLines()[0])).toBe("");

    // 말하는 중에는 보이는 글자가 일부만 있다.
    await advanceUntil(() => visible(amoraLines()[0]).length > 0, "첫 글자");
    const partial = visible(amoraLines()[0]);
    expect(partial.length).toBeLessThan(FIRST_MEETING_COPY.greeting[0].length);
    expect(FIRST_MEETING_COPY.greeting[0].startsWith(partial)).toBe(true);
    expect(container.querySelector("svg.amora-orb")?.getAttribute("data-amora-orb")).toBe("speaking");

    await advanceUntil(() => chips().length === 3, "준비 단계 칩");
    expect(amoraLines().map(visible)).toEqual([...FIRST_MEETING_COPY.greeting]);
    expect(chips().map((button) => button.textContent)).toEqual(FIRST_CHAT_COPY.stages.map((stage) => stage.label));
    expect(card()?.querySelector("[data-first-meeting-choice]")?.getAttribute("aria-label")).toBe(FIRST_MEETING_COPY.stageGroup);
    // 다 말하고 나면 조용해진다.
    expect(container.querySelector("svg.amora-orb")?.getAttribute("data-amora-orb")).toBe("calm");
    expect(links(), "답하기 전에 가입 링크가 나왔다").toHaveLength(0);
  });

  it("단계를 고르면 내 답이 남고, 아모라가 대답한 뒤 예식 시기 칩 넷을 보인다", async () => {
    await mount();
    await advanceUntil(() => chips().length === 3, "준비 단계 칩");
    await press(chip("조금 알아봤어요"));
    expect(chips(), "고른 뒤에도 칩이 남았다").toHaveLength(0);
    expect(bubbles()).toEqual(["조금씩 알아보는 중이에요"]);
    // 생각하는 동안 더 빨리 돈다.
    expect(container.querySelector("svg.amora-orb")?.getAttribute("data-amora-orb")).toBe("working");

    await advanceUntil(() => chips().length === 4, "예식 시기 칩");
    expect(amoraLines().map(spoken).slice(2)).toEqual([...FIRST_MEETING_COPY.stageReplies.researching]);
    expect(amoraLines().map(visible).slice(2)).toEqual([...FIRST_MEETING_COPY.stageReplies.researching]);
    expect(chips().map((button) => button.textContent)).toEqual(FIRST_MEETING_COPY.timings.map((timing) => timing.label));
    expect(card()?.querySelector("[data-first-meeting-choice]")?.getAttribute("aria-label")).toBe(FIRST_MEETING_COPY.timingGroup);
  });
});

describe("두 답을 고르면", () => {
  it("이 브라우저에만 적고, 마무리 두 줄 뒤에 이어서 시작하기와 예시 커플로 둘러보기를 보인다", async () => {
    await playTo("이제 시작해요", "내년 상반기");
    expect(bubbles()).toEqual(["이제 시작이에요", "내년 상반기요"]);
    expect(amoraLines().map(visible).slice(-2)).toEqual([FIRST_MEETING_COPY.closeKnown, FIRST_MEETING_COPY.handoff]);
    const stored = JSON.parse(window.localStorage.getItem(FIRST_MEETING_STORAGE_KEY) ?? "null");
    expect(stored).toEqual({ v: 1, stage: "start", timing: { kind: "first-half", year: 2027 }, savedAt: expect.any(Number) });
    // 고른 그때의 시각이다(대화가 흐른 만큼 12-03 정오 뒤).
    expect(stored.savedAt).toBeGreaterThan(DEC_3);
    expect(stored.savedAt - DEC_3).toBeLessThan(60_000);

    const [start, example] = links();
    expect(start.textContent).toBe(FIRST_MEETING_COPY.continue);
    expect(start.getAttribute("href")).toBe("/wedding/lounge?conditions=1");
    for (const token of ["h-14", "rounded-[28px]", "bg-inv-ink", "text-inv-white", "font-bold"]) {
      expect(start.classList.contains(token), `이어서 시작하기에 ${token} 이 없다`).toBe(true);
    }
    expect(example.textContent).toBe(START_COPY.example);
    expect(example.getAttribute("href")).toBe("/example");
    for (const token of ["h-11", "text-inv-ink", "font-medium"]) {
      expect(example.classList.contains(token), `예시에 ${token} 이 없다`).toBe(true);
    }
    // 로그인이 필요한 목적지만 미리 받지 않는다.
    expect(mocks.linkProps.find((props) => props.href === "/wedding/lounge?conditions=1")?.prefetch).toBe(false);
    expect(mocks.linkProps.find((props) => props.href === "/example")?.prefetch).toBeUndefined();
  });

  it("새로 답하기 시작하면 이 브라우저에 남아 있던 앞 답을 지운다(끝까지 안 해도 남의 답이 이어지지 않는다)", async () => {
    // 같은 기기를 쓰던 사람이 남긴 답. 다음 사람이 첫 칩만 누르고 떠나 가입해도 그 답이 첫 대화로 가면 안 된다.
    const earlier = JSON.stringify({ v: 1, stage: "booked", timing: { kind: "this-year", year: 2026 }, savedAt: DEC_3 - 60_000 });
    window.localStorage.setItem(FIRST_MEETING_STORAGE_KEY, earlier);
    await mount();
    await advanceUntil(() => chips().length === 3, "준비 단계 칩");
    // 들어와서 보기만 하는 동안에는 건드리지 않는다.
    expect(window.localStorage.getItem(FIRST_MEETING_STORAGE_KEY)).toBe(earlier);
    await press(chip("이제 시작해요"));
    expect(window.localStorage.getItem(FIRST_MEETING_STORAGE_KEY), "앞 사람의 답이 남았다").toBeNull();
  });

  it("아직 모른다고 하면 날짜 정하는 것부터 같이 하자고 말한다", async () => {
    await playTo("예약한 곳이 있어요", "아직 몰라요");
    expect(amoraLines().map(spoken)).toContain(FIRST_MEETING_COPY.closeUnknown);
    expect(amoraLines().map(spoken)).not.toContain(FIRST_MEETING_COPY.closeKnown);
    expect(JSON.parse(window.localStorage.getItem(FIRST_MEETING_STORAGE_KEY) ?? "null")?.timing).toEqual({ kind: "unknown" });
  });

  it("가입 전에는 서버도 AI 도 부르지 않고, 칩은 계측하지 않는다. 두 링크는 자리 이름만 센다", async () => {
    await playTo("조금 알아봤어요", "올해 안에");
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(mocks.captureEvent).not.toHaveBeenCalled();
    const [start, example] = links();
    await act(async () => start.click());
    await act(async () => example.click());
    expect(mocks.captureEvent.mock.calls).toEqual([
      ["landing_cta_click", { source: "landing_hero_primary" }],
      ["landing_cta_click", { source: "landing_hero_secondary" }],
    ]);
  });
});

describe("다르게 쓰는 사람에게", () => {
  it("움직임 줄이기면 글자가 한 번에 보이고 물결 없이 말한다", async () => {
    setReducedMotion(true);
    await mount();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(150);
    });
    // 한 번에 다 보인다(한 글자씩 늘지 않는다).
    expect(visible(amoraLines()[0])).toBe(FIRST_MEETING_COPY.greeting[0]);
    expect(container.querySelector("svg.amora-orb")?.getAttribute("data-amora-orb")).toBe("calm");
    await advanceUntil(() => chips().length === 3, "준비 단계 칩", 2_000);
  });

  it("키보드로 고르면 초점이 다음 칩으로, 마지막에는 이어서 시작하기로 간다", async () => {
    await mount();
    await advanceUntil(() => chips().length === 3, "준비 단계 칩");
    await press(chip("이제 시작해요"));
    await advanceUntil(() => chips().length === 4, "예식 시기 칩");
    expect(document.activeElement).toBe(chips()[0]);
    await press(chip("내년 하반기"));
    await advanceUntil(() => links().length === 2, "이어서 시작하기");
    expect(document.activeElement).toBe(links()[0]);
  });

  it("진동은 되는 기기에서, 한 번이라도 누른 뒤에만 아주 짧게 한다", async () => {
    const vibrate = vi.fn(() => true);
    const activation = { hasBeenActive: false };
    Object.defineProperty(navigator, "vibrate", { configurable: true, value: vibrate });
    Object.defineProperty(navigator, "userActivation", { configurable: true, value: activation });
    await mount();
    await advanceUntil(() => chips().length === 3, "준비 단계 칩");
    expect(vibrate, "누르기 전에 진동을 불렀다(브라우저가 막고 경고를 남긴다)").not.toHaveBeenCalled();

    activation.hasBeenActive = true;
    await press(chip("이제 시작해요"));
    await advanceUntil(() => chips().length === 4, "예식 시기 칩");
    expect(vibrate).toHaveBeenCalled();
    for (const call of vibrate.mock.calls as unknown[][]) expect(call).toEqual([10]);
  });

  it("화면을 떠나면 말을 멈추고 시계를 남기지 않는다", async () => {
    await mount();
    await advanceUntil(() => visible(amoraLines()[0]).length > 0, "첫 글자");
    await act(async () => root.unmount());
    expect(vi.getTimerCount()).toBe(0);
    root = createRoot(container);
  });
});
