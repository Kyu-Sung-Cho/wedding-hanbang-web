"use client";

import { useEffect, useId, useImperativeHandle, useRef, type CSSProperties, type Ref } from "react";
import { amoraOrb, type AmoraOrbMood } from "@hanbang/design-tokens";

/**
 * 말하는 오브의 손잡이(2026-12-03 구슬 시안, 파운더 "시안대로 시작"). 말을 그리는 쪽(랜딩 첫 만남, 아모라 대화의
 * `LiveChatOrb`)이 글자를 내보낼 때 부른다. 움직임은 크기(transform)와 투명도만 쓴다.
 */
export type AmoraOrbVoice = {
  /** 글자가 나올 때 몸이 살짝 커졌다 돌아온다. 움직임 줄이기 설정이면 몸은 그대로 두고 빛만 한 번 밝아진다. */
  pulse: (strength?: number) => void;
  /**
   * 문장을 시작할 때 물결이 한 번 퍼진다. `strength`(0~1, 기본 1)만큼 짙기와 퍼지는 폭을 줄인다(대화는 랜딩보다 작게,
   * `amoraOrb.voice.chat`). 움직임 줄이기 설정이면 하지 않는다.
   */
  ripple: (strength?: number) => void;
};

type AmoraOrbProps = {
  /** 가로세로 픽셀. 아티팩트는 150·110·64·44·40·36·32 를 쓴다. */
  size?: number;
  /** `working` 이면 더 빨리 돈다. `speaking` 은 그 사이다. `happy` 는 모양이 `calm` 과 같다(아티팩트 그대로). */
  mood?: AmoraOrbMood;
  /** 옆에 아모라 이름이 이미 적혀 있으면 읽어 주는 이름을 두 번 말하지 않게 숨긴다. */
  decorative?: boolean;
  className?: string;
  /**
   * 말하는 오브. 넘기면 기분이 바뀔 때 돌던 자리에서 빠르기만 바꾸고(회전 길이를 바꾸면 각도가 튄다), `pulse`·`ripple`
   * 을 부를 수 있다. 안 넘기면 지금까지처럼 기분마다 정한 길이로 돈다.
   */
  voiceRef?: Ref<AmoraOrbVoice | null>;
};

type OrbEllipse = {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  gradient: string;
  opacity?: number;
  rotate?: number;
};

type OrbSeconds = { a: number; b: number; c: number; halo: number };

const LAYER_KEYS = ["a", "b", "c"] as const;
const SVG_NS = "http://www.w3.org/2000/svg";
const EASE_OUT = `cubic-bezier(${amoraOrb.voice.easeOut.join(",")})`;
/** 물결이 쌓이지 않게 한 번에 셋까지만 둔다(문장이 아주 빨리 이어져도). */
const MAX_RIPPLES = 3;

