import { useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from "react";
import { AccessibilityInfo, Animated, Easing, Platform, StyleSheet, View } from "react-native";
import Svg, { Circle, ClipPath, Defs, Ellipse, G, RadialGradient, Rect, Stop } from "react-native-svg";
import { amoraOrb, type AmoraOrbMood } from "@hanbang/design-tokens";

/**
 * 말하는 오브의 손잡이(2026-12-03 구슬 시안, 2026-12-04 파운더 "앱 시작"). 웹 `AmoraOrb` 의 `AmoraOrbVoice` 와 같은 뜻이다.
 * 말을 그리는 쪽(아모라 대화 머리, 홈의 오늘)이 글자를 내보낼 때 부른다. 움직임은 크기(transform)와 투명도만 쓴다.
 */
export type AmoraOrbVoice = {
  /** 글자가 나올 때 몸이 살짝 커졌다 돌아온다. 움직임 줄이기 설정이면 몸은 그대로 두고 빛만 한 번 바뀐다. */
  pulse: (strength?: number) => void;
  /**
   * 문장을 시작할 때 물결이 한 번 퍼진다. `strength`(0~1, 기본 1)만큼 짙기와 퍼지는 폭을 줄인다(대화는 작게,
   * `amoraOrb.voice.chat`). 움직임 줄이기 설정이면 하지 않는다.
   */
  ripple: (strength?: number) => void;
};

type AmoraOrbProps = {
  /** 가로세로 크기. 아티팩트는 150·110·64·44·40·36·32 를 쓴다. */
  size?: number;
  /** `working` 이면 더 빨리 돈다. `speaking` 은 그 사이다. `happy` 는 모양이 `calm` 과 같다(아티팩트 그대로). */
  mood?: AmoraOrbMood;
  /** 옆에 아모라 이름이 이미 있으면 읽어 주는 이름을 두 번 말하지 않게 숨긴다. */
  decorative?: boolean;
  /** 말하는 오브. 넘기면 `pulse`·`ripple` 을 부를 수 있고 물결 자리를 그린다. */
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

type GradientName = keyof typeof amoraOrb.gradients;

/** 도는 세 무리와 숨 쉬는 빛. 넷 다 한 바퀴(0~1)를 도는 값으로 움직인다. */
type Channel = "a" | "b" | "c" | "halo";
const CHANNELS: readonly Channel[] = ["a", "b", "c", "halo"];

const C = amoraOrb.center;
/** 물결이 쌓이지 않게 한 번에 셋까지만 둔다(문장이 아주 빨리 이어져도). 웹과 같다. */
const MAX_RIPPLES = 3;
const EASE_OUT = Easing.bezier(
  amoraOrb.voice.easeOut[0],
  amoraOrb.voice.easeOut[1],
  amoraOrb.voice.easeOut[2],
  amoraOrb.voice.easeOut[3],
);

function Gradients({ names, prefix }: { names: readonly GradientName[]; prefix: string }) {
  return (
    <>
      {names.map((name) => {
        const gradient = amoraOrb.gradients[name];
        return (
          <RadialGradient key={name} id={`${prefix}-${name}`} cx={gradient.cx} cy={gradient.cy} r={gradient.r}>
            {gradient.stops.map(([offset, color, opacity]) => (
              <Stop key={offset} offset={offset} stopColor={color} stopOpacity={opacity} />
            ))}
          </RadialGradient>
        );
      })}
    </>
  );
}

/** 움직임 줄이기 설정. 말하는 화면(대화 머리, 홈의 오늘)도 같은 값을 읽는다. 못 읽으면 움직임을 그대로 둔다. */
export function useReduceMotion(): boolean {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((value) => { if (alive) setReduce(value); })
      .catch(() => { /* 설정을 못 읽으면 움직임을 그대로 둔다 */ });
    const subscription = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduce);
    return () => { alive = false; subscription.remove(); };
  }, []);
  return reduce;
}

function secondsFor(mood: AmoraOrbMood) {
  if (mood === "working") return amoraOrb.busySeconds;
  if (mood === "speaking") return amoraOrb.speakingSeconds;
  return amoraOrb.calmSeconds;
}

