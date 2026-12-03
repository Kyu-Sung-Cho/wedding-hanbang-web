import { act, createRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { amoraOrb } from "@hanbang/design-tokens";

import AmoraOrb, { type AmoraOrbVoice } from "./AmoraOrb";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/**
 * 말하는 오브(2026-12-03 구슬 시안, 파운더 "시안대로 시작"). 움직임은 크기와 투명도만 쓰고, 움직임 줄이기 설정이면
 * 회전·물결 없이 빛만 바뀐다. jsdom 에는 Web Animations 가 없어 `animate`·`getAnimations` 를 가짜로 둔다.
 */

type FakeAnimation = {
  keyframes: Keyframe[];
  options: KeyframeAnimationOptions;
  target: Element;
  onfinish: (() => void) | null;
  oncancel: (() => void) | null;
};

let container: HTMLDivElement;
let root: Root;
let reduce = false;
const animations: FakeAnimation[] = [];

beforeEach(() => {
  animations.length = 0;
  reduce = false;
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
    value(this: Element, keyframes: Keyframe[], options: KeyframeAnimationOptions) {
      const animation: FakeAnimation = { keyframes, options, target: this, onfinish: null, oncancel: null };
      animations.push(animation);
      return animation;
    },
  });
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  Reflect.deleteProperty(Element.prototype, "animate");
  Reflect.deleteProperty(Element.prototype, "getAnimations");
  Reflect.deleteProperty(window, "matchMedia");
  vi.restoreAllMocks();
});

const svg = () => container.querySelector<SVGSVGElement>("svg.amora-orb");
const cssSeconds = () => ["a", "b", "c", "halo"].map((key) => svg()?.style.getPropertyValue(`--amora-orb-${key}`));

describe("말하지 않는 오브(지금까지의 모든 자리)", () => {
  it("기분마다 정한 길이로 돌고, 물결 자리를 만들지 않는다", async () => {
    await act(async () => root.render(<AmoraOrb size={64} mood="calm" />));
    expect(cssSeconds()).toEqual(["14s", "19s", "26s", "5s"]);
    expect(svg()?.querySelector(".amora-orb-ripples")).toBeNull();
    expect(svg()?.getAttribute("aria-label")).toBe(amoraOrb.labels.calm);

    await act(async () => root.render(<AmoraOrb size={64} mood="working" />));
    expect(cssSeconds()).toEqual(["3.6s", "5s", "6.5s", "1.5s"]);
    expect(svg()?.getAttribute("aria-label")).toBe(amoraOrb.labels.working);

    await act(async () => root.render(<AmoraOrb size={64} mood="speaking" />));
    expect(cssSeconds()).toEqual(["7.8s", "10.6s", "14.4s", "2.9s"]);
    // 말하는 중이라는 새 이름은 만들지 않는다(읽어 주는 이름은 차분할 때와 같다).
    expect(svg()?.getAttribute("aria-label")).toBe(amoraOrb.labels.calm);
  });

  it("몸(안의 무리·테두리)은 한 묶음이고 빛은 그 밖에 있다", async () => {
    await act(async () => root.render(<AmoraOrb size={150} decorative />));
    const body = svg()?.querySelector(".amora-orb-body");
    expect(body?.querySelectorAll(".amora-orb-layer")).toHaveLength(3);
    expect(body?.querySelector(".amora-orb-halo")).toBeNull();
    expect(svg()?.querySelector(".amora-orb-halo")).not.toBeNull();
  });
});

