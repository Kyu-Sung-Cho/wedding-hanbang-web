import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { amoraOrb } from "@hanbang/design-tokens";

import { useChatStore } from "@/stores/chatStore";

import LiveChatOrb from "../LiveChatOrb";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/**
 * 아모라 대화의 말하는 오브(2026-12-03 구슬 시안 ②, 파운더 "시안대로 시작"·"계속 이어서해주줘"). 대화 저장소는 실제와
 * 같은 이름의 두 값(`isStreaming`·`streamingContent`)만 둔 작은 저장소로 갈아 끼우고, jsdom 에 없는 Web Animations 는
 * 가짜로 둔다. 문장을 나누는 규칙은 `orbVoice.test.ts`, 오브의 숨·물결 모양은 `AmoraOrb.test.tsx` 가 본다.
 */

vi.mock("@/stores/chatStore", async () => {
  const { create } = await import("zustand");
  return { useChatStore: create(() => ({ isStreaming: false, streamingContent: "" })) };
});

type FakeAnimation = {
  keyframes: Keyframe[];
  target: Element;
  onfinish: (() => void) | null;
  oncancel: (() => void) | null;
};

const { chat, pulse } = amoraOrb.voice;
let container: HTMLDivElement;
let root: Root;
let reduce = false;
const animations: FakeAnimation[] = [];
const vibrate = vi.fn<(pattern: number) => boolean>(() => true);

beforeEach(() => {
  vi.useFakeTimers();
  animations.length = 0;
  reduce = false;
  vibrate.mockClear();
  useChatStore.setState({ isStreaming: false, streamingContent: "" });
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
  Reflect.deleteProperty(Element.prototype, "animate");
  Reflect.deleteProperty(window, "matchMedia");
  Reflect.deleteProperty(navigator, "vibrate");
  Reflect.deleteProperty(navigator, "userActivation");
});

const mood = () => container.querySelector("svg.amora-orb")?.getAttribute("data-amora-orb");
/** 오브가 낸 움직임 가운데 이 이름이 붙은 것(물결 `amora-orb-ripple`, 숨 `amora-orb-body`, 빛 `amora-orb-halo`). */
const made = (name: string) => animations.filter((animation) => animation.target.classList.contains(name));
const peakScale = (animation: FakeAnimation) =>
  Number(/scale\(([\d.]+)\)/u.exec(String(animation.keyframes[1]?.transform))?.[1]);

async function mount() {
  await act(async () => root.render(<LiveChatOrb size={64} />));
}

/** 대화 저장소의 스트림 상태를 바꾼다. 서버의 글 조각·글 비우기(도구 쓰기)·마무리가 이렇게 바꾼다. */
async function stream(content: string, streaming = true) {
  await act(async () => {
    useChatStore.setState({ isStreaming: streaming, streamingContent: content });
  });
}

async function wait(ms: number) {
  await act(async () => {
    vi.advanceTimersByTime(ms);
  });
}

describe("아모라 대화의 말하는 오브", () => {
  it("생각할 때 빨리 돌고, 글자가 오는 동안 말하고, 글자가 멎으면 저장을 기다리지 않고 바로 조용해진다", async () => {
    await mount();
    expect(mood()).toBe("calm");

    await stream("");
    expect(mood(), "답을 기다리는 동안").toBe("working");

    await stream("안녕하세요");
    expect(mood()).toBe("speaking");

    await wait(chat.quietAfterMs - 1);
    expect(mood()).toBe("speaking");
    await wait(1);
    expect(mood(), "글자가 멎었는데 저장·마무리가 끝나기를 기다렸다").toBe("calm");

    await stream("안녕하세요. 반가워요");
    expect(mood(), "글자가 다시 오면 다시 말한다").toBe("speaking");

    await stream("");
    expect(mood(), "도구를 쓰느라 글을 비웠을 때").toBe("working");

    await stream("", false);
    expect(mood()).toBe("calm");
  });

  it("문장을 시작할 때 물결과 진동이 한 번, 글자가 늘 때는 숨이고, 랜딩보다 작고 드물다", async () => {
    await mount();
    await stream("");
    await stream("안");
    expect(made("amora-orb-ripple")).toHaveLength(1);
    expect(made("amora-orb-ripple")[0].keyframes, "물결이 랜딩만큼 짙고 넓다").toEqual([
      { transform: "scale(1)", opacity: 0.3 },
      { transform: "scale(1.204)", opacity: 0 },
    ]);
    expect(vibrate).toHaveBeenCalledTimes(1);
    expect(made("amora-orb-body"), "문장을 시작한 글자에서 숨까지 겹쳐 쉬었다").toHaveLength(0);

    await wait(chat.pulseGapMs);
    await stream("안녕하");
    expect(made("amora-orb-body")).toHaveLength(1);
    expect(peakScale(made("amora-orb-body")[0])).toBeCloseTo(1 + pulse.scaleStep * chat.pulseStrength, 5);

    await wait(chat.pulseGapMs - 1);
    await stream("안녕하세");
    expect(made("amora-orb-body"), "0.24초 안에 숨을 또 쉬었다").toHaveLength(1);

    await stream("안녕하세요. 반");
    expect(made("amora-orb-ripple"), "1초 안에 물결을 또 냈다").toHaveLength(1);
    expect(vibrate, "1초 안에 또 떨었다").toHaveBeenCalledTimes(1);

    await wait(chat.sentenceGapMs);
    await stream("안녕하세요. 반가워요. 오");
    expect(made("amora-orb-ripple")).toHaveLength(2);
    expect(vibrate).toHaveBeenCalledTimes(2);
  });

  it("도구를 쓰고 돌아와 새 글을 시작하면 다시 물결이 인다", async () => {
    await mount();
    await stream("찾아볼게요.");
    await stream("");
    await wait(chat.sentenceGapMs);
    await stream("다시 정리해 볼게요");
    expect(made("amora-orb-ripple")).toHaveLength(2);
    expect(vibrate).toHaveBeenCalledTimes(2);
  });

  it("움직임 줄이기 설정이면 물결·숨 없이 문장이 시작될 때 빛만 한 번 바뀐다", async () => {
    reduce = true;
    await mount();
    await stream("안");
    expect(made("amora-orb-halo")).toHaveLength(1);
    expect(made("amora-orb-ripple")).toHaveLength(0);
    expect(made("amora-orb-body")).toHaveLength(0);
    // 진동은 움직임이 아니라 랜딩처럼 그대로 둔다.
    expect(vibrate).toHaveBeenCalledTimes(1);

    await wait(chat.pulseGapMs);
    await stream("안녕하세요");
    expect(made("amora-orb-halo"), "글자마다 빛을 바꿨다").toHaveLength(1);
    expect(made("amora-orb-body")).toHaveLength(0);
  });

  it("처음 누르기 전(자동으로 나오는 첫 인사)에는 물결만 일고 떨지 않는다", async () => {
    Object.defineProperty(navigator, "userActivation", { configurable: true, value: { hasBeenActive: false } });
    await mount();
    await stream("안녕하세요");
    expect(made("amora-orb-ripple")).toHaveLength(1);
    expect(vibrate).not.toHaveBeenCalled();
  });
});