/**
 * 차분할 때보다 1초에 더 도는 바퀴 수. 차분하면 0 이다. 오브는 차분할 때의 빠르기로 늘 돌고, 기분이 바뀌면 이 몫만 더하거나
 * 뺀다. 도는 길이를 바꿔 다시 시작하면 각도가 0 으로 돌아가거나(웹) 바퀴마다 튄다(폰 네이티브 반복).
 */
export function extraTurnsPerSecond(mood: AmoraOrbMood, channel: Channel): number {
  const extra = 1 / secondsFor(mood)[channel] - 1 / amoraOrb.calmSeconds[channel];
  return extra > 0 ? extra : 0;
}

/**
 * 폰에서는 네이티브 드라이버가 반복을 맡는다. 웹(react-native-web 0.21)에는 그 모듈이 없어 JS 로 대신 도는데,
 * `useNativeDriver: true` 인 채로 `Animated.loop` 에 넣으면 '네이티브 반복' 길로 빠져 반복 횟수를 버리고
 * 한 바퀴만 돌고 멈춘다(2026-11-17 앱 웹 내보내기에서 실측: 일하는 중 구슬이 4초 안에 섰다).
 * 웹에서만 꺼서 JS 반복 길로 보낸다. 폰은 그대로 네이티브 드라이버다.
 */
const USE_NATIVE_DRIVER = Platform.OS !== "web";

/** 차분할 때의 빠르기로 0 에서 1 까지 한 바퀴를 끝없이 돈다. 기분이 바뀌어도 다시 시작하지 않는다. */
function useBaseTurn(value: Animated.Value, seconds: number, enabled: boolean) {
  useEffect(() => {
    if (!enabled) {
      value.setValue(0);
      return undefined;
    }
    const loop = Animated.loop(
      Animated.timing(value, { toValue: 1, duration: seconds * 1000, easing: Easing.linear, useNativeDriver: USE_NATIVE_DRIVER }),
    );
    loop.start();
    return () => loop.stop();
  }, [value, seconds, enabled]);
}

/** 더 도는 몫 하나. `generation` 이 바뀌면 늦게 도착한 콜백은 아무것도 하지 않는다. */
type BoostDriver = { value: Animated.Value; generation: number; running: Animated.CompositeAnimation | null };

/**
 * 더 도는 몫의 빠르기를 바꾼다. 지금 자리(0~1)에서 멈추지 않고 이어서, 이번 바퀴는 남은 만큼만 새 빠르기로 마저 돌고
 * 1(= 한 바퀴, 보이는 모습은 0 과 같다)에서 0 으로 되돌린 뒤 끝없이 돈다. 0 이면 지금 자리에 멈춘다.
 */
function retuneBoost(driver: BoostDriver, turnsPerSecond: number) {
  driver.generation += 1;
  const generation = driver.generation;
  driver.running?.stop();
  driver.running = null;
  driver.value.stopAnimation((value) => {
    if (generation !== driver.generation) return;
    const at = value - Math.floor(value);
    if (at !== value) driver.value.setValue(at);
    if (turnsPerSecond <= 0) return;
    const period = 1000 / turnsPerSecond;
    const finishTurn = Animated.timing(driver.value, {
      toValue: 1,
      duration: Math.max(1, (1 - at) * period),
      easing: Easing.linear,
      useNativeDriver: USE_NATIVE_DRIVER,
    });
    driver.running = finishTurn;
    finishTurn.start(({ finished }) => {
      if (!finished || generation !== driver.generation) return;
      driver.value.setValue(0);
      const loop = Animated.loop(
        Animated.timing(driver.value, { toValue: 1, duration: period, easing: Easing.linear, useNativeDriver: USE_NATIVE_DRIVER }),
      );
      driver.running = loop;
      loop.start();
    });
  });
}

