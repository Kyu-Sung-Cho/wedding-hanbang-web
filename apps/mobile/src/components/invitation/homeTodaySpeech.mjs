// 홈 구슬이 오늘 할 일을 말하게 돌리는 것(2026-12-03 구슬 시안 ③, 2026-12-04 파운더 "앱 시작").
//
// 말하는 순서(한두 글자씩, 숨, 쉼표·문장·줄 사이 쉼)는 웹과 같은 공유 계약 `homeTodaySpeechSteps` 가 정하고, 이 파일은 그 순서를
// 시간에 맞춰 화면에 넘기기만 한다. 웹 `HomeTodayVoice` 와 같은 흐름이다.
//   1. 들어오고 0.9초(움직임 줄이기면 0.15초) 기다린다.
//   2. 그때 이 화면이 보이지 않으면(다른 탭을 보거나 앱이 뒤에 있으면) 말하지 않고 글만 다 보인다. 시작 신호를 내지 않으니
//      하루 한 번 기억도 남지 않는다.
//   3. 시작 신호(`onStart`)를 한 번 낸다. 하루 한 번 기억은 이때 남는다.
//   4. 움직임 줄이기면 글을 한 번에 보이고 빛만 한 번 바꾼다.
//   5. 아니면 순서대로 걸음을 넘기고, 다 말하면 끝 신호를 낸다. 도중에 움직임 줄이기를 켜면 남은 글을 한 번에 보이고 마친다.
// 멈추면(화면을 떠나면) 기다리던 시계를 지우고 그 뒤로는 아무 신호도 내지 않는다.

/**
 * @param {object} options
 * @param {readonly import("@hanbang/shared/invitation").HomeTodaySpeechStep[]} options.steps
 * @param {number} options.startDelayMs
 * @param {number} options.reducedStartDelayMs
 * @param {() => boolean} options.isReducedMotion
 * @param {() => boolean} options.canSpeak
 * @param {() => void} options.onStart
 * @param {() => void} options.onShowAll
 * @param {() => void} options.onGlow
 * @param {(step: import("@hanbang/shared/invitation").HomeTodaySpeechStep) => void} options.onStep
 * @param {() => void} options.onDone
 * @param {(callback: () => void, ms: number) => unknown} [options.setTimer]
 * @param {(handle: unknown) => void} [options.clearTimer]
 * @returns {() => void} 멈추기
 */
export function runHomeTodaySpeech(options) {
  const setTimer = options.setTimer ?? ((callback, ms) => globalThis.setTimeout(callback, ms));
  const clearTimer = options.clearTimer ?? ((handle) => globalThis.clearTimeout(handle));
  const timers = new Set();
  let stopped = false;

  const wait = (ms) => new Promise((resolve) => {
    const handle = setTimer(() => {
      timers.delete(handle);
      resolve();
    }, ms);
    timers.add(handle);
  });

  async function run() {
    await wait(options.isReducedMotion() ? options.reducedStartDelayMs : options.startDelayMs);
    if (stopped) return;
    if (!options.canSpeak()) {
      options.onShowAll();
      return;
    }
    options.onStart();
    if (options.isReducedMotion()) {
      options.onShowAll();
      options.onGlow();
      return;
    }
    for (const step of options.steps) {
      if (stopped) return;
      if (options.isReducedMotion()) {
        // 말하는 도중에 움직임 줄이기를 켰다. 남은 글을 한 번에 보이고 마친다.
        options.onShowAll();
        break;
      }
      if (step.kind === "wait") await wait(step.ms);
      else options.onStep(step);
    }
    if (!stopped) options.onDone();
  }

  void run();
  return () => {
    stopped = true;
    for (const handle of timers) clearTimer(handle);
    timers.clear();
  };
}
