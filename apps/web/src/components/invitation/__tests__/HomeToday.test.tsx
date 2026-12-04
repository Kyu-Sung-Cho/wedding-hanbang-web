import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { amoraOrb } from "@hanbang/design-tokens";
import {
  HOME_COPY,
  HOME_TODAY_COPY,
  buildHomeToday,
  type DecisionItem,
  type HomeTodayItem,
} from "@hanbang/shared/invitation";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children?: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

import HomeToday from "../HomeToday";
import { testRoute } from "./dom";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/**
 * 청첩장 홈의 오늘(2026-12-03 구슬 시안 ③): 하루 한 번 말하는 구슬과 네 칸을 그리는 부품. 칸을 나누는 규칙은
 * `homeToday.test.ts`, 실제 커플 라운지에 붙은 모습과 하루 한 번 기억은 `liveLounge.test.tsx` 가 본다. jsdom 에 없는 Web
 * Animations 는 가짜로 두고(`liveChatOrb.test.tsx` 와 같다), 글자 사이 시간은 `Math.random` 을 고정해 잰다.
 */

type FakeAnimation = { keyframes: Keyframe[]; target: Element; onfinish: (() => void) | null; oncancel: (() => void) | null };

const { chat } = amoraOrb.voice;
let container: HTMLDivElement;
let root: Root;
let reduce = false;
const animations: FakeAnimation[] = [];
const vibrate = vi.fn<(pattern: number) => boolean>(() => true);

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(Math, "random").mockReturnValue(0.5);
  animations.length = 0;
  reduce = false;
  vibrate.mockClear();
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: (query: string) => ({
      matches: query.includes("prefers-reduced-motion") ? reduce : false,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }),
  });
  Object.defineProperty(Element.prototype, "animate", {
    configurable: true,
    value(this: Element, keyframes: Keyframe[]) {
      const animation: FakeAnimation = { keyframes, target: this, onfinish: null, oncancel: null };
      animations.push(animation);
      return animation;
    },
  });
  Object.defineProperty(navigator, "vibrate", { configurable: true, value: vibrate });
  Object.defineProperty(navigator, "userActivation", { configurable: true, value: { hasBeenActive: true } });
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.useRealTimers();
  vi.restoreAllMocks();
  Reflect.deleteProperty(Element.prototype, "animate");
  Reflect.deleteProperty(window, "matchMedia");
  Reflect.deleteProperty(navigator, "vibrate");
  Reflect.deleteProperty(navigator, "userActivation");
});

const DECISIONS: DecisionItem[] = [
  { id: "action-a", title: "웨딩홀 투어 날짜 잡기", sub: "12월 20일까지", owner: { kind: "together" }, target: null },
  { id: "proposal-b", title: "가온 웨딩홀 대체 시간 고르기", sub: null, owner: { kind: "person", name: "준호" }, target: "status" },
];
const PREPARED: HomeTodayItem = {
  id: "journey",
  title: HOME_COPY.nav.journey,
  sub: "지금은 웨딩홀 상담과 계약 차례예요",
  target: "journey",
};
const NEXT: HomeTodayItem = { id: "journey-families", title: "첫인사와 상견례", sub: "홀과 같이 진행해도 돼요", target: "journey" };

function model(overrides: Partial<Parameters<typeof buildHomeToday>[0]> = {}) {
  return buildHomeToday({
    viewerName: "민지",
    decisions: DECISIONS,
    decisionsUnavailable: false,
    prepared: [PREPARED],
    waiting: [],
    next: [NEXT],
    ...overrides,
  });
}

async function mount(node: ReactNode) {
  await act(async () => root.render(node));
}

