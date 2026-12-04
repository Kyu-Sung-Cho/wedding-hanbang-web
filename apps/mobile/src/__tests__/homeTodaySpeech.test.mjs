// 홈 구슬이 말하기를 시간에 맞춰 돌리는 것(2026-12-03 구슬 시안 ③, 2026-12-04 파운더 "앱 시작"). 말하는 순서(공유 계약
// `homeTodaySpeechSteps`)는 웹 시험(`loungeHomeToday.test.ts`)이 보고, 여기서는 기다림·보이는지 확인·시작 신호·멈추기를 본다.
// 웹 `HomeTodayVoice` 와 같은 흐름이다: 0.9초 기다림 → 안 보이면 글만 → 시작 신호 → 움직임 줄이기면 빛만 → 순서대로.
import assert from "node:assert/strict";
import test from "node:test";
import { runHomeTodaySpeech } from "../components/invitation/homeTodaySpeech.mjs";

const flush = () => new Promise((resolve) => globalThis.setImmediate(resolve));

/** 손으로 돌리는 시계. 기다림이 풀리면 이어지는 일까지 끝낸다. */
function fakeClock() {
  let now = 0;
  let nextId = 1;
  const pending = new Map();
  const cleared = [];
  return {
    cleared,
    pending,
    setTimer(callback, ms) {
      const id = nextId++;
      pending.set(id, { at: now + ms, callback });
      return id;
    },
    clearTimer(id) {
      cleared.push(id);
      pending.delete(id);
    },
    async advance(ms) {
      const target = now + ms;
      for (;;) {
        await flush();
        const due = [...pending.entries()].filter(([, timer]) => timer.at <= target).sort((a, b) => a[1].at - b[1].at)[0];
        if (!due) break;
        pending.delete(due[0]);
        now = due[1].at;
        due[1].callback();
      }
      now = target;
      await flush();
    },
    /**
     * 같은 때에 울리는 시계를 한 번에 모두 부른 뒤에야 이어지는 일을 한다. 폰의 JS 시계는 같은 때의 것을 한 묶음으로
     * 부르고, 약속(Promise)의 뒷일은 그 묶음이 끝난 뒤에 돈다.
     */
    async advanceBatched(ms) {
      const target = now + ms;
      const due = [...pending.entries()].filter(([, timer]) => timer.at <= target).sort((a, b) => a[1].at - b[1].at || a[0] - b[0]);
      for (const [id, timer] of due) {
        if (!pending.has(id)) continue;
        pending.delete(id);
        timer.callback();
      }
      now = target;
      await flush();
    },
  };
}

const STEPS = [
  { kind: "line", line: 0 },
  { kind: "reveal", line: 0, count: 1 },
  { kind: "wait", ms: 50 },
  { kind: "reveal", line: 0, count: 2 },
  { kind: "pulse" },
];

function start({ steps = STEPS, reduce = () => false, canSpeak = () => true, onStep } = {}) {
  const clock = fakeClock();
  const events = [];
  const handle = { stop: () => undefined };
  handle.stop = runHomeTodaySpeech({
    steps,
    startDelayMs: 900,
    reducedStartDelayMs: 150,
    isReducedMotion: reduce,
    canSpeak,
    onStart: () => events.push("start"),
    onShowAll: () => events.push("showAll"),
    onGlow: () => events.push("glow"),
    onStep: (step) => {
      events.push(step.kind === "reveal" ? `reveal:${step.line}:${step.count}` : step.kind);
      onStep?.(step, handle.stop);
    },
    onDone: () => events.push("done"),
    setTimer: clock.setTimer,
    clearTimer: clock.clearTimer,
  });
  return { clock, events, stop: () => handle.stop() };
}

