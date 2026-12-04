// 앱 아모라 오브의 말하는 움직임(2026-12-03 구슬 시안, 2026-12-04 파운더 "앱 시작"). 웹 `AmoraOrb` 와 같은 토큰 값을 쓴다.
//   - 무리와 빛은 차분할 때의 빠르기로 늘 돌고, 기분이 바뀌면 더 도는 몫만 그 자리에서 이어 바꾼다. 도는 길이를 바꿔 다시
//     시작하면 각도가 0 으로 돌아가거나(웹) 바퀴마다 튄다(폰 네이티브 반복).
//   - 숨(`pulse`)과 물결(`ripple`)은 크기와 투명도만 쓰고, 움직임 줄이기면 멈추고 빛만 한 번 바뀐다.
// 진짜 그리기 대신 가짜 Animated 와 작은 훅 흉내로 오브가 무엇을 시작하는지 본다.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test, { mock } from "node:test";
import { fileURLToPath, URL } from "node:url";
import ts from "typescript";

const read = (relative) => readFileSync(fileURLToPath(new URL(relative, import.meta.url)), "utf8");

function compile(relative, deps = {}) {
  const output = ts.transpileModule(read(relative), {
    fileName: relative,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const module = { exports: {} };
  new Function("exports", "module", "require", output)(module.exports, module, (specifier) => {
    if (!(specifier in deps)) throw new Error(`${relative}: unmocked dependency ${specifier}`);
    return deps[specifier];
  });
  return module.exports;
}

const tokens = compile("../../../../packages/design-tokens/src/invitation.ts");
const { amoraOrb } = tokens;
const CHANNELS = ["a", "b", "c", "halo"];

function hookRuntime() {
  const cells = [];
  let cursor = 0;
  let queue = [];
  const same = (a, b) => Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((value, index) => Object.is(value, b[index]));
  const react = {
    useState(initial) {
      const index = cursor++;
      if (!cells[index]) cells[index] = { value: typeof initial === "function" ? initial() : initial };
      const cell = cells[index];
      return [cell.value, (next) => {
        cell.value = typeof next === "function" ? next(cell.value) : next;
      }];
    },
    useRef(initial) {
      const index = cursor++;
      if (!cells[index]) cells[index] = { current: initial };
      return cells[index];
    },
    useMemo(factory, deps) {
      const index = cursor++;
      const cell = cells[index];
      if (cell && same(cell.deps, deps)) return cell.value;
      cells[index] = { deps, value: factory() };
      return cells[index].value;
    },
    useImperativeHandle(ref, create) {
      cursor++;
      if (ref && typeof ref === "object") ref.current = create();
    },
    useEffect(effect, deps) {
      const index = cursor++;
      const cell = cells[index];
      if (cell && deps !== undefined && same(cell.deps, deps)) return;
      queue.push(() => {
        cell?.cleanup?.();
        const cleanup = effect();
        cells[index] = { deps, cleanup: typeof cleanup === "function" ? cleanup : undefined };
      });
    },
  };
  return {
    react,
    render(component, props) {
      cursor = 0;
      queue = [];
      const tree = component(props);
      const run = queue;
      queue = [];
      for (const effect of run) effect();
      return tree;
    },
    unmount() {
      for (const cell of cells) cell?.cleanup?.();
    },
  };
}

function animatedMock() {
  const log = [];
  class Value {
    constructor(value) {
      this.value = value;
    }
    setValue(value) {
      this.value = value;
      log.push({ kind: "set", target: this, value });
    }
    stopAnimation(callback) {
      log.push({ kind: "stopAnimation", target: this });
      callback?.(this.value);
    }
    interpolate(config) {
      return { interpolate: config, of: this };
    }
  }
  const timing = (target, config) => ({
    kind: "timing",
    target,
    config,
    stopped: false,
    start(callback) {
      this.done = callback ?? (() => undefined);
      log.push({ kind: "timing", animation: this });
    },
    stop() {
      this.stopped = true;
      log.push({ kind: "stop", animation: this });
    },
    finish() {
      this.target.value = this.config.toValue;
      this.done({ finished: true });
    },
  });
  const Animated = {
    Value,
    timing,
    loop: (animation) => ({
      kind: "loop",
      animation,
      stopped: false,
      start() {
        log.push({ kind: "loop", loop: this });
      },
      stop() {
        this.stopped = true;
        log.push({ kind: "stop", animation: this });
      },
    }),
    sequence: (animations) => ({
      kind: "sequence",
      animations,
      start() {
        log.push({ kind: "sequence", animations });
      },
    }),
    add: (a, b) => ({ add: [a, b], interpolate: (config) => ({ interpolate: config, of: { add: [a, b] } }) }),
    multiply: (a, b) => ({ multiply: [a, b] }),
    subtract: (a, b) => ({ subtract: [a, b] }),
    View: "AnimatedView",
  };
  return { Animated, log };
}

function orbHarness({ reduce = false } = {}) {
  const runtime = hookRuntime();
  const { Animated, log } = animatedMock();
  const env = { reduce };
  const module = compile("../components/ui/AmoraOrb.tsx", {
    react: runtime.react,
    "react/jsx-runtime": { jsx: (type, props, key) => ({ type, props: props ?? {}, key }), jsxs: (type, props, key) => ({ type, props: props ?? {}, key }), Fragment: "Fragment" },
    "react-native": {
      AccessibilityInfo: {
        isReduceMotionEnabled: () => Promise.resolve(env.reduce),
        addEventListener: () => ({ remove: () => undefined }),
      },
      Animated,
      Easing: { bezier: () => "ease-out", linear: "linear", ease: "ease", inOut: (easing) => `in-out(${easing})` },
      Platform: { OS: "ios" },
      StyleSheet: { absoluteFill: "fill" },
      View: "View",
    },
    "react-native-svg": {
      default: "Svg",
      Circle: "Circle",
      ClipPath: "ClipPath",
      Defs: "Defs",
      Ellipse: "Ellipse",
      G: "G",
      RadialGradient: "RadialGradient",
      Rect: "Rect",
      Stop: "Stop",
    },
    "@hanbang/design-tokens": tokens,
  });
  const draw = (props) => runtime.render(module.default, props);
  return { module, runtime, log, draw, env };
}

const flush = () => new Promise((resolve) => globalThis.setImmediate(resolve));
const seconds = (mood) => (mood === "working" ? amoraOrb.busySeconds : mood === "speaking" ? amoraOrb.speakingSeconds : amoraOrb.calmSeconds);
const extraPeriodMs = (mood, channel) => 1000 / (1 / seconds(mood)[channel] - 1 / amoraOrb.calmSeconds[channel]);

/** 오브가 시작한 끝없는 돌기(loop)의 한 바퀴 길이. */
const loopDurations = (log) => log.filter((entry) => entry.kind === "loop").map((entry) => entry.loop.animation.config.duration);
/** 끝없이 돌지 않고 한 번만 도는 타이밍(더 도는 몫이 남은 바퀴를 마저 도는 것, 숨, 물결). */
const singleTimings = (log) => log.filter((entry) => entry.kind === "timing").map((entry) => entry.animation);

test("the extra share per mood is the speed above calm: none when calm, more when working than when speaking", () => {
  const { module } = orbHarness();
  for (const channel of CHANNELS) {
    assert.equal(module.extraTurnsPerSecond("calm", channel), 0);
    assert.equal(module.extraTurnsPerSecond("happy", channel), 0);
    assert.ok(Math.abs(module.extraTurnsPerSecond("working", channel) - (1 / amoraOrb.busySeconds[channel] - 1 / amoraOrb.calmSeconds[channel])) < 1e-12);
    assert.ok(module.extraTurnsPerSecond("working", channel) > module.extraTurnsPerSecond("speaking", channel));
    assert.ok(module.extraTurnsPerSecond("speaking", channel) > 0);
  }
});

test("the orb always turns at its calm speed and a mood change never restarts that turn", () => {
  const { draw, log } = orbHarness();
  draw({ size: 64, mood: "calm" });
  assert.deepEqual(loopDurations(log), CHANNELS.map((channel) => amoraOrb.calmSeconds[channel] * 1000));
  assert.equal(singleTimings(log).length, 0, "차분할 때는 더 도는 몫이 없다");
  const before = log.length;
  draw({ size: 64, mood: "working" });
  const after = log.slice(before);
  assert.equal(after.filter((entry) => entry.kind === "loop").length, 0, "기본 돌기를 다시 시작하지 않는다");
  assert.equal(after.filter((entry) => entry.kind === "stop" && entry.animation.kind === "loop").length, 0, "기본 돌기를 멈추지도 않는다");
  // 더 도는 몫이 무리마다 한 바퀴를 새 빠르기로 마저 돈다(처음 자리는 0).
  assert.deepEqual(
    singleTimings(after).map((animation) => [animation.config.toValue, Math.round(animation.config.duration)]),
    CHANNELS.map((channel) => [1, Math.round(extraPeriodMs("working", channel))]),
  );
});

test("a new mood carries on from where the extra share is, finishes that turn, then turns from 0 (a full turn looks the same)", () => {
  const { draw, log } = orbHarness();
  draw({ size: 64, mood: "working" });
  const working = singleTimings(log);
  working[0].target.value = 0.25;
  const before = log.length;
  draw({ size: 64, mood: "speaking" });
  const after = log.slice(before);
  assert.ok(working.every((animation) => animation.stopped), "앞 기분의 몫은 그 자리에서 멈춘다");
  const [first] = singleTimings(after);
  assert.equal(first.target, working[0].target);
  assert.equal(first.config.toValue, 1);
  assert.ok(Math.abs(first.config.duration - 0.75 * extraPeriodMs("speaking", "a")) < 1e-6, "남은 바퀴만큼만 새 빠르기로 돈다");
  first.finish();
  const resets = log.filter((entry) => entry.kind === "set" && entry.target === first.target);
  assert.equal(resets.at(-1).value, 0);
  const loop = log.filter((entry) => entry.kind === "loop").at(-1).loop;
  assert.equal(loop.animation.target, first.target);
  assert.ok(Math.abs(loop.animation.config.duration - extraPeriodMs("speaking", "a")) < 1e-6);
});

test("calm stops the extra share where it is, and a late finish from an earlier mood starts nothing", () => {
  const { draw, log } = orbHarness();
  draw({ size: 64, mood: "working" });
  const working = singleTimings(log);
  const before = log.length;
  draw({ size: 64, mood: "calm" });
  assert.equal(singleTimings(log.slice(before)).length, 0);
  const loopsBefore = loopDurations(log).length;
  working[0].finish();
  assert.equal(loopDurations(log).length, loopsBefore, "늦게 끝난 앞 바퀴는 아무것도 시작하지 않는다");
});

test("turning and breathing follow the calm turn plus the extra share; breathing peaks halfway round", () => {
  const { draw } = orbHarness();
  const tree = draw({ size: 64, mood: "calm" });
  const views = [];
  const walk = (node) => {
    if (Array.isArray(node)) return node.forEach(walk);
    if (!node || typeof node !== "object") return;
    if (node.type === "AnimatedView") views.push(node);
    walk(node.props?.children);
  };
  walk(tree);
  const rotations = views.flatMap((view) => (Array.isArray(view.props.style) ? view.props.style : []))
    .flatMap((style) => style?.transform ?? [])
    .filter((transform) => transform.rotate)
    .map((transform) => transform.rotate);
  assert.equal(rotations.length, 3);
  for (const rotation of rotations) {
    assert.ok(rotation.of.add, "기본 돌기와 더 도는 몫을 더한 값으로 돈다");
    assert.deepEqual(rotation.interpolate.inputRange, [0, 1]);
    assert.equal(rotation.interpolate.extrapolate, "extend");
  }
  assert.deepEqual(rotations.map((rotation) => rotation.interpolate.outputRange[1]), ["360deg", "-360deg", "360deg"]);
  const halo = views[0].props.style[1];
  const { opacityFrom, opacityTo, scaleFrom, scaleTo } = amoraOrb.breathe;
  assert.ok(halo.opacity.of.add);
  assert.equal(halo.opacity.interpolate.inputRange.at(-1), 2);
  const out = halo.opacity.interpolate.outputRange;
  const at = (phase) => out[halo.opacity.interpolate.inputRange.indexOf(phase)];
  assert.equal(at(0), opacityFrom);
  assert.equal(at(0.5), opacityTo);
  assert.equal(at(1), opacityFrom);
  assert.equal(at(1.5), opacityTo);
  const scale = halo.transform[0].scale.interpolate.outputRange;
  assert.equal(Math.min(...scale), scaleFrom);
  assert.equal(Math.max(...scale), scaleTo);
});

test("a breath grows the body once by 3% × strength over 260ms, no more often than every 110ms", () => {
  mock.timers.enable({ apis: ["Date"], now: 50_000 });
  try {
    const { draw, log } = orbHarness();
    const voiceRef = { current: null };
    draw({ size: 64, mood: "speaking", voiceRef });
    voiceRef.current.pulse(0.5);
    const breath = singleTimings(log).at(-1);
    assert.equal(breath.config.toValue, 1);
    assert.equal(breath.config.duration, amoraOrb.voice.pulse.durationMs);
    assert.equal(breath.config.easing, "ease-out");
    const amounts = log.filter((entry) => entry.kind === "set" && entry.value !== 0 && entry.value < 1);
    assert.ok(Math.abs(amounts.at(-1).value - 0.03 * 0.5) < 1e-12);
    const count = singleTimings(log).length;
    mock.timers.tick(109);
    voiceRef.current.pulse(1);
    assert.equal(singleTimings(log).length, count, "0.11초 안에는 다시 숨 쉬지 않는다");
    mock.timers.tick(1);
    voiceRef.current.pulse(1);
    assert.equal(singleTimings(log).length, count + 1);
  } finally {
    mock.timers.reset();
  }
});

test("a ripple spreads one ring at the given strength; three at most at once, and a finished ring frees its place", () => {
  const { draw, log } = orbHarness();
  const voiceRef = { current: null };
  const tree = draw({ size: 64, mood: "speaking", voiceRef });
  const { ripple } = amoraOrb.voice;
  const rings = JSON.stringify(tree).split(`"stroke":"${ripple.color}"`).length - 1;
  assert.equal(rings, 3, "말하는 오브만 물결 자리 셋을 그린다");
  const before = singleTimings(log).length;
  for (let index = 0; index < 4; index += 1) voiceRef.current.ripple(0.6);
  const rippling = singleTimings(log).slice(before);
  assert.equal(rippling.length, 3);
  assert.ok(rippling.every((animation) => animation.config.duration === ripple.durationMs && animation.config.toValue === 1));
  const sets = log.filter((entry) => entry.kind === "set").map((entry) => entry.value);
  assert.ok(sets.some((value) => Math.abs(value - (ripple.scaleTo - 1) * 0.6) < 1e-12), "퍼지는 폭은 세기만큼");
  assert.ok(sets.some((value) => Math.abs(value - ripple.opacityFrom * 0.6) < 1e-12), "짙기도 세기만큼");
  rippling[0].finish();
  voiceRef.current.ripple(0.6);
  assert.equal(singleTimings(log).length, before + 4);
});

test("leaving stops everything still moving: the extra share, the breath, the light and the rings", () => {
  const { draw, log, runtime } = orbHarness();
  const voiceRef = { current: null };
  draw({ size: 64, mood: "working", voiceRef });
  voiceRef.current.pulse(1);
  voiceRef.current.ripple(0.6);
  const moving = singleTimings(log);
  const breath = moving.find((animation) => animation.config.duration === amoraOrb.voice.pulse.durationMs);
  const ring = moving.find((animation) => animation.config.duration === amoraOrb.voice.ripple.durationMs);
  const boostTurns = moving.filter((animation) => animation !== breath && animation !== ring);
  const before = log.length;
  runtime.unmount();
  const after = log.slice(before);
  const stoppedValues = new Set(after.filter((entry) => entry.kind === "stopAnimation").map((entry) => entry.target));
  assert.ok(stoppedValues.has(breath.target), "숨을 멈춘다");
  assert.ok(stoppedValues.has(ring.target), "물결을 멈춘다");
  assert.ok(boostTurns.every((animation) => animation.stopped), "더 도는 몫을 멈춘다");
  assert.ok(after.filter((entry) => entry.kind === "stopAnimation").length >= 5, "빛과 물결 자리 셋도 멈춘다");
});

test("an orb that does not speak draws no ripple places", () => {
  const { draw } = orbHarness();
  const tree = draw({ size: 36, mood: "calm" });
  assert.equal(JSON.stringify(tree).split(`"stroke":"${amoraOrb.voice.ripple.color}"`).length - 1, 0);
});

test("with reduce motion the orb stands still, ripples do nothing and a breath only dims and returns the light once", async () => {
  const { draw, log, env } = orbHarness({ reduce: true });
  const voiceRef = { current: null };
  draw({ size: 64, mood: "working", voiceRef });
  await flush();
  const before = log.length;
  const tree = draw({ size: 64, mood: "working", voiceRef });
  assert.equal(env.reduce, true);
  const after = log.slice(before);
  assert.ok(after.some((entry) => entry.kind === "set" && entry.value === 0), "기본 돌기를 0 에 세운다");
  assert.equal(after.filter((entry) => entry.kind === "loop").length, 0);
  const count = singleTimings(log).length;
  voiceRef.current.ripple(1);
  assert.equal(singleTimings(log).length, count, "물결은 없다");
  voiceRef.current.pulse(1);
  const glow = log.filter((entry) => entry.kind === "sequence").at(-1).animations;
  assert.deepEqual(glow.map((animation) => animation.config.toValue), [amoraOrb.voice.glow.opacityFrom, 1]);
  assert.deepEqual(glow.map((animation) => animation.config.duration), [amoraOrb.voice.glow.durationMs / 2, amoraOrb.voice.glow.durationMs / 2]);
  assert.ok(JSON.stringify(tree).includes('"scale":1'), "빛은 커지지 않는다");
});

test("the name read aloud says when Amora is working; speaking reads as Amora", () => {
  const { draw } = orbHarness();
  assert.equal(draw({ size: 64, mood: "working" }).props.accessibilityLabel, amoraOrb.labels.working);
  assert.equal(draw({ size: 64, mood: "speaking" }).props.accessibilityLabel, amoraOrb.labels.calm);
});