/** 한 숨에 찍는 점. 숨 위상(0~2바퀴)을 이 점들로 이어 숨 깊이로 바꾼다. */
const BREATH_STEPS = 16;
const BREATH_INPUT = Array.from({ length: BREATH_STEPS * 2 + 1 }, (_, index) => index / BREATH_STEPS);
/** 0 에서 들이쉬기 시작해 반 바퀴에 가장 크고 한 바퀴에 돌아온다. */
const BREATH_DEPTH = BREATH_INPUT.map((phase) => (1 - Math.cos(2 * Math.PI * phase)) / 2);

function breath(from: number, to: number): number[] {
  return BREATH_DEPTH.map((depth) => from + (to - from) * depth);
}

type RippleSlot = { progress: Animated.Value; spread: Animated.Value; alpha: Animated.Value; busy: boolean };

/**
 * 아모라 오브(네이티브) — 청첩장 디자인(2026-11-17)의 아모라 모습.
 *
 * 웹(`apps/web/src/components/ui/AmoraOrb.tsx`)과 같은 `amoraOrb` 값을 읽는다.
 * 네이티브에서는 SVG 묶음을 따로 돌릴 수 없어서, 무리마다 같은 원으로 잘린 SVG 를 한 장씩
 * 겹치고 그 장을 통째로 돌린다. 원은 돌려도 원이라 웹의 "원 안에서 도는 무리"와 같게 보인다.
 * 각 무리와 빛은 차분할 때의 빠르기로 늘 돌고, 일하거나 말할 때는 더 도는 몫(`extraTurnsPerSecond`)을 더한다.
 * 말하는 오브(`voiceRef`)의 숨(`pulse`)과 물결(`ripple`)은 크기와 투명도로 한 번씩 낸다.
 * 움직임 줄이기 설정이면 멈추고, 말할 때는 빛만 한 번 바뀐다.
 */