/** 시간을 넘긴다. 말하기는 기다림을 이어 붙인 비동기 반복이라 타이머 사이의 약속 이행도 함께 돌린다. */
async function wait(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

const sectionKeys = () =>
  Array.from(container.querySelectorAll("[data-home-today-section]")).map((node) => node.getAttribute("data-home-today-section"));
const headings = () => Array.from(container.querySelectorAll("h2")).map((node) => node.textContent);
/** 화면에 보이는 글(한 글자씩 늘어나는 글). */
const shown = () => Array.from(container.querySelectorAll("[data-home-voice-line]")).map((node) => node.textContent);
/** 읽어 주는 글(처음부터 다 있다). */
const spoken = () => Array.from(container.querySelectorAll("[data-home-voice] .sr-only")).map((node) => node.textContent);
const mood = () => container.querySelector("svg.amora-orb")?.getAttribute("data-amora-orb");
const made = (name: string) => animations.filter((animation) => animation.target.classList.contains(name));

describe("네 칸", () => {
  it("구슬 아래 칸을 순서대로 그리고 제목은 시안 그대로다. 빈 칸(답변을 기다리는 일)은 숨긴다", async () => {
    await mount(<HomeToday model={model()} variant="home" resolveRoute={testRoute} speak={false} />);
    expect(sectionKeys()).toEqual(["decide", "prepared", "next"]);
    expect(headings()).toEqual([
      HOME_TODAY_COPY.headings.decide,
      HOME_TODAY_COPY.headings.prepared,
      HOME_TODAY_COPY.headings.next,
    ]);
    expect(container.textContent).not.toContain(HOME_TODAY_COPY.headings.waiting);
    // 칸마다 제목이 이름표다.
    for (const section of Array.from(container.querySelectorAll("[data-home-today-section]"))) {
      const heading = document.getElementById(section.getAttribute("aria-labelledby") ?? "");
      expect(heading?.tagName).toBe("H2");
    }
  });

  it("지금 정할 일의 맨 앞 줄만 오늘의 한 가지로 칠하고, 꼬리표를 붙이고, 주소가 있는 줄만 링크다", async () => {
    await mount(<HomeToday model={model()} variant="home" resolveRoute={testRoute} speak={false} />);
    const rows = Array.from(container.querySelectorAll("[data-decision]"));
    expect(rows.map((row) => row.getAttribute("data-decision"))).toEqual(["action-a", "proposal-b"]);
    expect(rows.map((row) => row.getAttribute("data-today-one"))).toEqual(["true", null]);
    expect(rows[0].className).toContain("bg-inv-step-now");
    expect(rows[1].className).not.toContain("bg-inv-step-now");
    expect(rows[0].tagName).toBe("DIV");
    expect(rows[1].getAttribute("href")).toBe(testRoute("status"));
    expect(rows[0].textContent).toContain(HOME_COPY.together);
    expect(rows[1].textContent).toContain("준호");

    const items = Array.from(container.querySelectorAll("[data-home-today-item]"));
    expect(items.map((item) => [item.getAttribute("data-home-today-item"), item.getAttribute("href")])).toEqual([
      ["journey", testRoute("journey")],
      ["journey-families", testRoute("journey")],
    ]);
    expect(items[0].textContent).toBe(`${HOME_COPY.nav.journey}지금은 웨딩홀 상담과 계약 차례예요`);
  });

  it("앞줄(조건 묻기)은 화면 이름이 아니라 정해진 주소로 간다", async () => {
    const lead = {
      decision: { id: "ask-conditions", title: "희망 시기와 지역 알려 주기", sub: null, owner: { kind: "together" }, target: "home" },
      href: "/wedding/lounge?conditions=1",
    } as const;
    await mount(
      <HomeToday
        model={model({ decisions: [lead.decision, ...DECISIONS] })}
        variant="home"
        resolveRoute={testRoute}
        lead={lead}
        speak={false}
      />,
    );
    expect(container.querySelector('[data-decision="ask-conditions"]')?.getAttribute("href")).toBe(lead.href);
    expect(spoken()[1]).toBe("희망 시기와 지역 알려 주기부터 해요.");
  });

  it("빈 줄로 두면 빈 칸에 아무것도 약속하지 않는 한 줄을 둔다", async () => {
    await mount(
      <HomeToday model={model({ emptyMode: "line", next: [] })} variant="home" resolveRoute={testRoute} speak={false} />,
    );
    expect(sectionKeys()).toEqual(["decide", "prepared", "waiting", "next"]);
    for (const key of ["waiting", "next"]) {
      expect(container.querySelector(`[data-home-today-section="${key}"] p`)?.textContent).toBe(HOME_TODAY_COPY.emptyLine);
    }
  });

  it("정할 것을 읽지 못했으면 구슬은 말하지 않고, 지금 정할 일 칸에 상태 줄을 둔다", async () => {
    await mount(
      <HomeToday
        model={model({ decisions: [], decisionsUnavailable: true })}
        variant="home"
        resolveRoute={testRoute}
        decideStatus={<p data-status>다시 불러오기</p>}
        speak
      />,
    );
    expect(container.querySelector("[data-home-voice]")).toBeNull();
    expect(container.querySelector('[data-home-today-section="decide"] [data-status]')).not.toBeNull();
  });
});

describe("하루 한 번 말하는 구슬", () => {
  it("오늘 이미 말했으면 글을 처음부터 다 보이고 구슬은 가만히 있다", async () => {
    await mount(<HomeToday model={model()} variant="home" resolveRoute={testRoute} speak={false} />);
    expect(container.querySelector("[data-home-voice]")?.getAttribute("data-home-voice")).toBe("still");
    expect(shown()).toEqual(["민지 님, 오늘은 하나만 정하면 돼요.", "웨딩홀 투어 날짜 잡기부터 해요."]);
    await wait(10_000);
    expect(made("amora-orb-ripple")).toHaveLength(0);
    expect(vibrate).not.toHaveBeenCalled();
    expect(mood()).toBe("calm");
  });

  it("오늘 처음이면 한 글자씩 말하고, 줄을 시작할 때 대화와 같은 세기의 물결과 진동이 한 번, 다 말하면 조용해진다", async () => {
    await mount(<HomeToday model={model()} variant="home" resolveRoute={testRoute} speak />);
    expect(shown()).toEqual(["", ""]);
    expect(spoken(), "읽어 주는 글은 처음부터 다 있다").toEqual([
      "민지 님, 오늘은 하나만 정하면 돼요.",
      "웨딩홀 투어 날짜 잡기부터 해요.",
    ]);

    await wait(899);
    expect(made("amora-orb-ripple"), "들어오자마자 말했다").toHaveLength(0);
    await wait(1);
    expect(mood()).toBe("speaking");
    expect(made("amora-orb-ripple")).toHaveLength(1);
    expect(made("amora-orb-ripple")[0].keyframes).toEqual([
      { transform: "scale(1)", opacity: amoraOrb.voice.ripple.opacityFrom * chat.rippleStrength },
      { transform: `scale(${1 + (amoraOrb.voice.ripple.scaleTo - 1) * chat.rippleStrength})`, opacity: 0 },
    ]);
    expect(vibrate).toHaveBeenCalledTimes(1);

    await wait(200);
    expect(shown()[0]?.length).toBeGreaterThan(0);
    expect(shown()[1]).toBe("");

    await wait(10_000);
    expect(shown()).toEqual(["민지 님, 오늘은 하나만 정하면 돼요.", "웨딩홀 투어 날짜 잡기부터 해요."]);
    expect(made("amora-orb-ripple"), "줄마다 한 번").toHaveLength(2);
    expect(vibrate).toHaveBeenCalledTimes(2);
    expect(made("amora-orb-body").length, "글자가 나오는 동안 숨을 쉰다").toBeGreaterThan(0);
    expect(mood()).toBe("calm");
  });

  it("한 줄 안에서 문장이 바뀌면 그 문장도 물결과 진동으로 시작한다", async () => {
    const twoSentences = model({ decisions: [{ ...DECISIONS[0], title: "견적 비교. 계약" }] });
    expect(twoSentences.lines[1]).toBe("견적 비교. 계약부터 해요.");
    await mount(<HomeToday model={twoSentences} variant="home" resolveRoute={testRoute} speak />);
    await wait(20_000);
    expect(shown()[1]).toBe("견적 비교. 계약부터 해요.");
    expect(made("amora-orb-ripple")).toHaveLength(3);
    expect(vibrate).toHaveBeenCalledTimes(3);
  });

  it("움직임 줄이기 설정이면 글을 한 번에 보이고 회전·물결 없이 빛만 한 번 바꾼다", async () => {
    reduce = true;
    await mount(<HomeToday model={model()} variant="home" resolveRoute={testRoute} speak />);
    expect(shown()).toEqual(["민지 님, 오늘은 하나만 정하면 돼요.", "웨딩홀 투어 날짜 잡기부터 해요."]);
    await wait(10_000);
    expect(made("amora-orb-ripple")).toHaveLength(0);
    expect(made("amora-orb-body")).toHaveLength(0);
    expect(made("amora-orb-halo")).toHaveLength(1);
    expect(mood()).toBe("calm");
  });

  it("화면을 떠나면 말을 멈춘다(남은 물결이 나오지 않고 휴대폰도 더 떨지 않는다)", async () => {
    await mount(<HomeToday model={model()} variant="home" resolveRoute={testRoute} speak />);
    await wait(1000);
    expect(vibrate).toHaveBeenCalledTimes(1);
    await act(async () => root.unmount());
    root = createRoot(container);
    const before = animations.length;
    await wait(10_000);
    expect(animations.length).toBe(before);
    expect(vibrate, "떠난 화면이 다음 줄을 말하며 떨었다").toHaveBeenCalledTimes(1);
  });

  it("정말 말을 시작한 때(0.9초 뒤) 시작을 한 번 알린다. 그 전에 떠나면 알리지 않는다", async () => {
    const onStart = vi.fn();
    await mount(<HomeToday model={model()} variant="home" resolveRoute={testRoute} speak onSpeakStart={onStart} />);
    await wait(899);
    expect(onStart).not.toHaveBeenCalled();
    await wait(1);
    expect(onStart).toHaveBeenCalledTimes(1);
    await wait(10_000);
    expect(onStart, "줄마다·문장마다 다시 알렸다").toHaveBeenCalledTimes(1);

    await act(async () => root.unmount());
    root = createRoot(container);
    const early = vi.fn();
    await mount(<HomeToday model={model()} variant="home" resolveRoute={testRoute} speak onSpeakStart={early} />);
    await wait(500);
    await act(async () => root.unmount());
    root = createRoot(container);
    await wait(10_000);
    expect(early, "말하기 전에 떠났는데 말한 날로 쳤다").not.toHaveBeenCalled();
  });

  it("숨은 칸(다른 탭) 안이면 말하지 않고 글만 보이며 시작을 알리지 않는다", async () => {
    const onStart = vi.fn();
    await mount(
      <div hidden>
        <HomeToday model={model()} variant="web" resolveRoute={testRoute} speak onSpeakStart={onStart} />
      </div>,
    );
    await wait(10_000);
    expect(onStart).not.toHaveBeenCalled();
    expect(made("amora-orb-ripple")).toHaveLength(0);
    expect(vibrate).not.toHaveBeenCalled();
    expect(shown()).toEqual(["민지 님, 오늘은 하나만 정하면 돼요.", "웨딩홀 투어 날짜 잡기부터 해요."]);
  });

  it("말을 시작한 뒤 부르는 쪽이 말하기를 내려도(다시 그려도) 하던 말은 끝까지 한다", async () => {
    await mount(<HomeToday model={model()} variant="home" resolveRoute={testRoute} speak />);
    await wait(1000);
    await mount(<HomeToday model={model()} variant="home" resolveRoute={testRoute} speak={false} />);
    await wait(10_000);
    expect(shown()).toEqual(["민지 님, 오늘은 하나만 정하면 돼요.", "웨딩홀 투어 날짜 잡기부터 해요."]);
    expect(made("amora-orb-ripple"), "둘째 줄도 말했다").toHaveLength(2);
  });

  it("넓은 화면의 오늘 칸은 대화 칸의 큰 구슬과 겹치지 않게 작은 구슬(36)을 쓴다", async () => {
    await mount(<HomeToday model={model()} variant="web" resolveRoute={testRoute} speak={false} />);
    expect(container.querySelector("svg.amora-orb")?.getAttribute("width")).toBe("36");
  });
});
