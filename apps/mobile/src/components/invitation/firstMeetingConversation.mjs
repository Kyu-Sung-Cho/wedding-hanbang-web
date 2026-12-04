// 시작 화면 첫 만남의 대화를 시간에 맞춰 돌리는 것(2026-12-03 구슬 시안 ①, 2026-12-04 파운더 "앱 시작").
//
// 대본과 말하는 순서는 웹 랜딩(`FirstMeeting`)과 같은 공유 계약이 정하고(`FIRST_MEETING_COPY`, `firstMeetingLineSteps`,
// `firstMeetingClosing`, `FIRST_MEETING_VOICE_TIMING`), 화면이 그것을 `script`·`timing` 으로 넘긴다. 이 파일은 웹과 같은
// 흐름을 시계에 맞춰 화면에 알리기만 한다.
//   1. 들어오고 1초(움직임 줄이기면 0.15초) 기다린다. 오브가 피어나는 동안이다.
//   2. 처음부터 있던 인사 두 줄을 말한다.
//   3. 준비 단계를 묻고 칩을 누를 때까지 기다린다. 누르면 이 기기에 남아 있던 앞 답을 지우라고 알리고(`onForget`), 내 답을
//      말풍선으로 놓은 뒤, 생각하듯 잠깐 빨리 돌고 아모라가 대답한다.
//   4. 예식 시기를 묻고 기다린다. 누르면 내 답을 놓고 두 답을 남기라고 알린다(`onRemember`). 생각한 뒤 마지막 두 줄을 말하고
//      끝을 알린다(`onDone`).
// 한 줄을 말할 때: 말하는 기분과 물결 한 번으로 시작하고 공유 걸음을 따른다. 움직임 줄이기면 글을 한 번에 보이고 빛만 한 번
// 바꾼 뒤 잠깐 쉰다. 진동은 없다(앱에 진동 모듈이 없다, 2026-12-04 리드 지시).
// 화면 읽기 프로그램에는 한 차례(인사·대답·마무리)의 줄을 그 차례를 시작할 때 한 번에 알린다(`onSpeak`). 줄마다 알리면 안드로이드에서
// 앞 줄을 뒷 줄이 끊는다(독립 검토).
// 가입 전이라 AI 도 서버도 부르지 않는다. 멈추면(화면을 떠나면) 기다리던 시계를 지우고 그 뒤로는 아무 신호도 내지 않는다.

/**
 * @param {import("./firstMeetingConversation.d.mts").FirstMeetingConversationOptions} options
 * @returns {import("./firstMeetingConversation.d.mts").FirstMeetingConversation}
 */
export function runFirstMeeting(options) {
  const { script, timing, isReducedMotion, on } = options;
  const setTimer = options.setTimer ?? ((callback, ms) => globalThis.setTimeout(callback, ms));
  const clearTimer = options.clearTimer ?? ((handle) => globalThis.clearTimeout(handle));
  const timers = new Set();
  let stopped = false;
  let nextId = script.greeting.length;
  /** 지금 묻는 것과 답을 받을 곳. 묻는 중이 아니면 null. */
  let asking = null;

  const wait = (ms) => new Promise((resolve) => {
    const handle = setTimer(() => {
      timers.delete(handle);
      resolve();
    }, ms);
    timers.add(handle);
  });

  /** 한 줄을 말한다. 끝까지 말했으면 true, 멈췄으면 false. `existingId` 는 처음부터 있던 줄(인사)이다. */
  async function speak(text, existingId) {
    const length = Array.from(text).length;
    const reduce = isReducedMotion();
    const id = existingId ?? nextId++;
    if (existingId === undefined) on.line({ id, who: "amora", text, shown: reduce ? length : 0 });
    if (reduce) {
      on.reveal(id, length);
      on.pulse(1);
      await wait(timing.reducedLineMs);
      return !stopped;
    }
    on.mood("speaking");
    on.ripple();
    for (const step of script.lineSteps(text)) {
      if (stopped) return false;
      if (step.kind === "reveal") on.reveal(id, step.count);
      else if (step.kind === "sentence") on.ripple();
      else if (step.kind === "pulse") on.pulse(step.strength);
      else await wait(step.ms);
    }
    return !stopped;
  }

  function answer(text) {
    on.line({ id: nextId++, who: "you", text, shown: Array.from(text).length });
  }

  function ask(kind) {
    return new Promise((resolve) => {
      asking = { kind, resolve };
      on.ask(kind);
    });
  }

  async function think() {
    on.mood("working");
    await wait(isReducedMotion() ? timing.reducedThinkMs : timing.thinkMs);
  }

  async function run() {
    await wait(isReducedMotion() ? timing.reducedStartDelayMs : timing.startDelayMs);
    if (stopped) return;
    on.speak(script.greeting);
    for (const [id, text] of script.greeting.entries()) {
      if (!(await speak(text, id))) return;
    }
    on.mood("calm");

    const stage = await ask("stage");
    if (stopped) return;
    // 새로 답하기 시작했다. 이 기기에 남아 있던 앞 답(같은 기기를 쓰는 다른 사람의 것일 수도 있다)은 지운다. 끝까지 답하지
    // 않고 가입해도 남의 답이 첫 대화로 이어지지 않게.
    on.forget();
    answer(script.stageAnswer(stage));
    await think();
    if (stopped) return;
    const replies = script.replies(stage);
    on.speak(replies);
    for (const text of replies) {
      if (!(await speak(text))) return;
    }
    on.mood("calm");

    const when = await ask("timing");
    if (stopped) return;
    answer(script.timingAnswer(when));
    // 두 질문에 다 답했다. 이 기기에만 남긴다(가입 뒤 첫 대화가 이어 받는다).
    on.remember(stage, when);
    await think();
    if (stopped) return;
    const closing = script.closing(when);
    on.speak(closing);
    for (const text of closing) {
      if (!(await speak(text))) return;
    }
    on.mood("calm");
    on.done();
  }

  void run();

  return {
    choose(kind, value) {
      if (stopped || asking === null || asking.kind !== kind) return false;
      const { resolve } = asking;
      asking = null;
      on.ask(null);
      resolve(value);
      return true;
    },
    stop() {
      stopped = true;
      asking = null;
      for (const handle of timers) clearTimer(handle);
      timers.clear();
    },
  };
}