export default function AmoraOrb({ size = 200, mood = "calm", decorative = false, voiceRef }: AmoraOrbProps) {
  const reduceMotion = useReduceMotion();
  const animate = !reduceMotion;
  const label = mood === "working" ? amoraOrb.labels.working : amoraOrb.labels.calm;
  const voice = voiceRef !== undefined;

  const base = useRef({
    a: new Animated.Value(0),
    b: new Animated.Value(0),
    c: new Animated.Value(0),
    halo: new Animated.Value(0),
  }).current;
  const [boosts] = useState<Record<Channel, BoostDriver>>(() => ({
    a: { value: new Animated.Value(0), generation: 0, running: null },
    b: { value: new Animated.Value(0), generation: 0, running: null },
    c: { value: new Animated.Value(0), generation: 0, running: null },
    halo: { value: new Animated.Value(0), generation: 0, running: null },
  }));
  const [ripples] = useState<RippleSlot[]>(() =>
    Array.from({ length: MAX_RIPPLES }, () => ({
      progress: new Animated.Value(1),
      spread: new Animated.Value(0),
      alpha: new Animated.Value(0),
      busy: false,
    })),
  );
  const pulseProgress = useRef(new Animated.Value(1)).current;
  const pulseAmount = useRef(new Animated.Value(0)).current;
  const glow = useRef(new Animated.Value(1)).current;
  const lastPulse = useRef(Number.NEGATIVE_INFINITY);
  const reduceRef = useRef(reduceMotion);

  useEffect(() => {
    reduceRef.current = reduceMotion;
  }, [reduceMotion]);

  useBaseTurn(base.a, amoraOrb.calmSeconds.a, animate);
  useBaseTurn(base.b, amoraOrb.calmSeconds.b, animate);
  useBaseTurn(base.c, amoraOrb.calmSeconds.c, animate);
  useBaseTurn(base.halo, amoraOrb.calmSeconds.halo, animate);

  useEffect(() => {
    for (const channel of CHANNELS) retuneBoost(boosts[channel], animate ? extraTurnsPerSecond(mood, channel) : 0);
  }, [boosts, mood, animate]);

  // 떠날 때 아직 움직이는 것(더 도는 몫, 숨, 빛, 물결)을 모두 멈춘다.
  useEffect(() => () => {
    for (const channel of CHANNELS) {
      boosts[channel].generation += 1;
      boosts[channel].running?.stop();
    }
    pulseProgress.stopAnimation();
    glow.stopAnimation();
    for (const slot of ripples) slot.progress.stopAnimation();
  }, [boosts, glow, pulseProgress, ripples]);

  useImperativeHandle(
    voiceRef,
    () => ({
      pulse(strength = 1) {
        const now = Date.now();
        if (now - lastPulse.current < amoraOrb.voice.pulse.minGapMs) return;
        lastPulse.current = now;
        if (reduceRef.current) {
          // 몸은 그대로 두고 빛만 한 번 흐려졌다 돌아온다.
          const { opacityFrom, durationMs } = amoraOrb.voice.glow;
          glow.stopAnimation();
          Animated.sequence([
            Animated.timing(glow, { toValue: opacityFrom, duration: durationMs / 2, easing: Easing.inOut(Easing.ease), useNativeDriver: USE_NATIVE_DRIVER }),
            Animated.timing(glow, { toValue: 1, duration: durationMs / 2, easing: Easing.inOut(Easing.ease), useNativeDriver: USE_NATIVE_DRIVER }),
          ]).start();
          return;
        }
        const { scaleStep, durationMs } = amoraOrb.voice.pulse;
        pulseProgress.stopAnimation();
        pulseAmount.setValue(scaleStep * Math.min(2, Math.max(0, strength)));
        pulseProgress.setValue(0);
        Animated.timing(pulseProgress, { toValue: 1, duration: durationMs, easing: EASE_OUT, useNativeDriver: USE_NATIVE_DRIVER }).start();
      },
      ripple(strength = 1) {
        if (reduceRef.current) return;
        const slot = ripples.find((candidate) => !candidate.busy);
        if (!slot) return;
        const { scaleTo, opacityFrom, durationMs } = amoraOrb.voice.ripple;
        // 세기만큼 짙기와 퍼지는 폭을 줄인다. 세기 1 이면 토큰 값 그대로다.
        const amount = Math.min(1, Math.max(0, strength));
        slot.busy = true;
        slot.spread.setValue((scaleTo - 1) * amount);
        slot.alpha.setValue(opacityFrom * amount);
        slot.progress.setValue(0);
        Animated.timing(slot.progress, { toValue: 1, duration: durationMs, easing: EASE_OUT, useNativeDriver: USE_NATIVE_DRIVER })
          .start(() => {
            slot.busy = false;
          });
      },
    }),
    [glow, pulseAmount, pulseProgress, ripples],
  );

  const rotations = useMemo(() => {
    const turn = (channel: "a" | "b" | "c", direction: number) =>
      Animated.add(base[channel], boosts[channel].value).interpolate({
        inputRange: [0, 1],
        outputRange: ["0deg", `${360 * direction}deg`],
        extrapolate: "extend",
      });
    const direction = (id: string) => amoraOrb.layers.find((layer) => layer.id === id)?.direction ?? 1;
    return { a: turn("a", direction("a")), b: turn("b", direction("b")), c: turn("c", direction("c")) };
  }, [base, boosts]);

  const breathing = useMemo(() => {
    const phase = Animated.add(base.halo, boosts.halo.value);
    const { scaleFrom, scaleTo, opacityFrom, opacityTo } = amoraOrb.breathe;
    return {
      opacity: phase.interpolate({ inputRange: BREATH_INPUT, outputRange: breath(opacityFrom, opacityTo), extrapolate: "clamp" }),
      scale: phase.interpolate({ inputRange: BREATH_INPUT, outputRange: breath(scaleFrom, scaleTo), extrapolate: "clamp" }),
    };
  }, [base, boosts]);

  const bodyScale = useMemo(
    () => Animated.add(1, Animated.multiply(pulseAmount, pulseProgress.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, 1, 0] }))),
    [pulseAmount, pulseProgress],
  );

  const rippleStyles = useMemo(
    () => ripples.map((slot) => ({
      opacity: Animated.multiply(slot.alpha, Animated.subtract(1, slot.progress)),
      transform: [{ scale: Animated.add(1, Animated.multiply(slot.spread, slot.progress)) }],
    })),
    [ripples],
  );

  const haloStyle = animate
    ? { opacity: breathing.opacity, transform: [{ scale: breathing.scale }] }
    : { opacity: glow, transform: [{ scale: 1 }] };

  const box = { width: size, height: size };
  const clip = (id: string) => (
    <ClipPath id={id}>
      <Circle cx={C} cy={C} r={amoraOrb.clipRadius} />
    </ClipPath>
  );
  const { ripple } = amoraOrb.voice;

  return (
    <View
      style={box}
      accessible={!decorative}
      accessibilityRole={decorative ? undefined : "image"}
      accessibilityLabel={decorative ? undefined : label}
      importantForAccessibility={decorative ? "no-hide-descendants" : "yes"}
      pointerEvents="none"
    >
      {/* 말하는 오브의 물결 자리. 빛과 몸 뒤에서 퍼진다. */}
      {voice
        ? rippleStyles.map((style, index) => (
            <Animated.View key={index} style={[StyleSheet.absoluteFill, style]}>
              <Svg width={size} height={size} viewBox={amoraOrb.viewBox}>
                <Circle cx={C} cy={C} r={ripple.r} fill="none" stroke={ripple.color} strokeWidth={ripple.width} />
              </Svg>
            </Animated.View>
          ))
        : null}
      <Animated.View style={[StyleSheet.absoluteFill, haloStyle]}>
        <Svg width={size} height={size} viewBox={amoraOrb.viewBox}>
          <Defs><Gradients names={["glow"]} prefix="h" /></Defs>
          <Circle cx={C} cy={C} r={amoraOrb.halo.r} fill="url(#h-glow)" />
        </Svg>
      </Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ scale: bodyScale }] }]}>
        <Svg width={size} height={size} viewBox={amoraOrb.viewBox} style={StyleSheet.absoluteFill}>
          <Defs>
            <Gradients names={["base"]} prefix="o" />
            {clip("o-clip")}
          </Defs>
          <G clipPath="url(#o-clip)">
            <Rect x={0} y={0} width={200} height={200} fill="url(#o-base)" />
          </G>
        </Svg>
        {amoraOrb.layers.map((layer) => {
          const prefix = `l${layer.id}`;
          const ellipses = layer.ellipses as readonly OrbEllipse[];
          const names = Array.from(new Set(ellipses.map((ellipse) => ellipse.gradient))) as GradientName[];
          return (
            <Animated.View
              key={layer.id}
              style={[StyleSheet.absoluteFill, { transform: [{ rotate: rotations[layer.id as "a" | "b" | "c"] }] }]}
            >
              <Svg width={size} height={size} viewBox={amoraOrb.viewBox}>
                <Defs>
                  <Gradients names={names} prefix={prefix} />
                  {clip(`${prefix}-clip`)}
                </Defs>
                <G clipPath={`url(#${prefix}-clip)`}>
                  {ellipses.map((ellipse) => (
                    <Ellipse
                      key={`${ellipse.cx}-${ellipse.cy}`}
                      cx={ellipse.cx}
                      cy={ellipse.cy}
                      rx={ellipse.rx}
                      ry={ellipse.ry}
                      fill={`url(#${prefix}-${ellipse.gradient})`}
                      opacity={ellipse.opacity}
                      rotation={ellipse.rotate}
                      origin={ellipse.rotate === undefined ? undefined : `${C}, ${C}`}
                    />
                  ))}
                </G>
              </Svg>
            </Animated.View>
          );
        })}
        <Svg width={size} height={size} viewBox={amoraOrb.viewBox} style={StyleSheet.absoluteFill}>
          <Defs><Gradients names={["rim"]} prefix="r" /></Defs>
          <Circle cx={C} cy={C} r={amoraOrb.rim.r} fill="url(#r-rim)" />
          <Circle
            cx={C}
            cy={C}
            r={amoraOrb.outline.r}
            fill="none"
            stroke={amoraOrb.outline.color}
            strokeOpacity={amoraOrb.outline.opacity}
            strokeWidth={amoraOrb.outline.width}
          />
        </Svg>
      </Animated.View>
    </View>
  );
}