describe("말하는 오브(voiceRef)", () => {
  async function mountVoice(mood: "calm" | "speaking" | "working" = "calm") {
    const voice = createRef<AmoraOrbVoice>();
    await act(async () => root.render(<AmoraOrb size={150} mood={mood} decorative voiceRef={voice} />));
    return voice;
  }

  it("회전 길이는 차분할 때로 두고, 기분이 바뀌면 돌던 자리에서 빠르기만 바꾼다", async () => {
    const rates = new Map<string, number>();
    Object.defineProperty(Element.prototype, "getAnimations", {
      configurable: true,
      value(this: Element) {
        return [...this.querySelectorAll(".amora-orb-layer, .amora-orb-halo")].map((target) => ({
          effect: { target },
          updatePlaybackRate: (rate: number) => {
            rates.set([...target.classList].find((name) => /^amora-orb-(?:[abc]|halo)$/u.test(name)) ?? "?", rate);
          },
        }));
      },
    });
    await mountVoice("calm");
    expect(svg()?.querySelector(".amora-orb-ripples")).not.toBeNull();
    expect(rates.get("amora-orb-a")).toBe(1);

    await act(async () => root.render(<AmoraOrb size={150} mood="speaking" decorative voiceRef={createRef()} />));
    expect(cssSeconds(), "말하는 오브가 회전 길이를 바꿨다(각도가 튄다)").toEqual(["14s", "19s", "26s", "5s"]);
    expect(rates.get("amora-orb-a")).toBeCloseTo(14 / 7.8, 5);
    expect(rates.get("amora-orb-c")).toBeCloseTo(26 / 14.4, 5);
    expect(rates.get("amora-orb-halo")).toBeCloseTo(5 / 2.9, 5);

    await act(async () => root.render(<AmoraOrb size={150} mood="working" decorative voiceRef={createRef()} />));
    expect(rates.get("amora-orb-b")).toBeCloseTo(19 / 5, 5);
    expect(rates.get("amora-orb-halo")).toBeCloseTo(5 / 1.5, 5);
  });

  it("숨: 몸만 살짝 커졌다 돌아오고, 너무 잦으면 건너뛴다", async () => {
    const voice = await mountVoice("speaking");
    await act(async () => voice.current?.pulse(1));
    expect(animations).toHaveLength(1);
    const [pulse] = animations;
    expect(pulse.target.classList.contains("amora-orb-body")).toBe(true);
    expect(pulse.keyframes.map((frame) => frame.transform)).toEqual(["scale(1)", "scale(1.030)", "scale(1)"]);
    expect(Object.keys(pulse.keyframes[1]), "크기 밖의 것을 움직인다").toEqual(["transform"]);
    expect(pulse.options).toMatchObject({ duration: amoraOrb.voice.pulse.durationMs, easing: "cubic-bezier(0.23,1,0.32,1)" });

    await act(async () => voice.current?.pulse(1));
    expect(animations, "110ms 안의 두 번째 숨을 건너뛰지 않았다").toHaveLength(1);
  });

  it("물결: 문장마다 하나가 퍼지고 끝나면 사라지며, 한 번에 셋을 넘지 않는다", async () => {
    const voice = await mountVoice("speaking");
    await act(async () => voice.current?.ripple());
    const ripples = () => [...(svg()?.querySelectorAll(".amora-orb-ripples circle") ?? [])];
    expect(ripples()).toHaveLength(1);
    const circle = ripples()[0];
    expect(circle.getAttribute("r")).toBe(String(amoraOrb.voice.ripple.r));
    expect(circle.getAttribute("stroke")).toBe(amoraOrb.voice.ripple.color);
    expect(circle.getAttribute("fill")).toBe("none");
    const [wave] = animations;
    expect(wave.keyframes).toEqual([
      { transform: "scale(1)", opacity: amoraOrb.voice.ripple.opacityFrom },
      { transform: `scale(${amoraOrb.voice.ripple.scaleTo})`, opacity: 0 },
    ]);
    expect(wave.options).toMatchObject({ duration: amoraOrb.voice.ripple.durationMs, fill: "forwards" });
    wave.onfinish?.();
    expect(ripples()).toHaveLength(0);

    for (let i = 0; i < 5; i += 1) await act(async () => voice.current?.ripple());
    expect(ripples()).toHaveLength(3);
  });

  it("물결 세기: 아모라 대화(세기 0.6)는 랜딩보다 옅고 덜 퍼지고, 1 을 넘겨도 랜딩보다 크지 않다", async () => {
    const voice = await mountVoice("speaking");
    await act(async () => voice.current?.ripple(amoraOrb.voice.chat.rippleStrength));
    expect(animations[0].keyframes).toEqual([
      { transform: "scale(1)", opacity: 0.3 },
      { transform: "scale(1.204)", opacity: 0 },
    ]);

    await act(async () => voice.current?.ripple(5));
    expect(animations[1].keyframes).toEqual([
      { transform: "scale(1)", opacity: amoraOrb.voice.ripple.opacityFrom },
      { transform: `scale(${amoraOrb.voice.ripple.scaleTo})`, opacity: 0 },
    ]);
  });

  it("움직임 줄이기면 몸·물결은 그대로 두고 빛만 한 번 밝아진다", async () => {
    reduce = true;
    const voice = await mountVoice("speaking");
    await act(async () => {
      voice.current?.ripple();
      voice.current?.pulse(1);
    });
    expect(svg()?.querySelectorAll(".amora-orb-ripples circle")).toHaveLength(0);
    expect(animations).toHaveLength(1);
    const [glow] = animations;
    expect(glow.target.classList.contains("amora-orb-halo")).toBe(true);
    expect(glow.keyframes).toEqual([
      { opacity: amoraOrb.voice.glow.opacityFrom },
      { opacity: 1 },
      { opacity: amoraOrb.voice.glow.opacityFrom },
    ]);
  });

  it("Web Animations 가 없는 브라우저에서는 조용히 아무것도 하지 않는다", async () => {
    Reflect.deleteProperty(Element.prototype, "animate");
    const voice = await mountVoice("speaking");
    expect(() => {
      voice.current?.pulse(1);
      voice.current?.ripple();
    }).not.toThrow();
    expect(svg()?.querySelectorAll(".amora-orb-ripples circle")).toHaveLength(0);
  });
});