test("nothing happens for 0.9 seconds; then it starts once and follows the steps, waiting where they say", async () => {
  const { clock, events } = start();
  await clock.advance(899);
  assert.deepEqual(events, [], "시작 전에는 시작 신호도 글자도 없다");
  await clock.advance(1);
  assert.deepEqual(events, ["start", "line", "reveal:0:1"]);
  await clock.advance(49);
  assert.deepEqual(events, ["start", "line", "reveal:0:1"], "기다림 걸음은 그 시간만큼 기다린다");
  await clock.advance(1);
  assert.deepEqual(events, ["start", "line", "reveal:0:1", "reveal:0:2", "pulse", "done"]);
  assert.equal(events.filter((event) => event === "start").length, 1);
});

test("when the delay ends and the screen is not visible, it shows the words without starting (the day stays unspent)", async () => {
  const { clock, events } = start({ canSpeak: () => false });
  await clock.advance(5000);
  assert.deepEqual(events, ["showAll"]);
});

test("visibility is checked when the delay ends, not when the screen first draws", async () => {
  let visible = false;
  const { clock, events } = start({ canSpeak: () => visible });
  await clock.advance(500);
  visible = true;
  await clock.advance(400);
  assert.deepEqual(events.slice(0, 2), ["start", "line"]);
});

test("leaving before the delay ends does nothing at all and clears the timer", async () => {
  const { clock, events, stop } = start();
  await clock.advance(300);
  stop();
  await clock.advance(5000);
  assert.deepEqual(events, []);
  assert.equal(clock.pending.size, 0);
  assert.equal(clock.cleared.length, 1);
});

test("leaving while it speaks stops the next steps and never sends the end", async () => {
  const { clock, events, stop } = start();
  await clock.advance(900);
  stop();
  await clock.advance(5000);
  assert.deepEqual(events, ["start", "line", "reveal:0:1"]);
});

test("a screen that leaves while drawing a step gets no further steps and no end", async () => {
  const leaveAtFirst = start({
    steps: [{ kind: "line", line: 0 }, { kind: "reveal", line: 0, count: 1 }, { kind: "pulse" }],
    onStep: (step, stop) => {
      if (step.kind === "line") stop();
    },
  });
  await leaveAtFirst.clock.advance(5000);
  assert.deepEqual(leaveAtFirst.events, ["start", "line"]);

  const leaveAtLast = start({
    steps: [{ kind: "line", line: 0 }],
    onStep: (_step, stop) => stop(),
  });
  await leaveAtLast.clock.advance(5000);
  assert.deepEqual(leaveAtLast.events, ["start", "line"], "마지막 걸음에서 떠나도 끝 신호를 내지 않는다");
});

test("leaving in the same timer batch that ends a wait (as phones batch their timers) stops before anything more happens", async () => {
  const atStart = start();
  atStart.clock.setTimer(() => atStart.stop(), 900);
  await atStart.clock.advanceBatched(900);
  await atStart.clock.advance(5000);
  assert.deepEqual(atStart.events, [], "시작 기다림이 끝나는 바로 그 묶음에서 떠났다");

  const midway = start();
  await midway.clock.advance(900);
  midway.clock.setTimer(() => midway.stop(), 50);
  await midway.clock.advanceBatched(50);
  await midway.clock.advance(5000);
  assert.deepEqual(midway.events, ["start", "line", "reveal:0:1"], "걸음 사이 기다림이 끝나는 묶음에서 떠났다");
});

test("reduce motion: a short wait, then start, all the words at once and one change of light, no typing", async () => {
  const { clock, events } = start({ reduce: () => true });
  await clock.advance(149);
  assert.deepEqual(events, []);
  await clock.advance(1);
  assert.deepEqual(events, ["start", "showAll", "glow"]);
  await clock.advance(5000);
  assert.deepEqual(events, ["start", "showAll", "glow"]);
});

test("turning reduce motion on while it speaks shows the rest at once and ends", async () => {
  let reduce = false;
  const { clock, events } = start({ reduce: () => reduce });
  await clock.advance(900);
  reduce = true;
  await clock.advance(50);
  assert.deepEqual(events, ["start", "line", "reveal:0:1", "showAll", "done"]);
});
