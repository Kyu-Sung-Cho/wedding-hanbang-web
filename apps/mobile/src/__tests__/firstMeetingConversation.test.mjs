// 시작 화면 첫 만남의 대화를 시간에 맞춰 돌리는 것(2026-12-03 구슬 시안 ①, 2026-12-04 파운더 "앱 시작"). 리드 원문: "앱에는
// 랜딩이 없으니 구슬이 어디서 먼저 말할지(InvitationStart, InvitationFirstChat 등)는 코드를 보고 정해 주세요."
// 대본과 한 줄을 말하는 순서는 진짜 공유 계약(`firstMeeting.ts`)을 그대로 넣어 돌린다. 웹 랜딩 `FirstMeeting` 과 같은 흐름이다:
// 1초 → 인사 두 줄 → 단계 칩 → (앞 답 지우기, 내 답, 0.7초 생각) → 대답 → 시기 칩 → (내 답, 두 답 남기기, 생각) → 마지막 두 줄.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath, URL } from "node:url";
import ts from "typescript";
import { runFirstMeeting } from "../components/invitation/firstMeetingConversation.mjs";

const read = (relative) => readFileSync(fileURLToPath(new URL(relative, import.meta.url)), "utf8");

function compile(relative, deps = {}) {
  const output = ts.transpileModule(read(relative), {
    fileName: relative,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const module = { exports: {} };
  new Function("exports", "module", "require", output)(module.exports, module, (specifier) => {
    if (!(specifier in deps)) throw new Error(`${relative}: unmocked dependency ${specifier}`);
    return deps[specifier];
  });
  return module.exports;
}

const SHARED = "../../../../packages/shared/src/invitation/";
const copy = compile(`${SHARED}copy.ts`);
const regions = compile(`${SHARED}regions.ts`);
const conditions = compile(`${SHARED}conditions.ts`, { "./copy": copy, "./regions": regions });
const meeting = compile(`${SHARED}firstMeeting.ts`, { "./conditions": conditions, "./copy": copy });
const { FIRST_MEETING_COPY: COPY, FIRST_MEETING_VOICE_TIMING: TIMING } = meeting;

const RANDOM = () => 0.5;
/** 화면이 넘기는 것과 같은 대본(공유 함수 그대로). 흔들림만 고정한다. */
const SCRIPT = {
  greeting: COPY.greeting,
  replies: (stage) => COPY.stageReplies[stage],
  closing: (timing) => meeting.firstMeetingClosing(timing),
  stageAnswer: (stage) => meeting.firstMeetingStageAnswer(stage),
  timingAnswer: (timing) => meeting.firstMeetingTimingAnswer(timing),
  lineSteps: (text) => meeting.firstMeetingLineSteps(text, RANDOM),
};

const flush = () => new Promise((resolve) => globalThis.setImmediate(resolve));

/** 손으로 돌리는 시계. 기다림이 풀리면 이어지는 일까지 끝낸다. */
function fakeClock() {
  let now = 0;
  let nextId = 1;
  const pending = new Map();
  return {
    pending,
    get now() {
      return now;
    },
    setTimer(callback, ms) {
      const id = nextId++;
      pending.set(id, { at: now + ms, callback });
      return id;
    },
    clearTimer(id) {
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
  };
}

function start({ reduce = false, onReveal } = {}) {
  const clock = fakeClock();
  const env = { reduce };
  const events = [];
  const at = (kind) => events.filter((event) => event[0] === kind);
  const handle = {};
  const conversation = runFirstMeeting({
    script: SCRIPT,
    timing: TIMING,
    isReducedMotion: () => env.reduce,
    on: {
      line: (line) => events.push(["line", line.id, line.who, line.text, line.shown]),
      speak: (lines) => events.push(["speak", [...lines]]),
      reveal: (id, count) => {
        events.push(["reveal", id, count]);
        onReveal?.(handle.conversation, id, count);
      },
      mood: (mood) => events.push(["mood", mood]),
      ripple: () => events.push(["ripple"]),
      pulse: (strength) => events.push(["pulse", strength]),
      ask: (kind) => events.push(["ask", kind]),
      forget: () => events.push(["forget"]),
      remember: (stage, timing) => events.push(["remember", stage, timing]),
      done: () => events.push(["done"]),
    },
    setTimer: (callback, ms) => clock.setTimer(callback, ms),
    clearTimer: (timer) => clock.clearTimer(timer),
  });
  handle.conversation = conversation;
  return { clock, env, events, at, conversation };
}

/** 그 줄을 다 말하는 데 드는 시간(공유 걸음의 기다림 합). */
function speakingMs(text) {
  return SCRIPT.lineSteps(text).reduce((sum, step) => sum + (step.kind === "wait" ? step.ms : 0), 0);
}

const asks = (run) => run.at("ask").map((event) => event[1]);
const lastAsk = (run) => asks(run).at(-1);

test("waits a second while the orb blooms, then says the two greeting lines letter by letter and asks the stage", async () => {
  const run = start();
  const greetingMs = COPY.greeting.reduce((sum, text) => sum + speakingMs(text), 0);
  await run.clock.advance(TIMING.startDelayMs - 1);
  assert.deepEqual(run.events, [], "오브가 피어나는 동안 말했다");
  await run.clock.advance(1);
  assert.deepEqual(run.events.slice(0, 3), [["speak", [...COPY.greeting]], ["mood", "speaking"], ["ripple"]]);

  await run.clock.advance(greetingMs - 1);
  assert.equal(lastAsk(run), undefined, "인사를 다 말하기 전에 물었다");
  await run.clock.advance(1);
  assert.equal(lastAsk(run), "stage");
  assert.deepEqual(run.events.at(-2), ["mood", "calm"], "다 말하면 조용해진다");

  // 처음부터 있던 두 줄(0, 1)을 공유 걸음 그대로 한 글자씩 보인다. 새 줄은 놓지 않는다.
  for (const [id, text] of COPY.greeting.entries()) {
    const expected = SCRIPT.lineSteps(text).filter((step) => step.kind === "reveal").map((step) => step.count);
    assert.deepEqual(run.at("reveal").filter((event) => event[1] === id).map((event) => event[2]), expected);
    assert.equal(expected.at(-1), Array.from(text).length);
  }
  assert.deepEqual(run.at("line"), []);
  // 화면 읽기 프로그램에는 인사 두 줄을 한 번에 알린다(줄마다 알리면 안드로이드에서 앞 줄이 끊긴다).
  assert.deepEqual(run.at("speak").map((event) => event[1]), [[...COPY.greeting]], "차례마다 한 번 알린다");
  // 숨은 공유 걸음의 세기로, 문장이 시작될 때마다 물결.
  const pulses = COPY.greeting.flatMap((text) => SCRIPT.lineSteps(text).filter((step) => step.kind === "pulse").map((step) => step.strength));
  assert.deepEqual(run.at("pulse").map((event) => event[1]), pulses);
  const sentences = COPY.greeting.reduce((sum, text) => sum + 1 + SCRIPT.lineSteps(text).filter((step) => step.kind === "sentence").length, 0);
  assert.equal(run.at("ripple").length, sentences);
});

test("picking a stage forgets the earlier answer, places mine, thinks, replies and asks the timing", async () => {
  const run = start();
  await run.clock.advance(30_000);
  assert.equal(lastAsk(run), "stage");
  assert.equal(run.conversation.choose("timing", "unknown"), false, "묻지 않은 것의 답을 받았다");
  const before = run.events.length;

  assert.equal(run.conversation.choose("stage", "researching"), true);
  // 칩을 거두는 것은 누른 그 자리에서, 이어지는 일은 기다리던 약속이 풀린 뒤다.
  assert.deepEqual(run.events.slice(before), [["ask", null]]);
  await flush();
  assert.deepEqual(run.events.slice(before, before + 4), [
    ["ask", null],
    ["forget"],
    ["line", 2, "you", copy.FIRST_CHAT_COPY.stages[1].answer, Array.from(copy.FIRST_CHAT_COPY.stages[1].answer).length],
    ["mood", "working"],
  ]);
  assert.equal(run.conversation.choose("stage", "start"), false, "이미 답한 것을 다시 받았다");

  await run.clock.advance(TIMING.thinkMs - 1);
  assert.equal(run.at("speak").length, 1, "생각하는 동안 말했다");
  await run.clock.advance(1);
  assert.deepEqual(run.at("speak").at(-1), ["speak", [...COPY.stageReplies.researching]]);

  await run.clock.advance(30_000);
  assert.equal(lastAsk(run), "timing");
  // 대답 두 줄은 새 줄(3, 4)로 비어 있게 놓고 한 글자씩 채운다.
  assert.deepEqual(run.at("line").slice(1).map((event) => [event[1], event[2], event[3], event[4]]), [
    [3, "amora", COPY.stageReplies.researching[0], 0],
    [4, "amora", COPY.stageReplies.researching[1], 0],
  ]);
  assert.deepEqual(run.at("forget"), [["forget"]], "앞 답은 첫 칩에서 한 번만 지운다");
  assert.deepEqual(run.at("remember"), [], "두 답을 다 받기 전에 남겼다");
});

test("picking a timing places my answer, remembers both answers once, thinks and says the closing lines", async () => {
  for (const [timing, close] of [["next-first-half", COPY.closeKnown], ["unknown", COPY.closeUnknown]]) {
    const run = start();
    await run.clock.advance(30_000);
    run.conversation.choose("stage", "start");
    await run.clock.advance(30_000);
    const before = run.events.length;
    assert.equal(run.conversation.choose("timing", timing), true);
    await flush();
    const answer = COPY.timings.find((option) => option.id === timing).answer;
    assert.deepEqual(run.events.slice(before, before + 4), [
      ["ask", null],
      ["line", 5, "you", answer, Array.from(answer).length],
      ["remember", "start", timing],
      ["mood", "working"],
    ]);
    await run.clock.advance(TIMING.thinkMs);
    assert.deepEqual(run.at("speak").at(-1), ["speak", [close, COPY.handoff]]);
    await run.clock.advance(30_000);
    const said = run.at("line").filter((event) => event[2] === "amora").slice(-2).map((event) => event[3]);
    assert.deepEqual(said, [close, COPY.handoff]);
    assert.equal(run.at("speak").length, 3, "인사·대답·마무리, 세 차례만 알린다");
    assert.deepEqual(run.events.slice(-2), [["mood", "calm"], ["done"]]);
    assert.deepEqual(run.at("remember"), [["remember", "start", timing]], "두 답은 한 번만 남긴다");
    assert.equal(run.clock.pending.size, 0, "끝난 뒤에도 시계가 남았다");
  }
});

test("with reduce motion: short waits, each whole line at once with one glow, no ripple and no speaking mood", async () => {
  const run = start({ reduce: true });
  await run.clock.advance(TIMING.reducedStartDelayMs - 1);
  assert.deepEqual(run.events, []);
  await run.clock.advance(1);
  assert.deepEqual(run.events, [["speak", [...COPY.greeting]], ["reveal", 0, Array.from(COPY.greeting[0]).length], ["pulse", 1]]);
  await run.clock.advance(TIMING.reducedLineMs * 2);
  assert.equal(lastAsk(run), "stage");

  run.conversation.choose("stage", "booked");
  await run.clock.advance(TIMING.reducedThinkMs);
  // 새 줄은 처음부터 다 보이게 놓는다.
  const reply = run.at("line").find((event) => event[2] === "amora");
  assert.deepEqual(reply, ["line", 3, "amora", COPY.stageReplies.booked[0], Array.from(COPY.stageReplies.booked[0]).length]);
  await run.clock.advance(30_000);
  run.conversation.choose("timing", "this-year");
  await run.clock.advance(30_000);
  assert.deepEqual(run.events.at(-1), ["done"]);
  assert.deepEqual(run.at("ripple"), [], "움직임 줄이기인데 물결이 났다");
  assert.ok(!run.events.some((event) => event[0] === "mood" && event[1] === "speaking"), "움직임 줄이기인데 말하는 기분이 됐다");
  assert.ok(run.at("pulse").every((event) => event[1] === 1));
});

test("turning reduce motion on mid-way finishes the next line at once", async () => {
  const run = start();
  await run.clock.advance(30_000);
  run.env.reduce = true;
  run.conversation.choose("stage", "start");
  await run.clock.advance(TIMING.reducedThinkMs);
  const reply = run.at("line").find((event) => event[2] === "amora");
  assert.equal(reply[4], Array.from(reply[3]).length);
});

test("leaving stops everything: no clock left, no more signals, chips refuse answers", async () => {
  // 말하는 도중에 떠난다.
  const speaking = start();
  await speaking.clock.advance(TIMING.startDelayMs + 100);
  const seen = speaking.events.length;
  assert.ok(seen > 0);
  speaking.conversation.stop();
  assert.equal(speaking.clock.pending.size, 0);
  await speaking.clock.advance(30_000);
  assert.equal(speaking.events.length, seen, "떠난 뒤에 말했다");

  // 칩을 기다리는 동안 떠난다.
  const waiting = start();
  await waiting.clock.advance(30_000);
  waiting.conversation.stop();
  const left = waiting.events.length;
  assert.equal(waiting.conversation.choose("stage", "start"), false);
  await waiting.clock.advance(30_000);
  assert.equal(waiting.events.length, left);
  assert.deepEqual(waiting.at("forget"), []);

  // 글자를 보이는 그 신호 안에서 떠난다(그 사이에 기다림이 없다). 다음 걸음으로 넘어가지 않고 새 시계도 걸지 않는다.
  const inside = start({
    onReveal: (conversation, id, count) => {
      if (id === 0 && count >= 2) conversation.stop();
    },
  });
  await inside.clock.advance(30_000);
  const lastReveal = inside.at("reveal").at(-1);
  assert.equal(lastReveal[2] >= 2 && lastReveal[2] <= 3, true, "멈춘 뒤에도 글자를 보였다");
  assert.equal(inside.events.at(-1)[0], "reveal", "멈춘 뒤에 숨이나 물결을 냈다");
  assert.equal(inside.clock.pending.size, 0, "멈춘 뒤에 시계를 걸었다");

  // 생각하는 동안 떠난다.
  const thinking = start();
  await thinking.clock.advance(30_000);
  thinking.conversation.choose("stage", "start");
  thinking.conversation.stop();
  assert.equal(thinking.clock.pending.size, 0);
  const after = thinking.events.length;
  await thinking.clock.advance(30_000);
  assert.equal(thinking.events.length, after);
});