function secondsFor(mood: AmoraOrbMood): OrbSeconds {
  if (mood === "working") return amoraOrb.busySeconds;
  if (mood === "speaking") return amoraOrb.speakingSeconds;
  return amoraOrb.calmSeconds;
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined"
    && typeof window.matchMedia === "function"
    && window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/**
 * 말하는 오브의 빠르기. CSS 회전은 차분할 때 길이로 두고, 돌고 있는 애니메이션의 재생 빠르기만 바꾼다. 움직임 줄이기
 * 설정이면 회전이 없어(globals.css) 바꿀 것도 없다.
 */
function applyVoiceRates(svg: SVGSVGElement | null, mood: AmoraOrbMood) {
  if (!svg || typeof svg.getAnimations !== "function") return;
  const target = secondsFor(mood);
  for (const animation of svg.getAnimations({ subtree: true })) {
    const effect = animation.effect as KeyframeEffect | null;
    const element = effect && "target" in effect ? effect.target : null;
    if (!element) continue;
    const key = element.classList.contains("amora-orb-halo")
      ? "halo"
      : LAYER_KEYS.find((layer) => element.classList.contains(`amora-orb-${layer}`));
    if (!key) continue;
    const rate = amoraOrb.calmSeconds[key] / target[key];
    if (typeof animation.updatePlaybackRate === "function") animation.updatePlaybackRate(rate);
    else animation.playbackRate = rate;
  }
}

/**
 * 아모라 오브 — 청첩장 디자인(2026-11-17)의 아모라 모습.
 *
 * 모양과 빠르기는 `@hanbang/design-tokens` 의 `amoraOrb` 에서 읽는다(네이티브와 같은 값).
 * 한 화면에 여러 개가 있어도 그라데이션 이름이 겹치지 않게 `useId` 로 이름을 나눈다.
 * 움직임은 `globals.css` 의 `amora-orb-*` 규칙이 맡고, 움직임 줄이기 설정이면 멈춘다.
 * 말하는 오브(`voiceRef`)의 숨(`pulse`)과 물결(`ripple`)은 이 파일이 Web Animations 로 한 번씩 낸다.
 */
export default function AmoraOrb({ size = 200, mood = "calm", decorative = false, className, voiceRef }: AmoraOrbProps) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const ref = (name: string) => `amora-orb-${uid}-${name}`;
  const voice = voiceRef !== undefined;
  const working = mood === "working";
  // 말하는 오브는 차분할 때 길이로 돌고 빠르기는 아래 효과가 바꾼다.
  const seconds = voice ? amoraOrb.calmSeconds : secondsFor(mood);
  const label = working ? amoraOrb.labels.working : amoraOrb.labels.calm;
  const timing = {
    "--amora-orb-a": `${seconds.a}s`,
    "--amora-orb-b": `${seconds.b}s`,
    "--amora-orb-c": `${seconds.c}s`,
    "--amora-orb-halo": `${seconds.halo}s`,
  } as CSSProperties;
  const { center: c } = amoraOrb;

  const svgRef = useRef<SVGSVGElement>(null);
  const haloRef = useRef<SVGCircleElement>(null);
  const bodyRef = useRef<SVGGElement>(null);
  const ripplesRef = useRef<SVGGElement>(null);
  const lastPulse = useRef(Number.NEGATIVE_INFINITY);

  useEffect(() => {
    if (!voice) return;
    applyVoiceRates(svgRef.current, mood);
    if (typeof window.matchMedia !== "function") return;
    // 움직임 줄이기를 껐다 켜면 회전이 새로 시작된다. 그때 지금 기분의 빠르기를 다시 건다.
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const reapply = () => applyVoiceRates(svgRef.current, mood);
    query.addEventListener?.("change", reapply);
    return () => query.removeEventListener?.("change", reapply);
  }, [voice, mood]);

  useImperativeHandle(
    voiceRef,
    () => ({
      pulse(strength = 1) {
        const now = typeof performance === "undefined" ? Date.now() : performance.now();
        if (now - lastPulse.current < amoraOrb.voice.pulse.minGapMs) return;
        lastPulse.current = now;
        if (prefersReducedMotion()) {
          const halo = haloRef.current;
          if (!halo || typeof halo.animate !== "function") return;
          const { opacityFrom, durationMs } = amoraOrb.voice.glow;
          halo.animate([{ opacity: opacityFrom }, { opacity: 1 }, { opacity: opacityFrom }], {
            duration: durationMs,
            easing: "ease-in-out",
          });
          return;
        }
        const body = bodyRef.current;
        if (!body || typeof body.animate !== "function") return;
        const { scaleStep, durationMs } = amoraOrb.voice.pulse;
        const peak = 1 + scaleStep * Math.min(2, Math.max(0, strength));
        body.animate(
          [{ transform: "scale(1)" }, { transform: `scale(${peak.toFixed(3)})` }, { transform: "scale(1)" }],
          { duration: durationMs, easing: EASE_OUT },
        );
      },
      ripple(strength = 1) {
        const layer = ripplesRef.current;
        if (!layer || prefersReducedMotion() || layer.childElementCount >= MAX_RIPPLES) return;
        const circle = document.createElementNS(SVG_NS, "circle");
        if (typeof circle.animate !== "function") return;
        const { r, color, width, opacityFrom, scaleTo, durationMs } = amoraOrb.voice.ripple;
        // 세기만큼 짙기와 퍼지는 폭을 줄인다. 세기 1 이면 토큰 값 그대로다(랜딩).
        const amount = Math.min(1, Math.max(0, strength));
        const from = Number((opacityFrom * amount).toFixed(3));
        const to = Number((1 + (scaleTo - 1) * amount).toFixed(3));
        circle.setAttribute("class", "amora-orb-ripple");
        circle.setAttribute("cx", String(c));
        circle.setAttribute("cy", String(c));
        circle.setAttribute("r", String(r));
        circle.setAttribute("fill", "none");
        circle.setAttribute("stroke", color);
        circle.setAttribute("stroke-width", String(width));
        circle.setAttribute("opacity", "0");
        layer.appendChild(circle);
        const animation = circle.animate(
          [
            { transform: "scale(1)", opacity: from },
            { transform: `scale(${to})`, opacity: 0 },
          ],
          { duration: durationMs, easing: EASE_OUT, fill: "forwards" },
        );
        const remove = () => circle.remove();
        animation.onfinish = remove;
        animation.oncancel = remove;
      },
    }),
    [c],
  );

  return (
    <svg
      ref={svgRef}
      width={size}
      height={size}
      viewBox={amoraOrb.viewBox}
      role={decorative ? undefined : "img"}
      aria-label={decorative ? undefined : label}
      aria-hidden={decorative ? true : undefined}
      focusable="false"
      data-amora-orb={mood}
      className={["amora-orb", className].filter(Boolean).join(" ")}
      style={{ overflow: "visible", flex: "none", ...timing }}
    >
      <defs>
        <clipPath id={ref("clip")}>
          <circle cx={c} cy={c} r={amoraOrb.clipRadius} />
        </clipPath>
        {Object.entries(amoraOrb.gradients).map(([name, gradient]) => (
          <radialGradient key={name} id={ref(name)} cx={gradient.cx} cy={gradient.cy} r={gradient.r}>
            {gradient.stops.map(([offset, color, opacity]) => (
              <stop key={offset} offset={offset} stopColor={color} stopOpacity={opacity} />
            ))}
          </radialGradient>
        ))}
      </defs>
      {/* 말하는 오브의 물결 자리. 빛과 몸 뒤에서 퍼진다. */}
      {voice ? <g ref={ripplesRef} className="amora-orb-ripples" /> : null}
      <circle
        ref={haloRef}
        className="amora-orb-halo"
        cx={c}
        cy={c}
        r={amoraOrb.halo.r}
        fill={`url(#${ref(amoraOrb.halo.gradient)})`}
      />
      <g ref={bodyRef} className="amora-orb-body">
        <g clipPath={`url(#${ref("clip")})`}>
          <rect x="0" y="0" width="200" height="200" fill={`url(#${ref("base")})`} />
          {amoraOrb.layers.map((layer) => (
            <g key={layer.id} className={`amora-orb-layer amora-orb-${layer.id}`}>
              {(layer.ellipses as readonly OrbEllipse[]).map((ellipse) => (
                <ellipse
                  key={`${ellipse.cx}-${ellipse.cy}`}
                  cx={ellipse.cx}
                  cy={ellipse.cy}
                  rx={ellipse.rx}
                  ry={ellipse.ry}
                  fill={`url(#${ref(ellipse.gradient)})`}
                  opacity={ellipse.opacity}
                  transform={ellipse.rotate === undefined ? undefined : `rotate(${ellipse.rotate} ${c} ${c})`}
                />
              ))}
            </g>
          ))}
        </g>
        <circle cx={c} cy={c} r={amoraOrb.rim.r} fill={`url(#${ref(amoraOrb.rim.gradient)})`} />
        <circle
          cx={c}
          cy={c}
          r={amoraOrb.outline.r}
          fill="none"
          stroke={amoraOrb.outline.color}
          strokeOpacity={amoraOrb.outline.opacity}
          strokeWidth={amoraOrb.outline.width}
        />
      </g>
    </svg>
  );
}
