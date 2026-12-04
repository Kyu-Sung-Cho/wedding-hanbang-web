// 앱 시작 화면 첫 만남(2026-12-03 구슬 시안 ①, 2026-12-04 파운더 "앱 시작"). 리드 원문: "앱에는 랜딩이 없으니 구슬이 어디서 먼저
// 말할지(InvitationStart, InvitationFirstChat 등)는 코드를 보고 정해 주세요." 로그인하지 않은 사람이 앱에서 가장 먼저 보는 시작 화면에서
// 오브가 말을 걸고, 가입 뒤 라운지의 첫 대화(조건 묻기)가 그 답을 이어 받는다.
//   - 카드(`InvitationFirstMeeting`)는 작은 훅 흉내로 그려 대화 실행기에 넘긴 대본·박자와 신호에 따른 그림을 본다.
//   - 시작 화면(`InvitationStart`)은 자리 계산, 로고·로그인 알약, 카드에 넘기는 것을 본다.
//   - 루트(`app/index.tsx`)와 라운지(`lounge.tsx`)는 커서 렌더러 없이 소스로 이어진 모양을 본다(이 저장소의 앱 화면 시험 방식).
//   - 첫 대화(`InvitationFirstChat`)는 이어 받은 말과 좁힌 달을 그려 본다.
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

/** 주석을 걷어낸 소스. 왜 그렇게 했는지 적은 주석이 검사에 걸리지 않게 한다. */
function code(relative) {
  return ts.transpileModule(read(relative), {
    fileName: relative.endsWith(".tsx") ? "screen.tsx" : "screen.ts",
    compilerOptions: { jsx: ts.JsxEmit.Preserve, target: ts.ScriptTarget.ES2022, removeComments: true },
  }).outputText;
}

const SHARED = "../../../../packages/shared/src/invitation/";
const copy = compile(`${SHARED}copy.ts`);
const copyStates = compile(`${SHARED}copyStates.ts`);
const regions = compile(`${SHARED}regions.ts`);
const conditions = compile(`${SHARED}conditions.ts`, { "./copy": copy, "./regions": regions });
const meeting = compile(`${SHARED}firstMeeting.ts`, { "./conditions": conditions, "./copy": copy });
const facts = compile(`${SHARED}invitationFacts.ts`, { "./copy": copy });
const shared = { ...copy, ...copyStates, ...meeting, ...facts };
const { FIRST_MEETING_COPY: COPY, FIRST_MEETING_ENTRANCE: ENTRANCE } = meeting;

const jsx = (type, props, key) => ({ type, props: props ?? {}, key: key ?? null });
const jsxRuntime = { jsx, jsxs: jsx, Fragment: "Fragment" };

/**
 * 함수 부품을 펼친 그림 나무. 떠오르는 움직임 부품(`Pop`)은 제 훅을 돌리지 않고 자리만 남긴다(줄이 늘어도 훅 칸이 밀리지 않게).
 */
function expand(node) {
  if (Array.isArray(node)) return node.flatMap(expand);
  if (node === null || node === undefined || typeof node === "boolean") return [];
  if (typeof node === "string" || typeof node === "number") return [String(node)];
  if (typeof node === "function") return expand(node({ pressed: false }));
  if (typeof node.type === "function" && node.type.name === "Pop") {
    return [{ type: "Pop", props: node.props, children: expand(node.props.children) }];
  }
  if (typeof node.type === "function") return expand(node.type(node.props));
  return [{ ...node, children: expand(node.props.children) }];
}

function walk(nodes, visit) {
  for (const node of nodes) {
    if (typeof node === "string") continue;
    visit(node);
    walk(node.children ?? [], visit);
  }
}

function find(nodes, predicate) {
  const found = [];
  walk(nodes, (node) => {
    if (predicate(node)) found.push(node);
  });
  return found;
}

function textOf(node) {
  if (typeof node === "string") return node;
  return (node.children ?? []).map(textOf).join("");
}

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
    useCallback(fn) {
      cursor++;
      return fn;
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

/** react-native 의 움직임 흉내. 시작한 움직임을 적어 둔다. */
function animatedMock() {
  const started = [];
  class Value {
    constructor(value) {
      this.value = value;
    }
    setValue(value) {
      this.value = value;
    }
    stopAnimation() {}
    interpolate(config) {
      return { of: this, ...config };
    }
  }
  return {
    started,
    Animated: {
      Value,
      View: "Animated.View",
      timing: (value, config) => ({ start: () => started.push({ value, config }), stop: () => undefined }),
    },
    Easing: { bezier: (...curve) => ({ bezier: curve }) },
  };
}

// ── 첫 만남 카드 ─────────────────────────────────────────────────────────────

function cardHarness({ reduce = false } = {}) {
  const runtime = hookRuntime();
  const env = { reduce, focused: true };
  const runs = [];
  const stops = [];
  const chosen = [];
  const announced = [];
  const { Animated, Easing, started } = animatedMock();
  const module = compile("../components/invitation/InvitationFirstMeeting.tsx", {
    react: runtime.react,
    "react/jsx-runtime": jsxRuntime,
    "react-native": {
      AccessibilityInfo: {
        announceForAccessibilityWithOptions: (text, options) => announced.push([text, options]),
        announceForAccessibility: (text) => announced.push([text]),
      },
      Animated,
      Easing,
      Platform: { OS: "ios" },
      ScrollView: "ScrollView",
      StyleSheet: { create: (styles) => styles },
      View: "View",
    },
    // 화면이 보일 때 부른다(로그인 화면을 위에 쌓으면 떠난 것으로 본다). 훅 흉내의 효과로 본다.
    "expo-router": {
      useFocusEffect: (callback) => runtime.react.useEffect(() => (env.focused ? callback() : undefined), [callback, env.focused]),
    },
    "@hanbang/shared/invitation": shared,
    "@/components/ui/AppText": { Text: "Text" },
    "@/components/ui/AmoraOrb": { default: "AmoraOrb", useReduceMotion: () => env.reduce },
    "./InvitationButton": { default: "InvitationButton" },
    "./firstMeetingConversation.mjs": {
      runFirstMeeting: (options) => {
        runs.push(options);
        return {
          choose: (kind, value) => {
            chosen.push([kind, value]);
            return true;
          },
          stop: () => stops.push(options),
        };
      },
    },
    "./invitationStyle": {
      em: (size, value) => size * value,
      glass: { startCard: "glass" },
      lineHeight: (size, ratio) => size * ratio,
      palette: { stone: "stone" },
      typo: { serif: {}, sans: {} },
    },
  });
  const handlers = { continued: 0, example: 0, began: 0, answered: [] };
  const props = {
    orbTop: 146,
    orbSize: 150,
    cardMaxHeight: 520,
    cardPaddingBottom: 22,
    onContinue: () => (handlers.continued += 1),
    onExample: () => (handlers.example += 1),
    onBeginAnswers: () => (handlers.began += 1),
    onAnswered: (stage, timing) => handlers.answered.push([stage, timing]),
  };
  const voice = [];
  const draw = () => {
    const nodes = expand(runtime.render(module.default, props));
    const [orb] = find(nodes, (node) => node.type === "AmoraOrb");
    if (orb) orb.props.voiceRef.current = { pulse: (strength) => voice.push(["pulse", strength]), ripple: (strength) => voice.push(["ripple", strength]) };
    const sayings = find(nodes, (node) => node.type === "Text" && node.props.accessible === true);
    return {
      nodes,
      orb,
      labels: sayings.map((node) => node.props.accessibilityLabel),
      visible: sayings.map(textOf),
      buttons: find(nodes, (node) => node.type === "InvitationButton"),
      pops: find(nodes, (node) => node.type === "Pop"),
    };
  };
  return { env, runs, stops, chosen, announced, started, handlers, voice, draw, runtime, props };
}

test("the card opens with both greeting lines read in full while no letter is visible yet, and nothing to press", () => {
  const harness = cardHarness();
  const view = harness.draw();
  assert.deepEqual(view.labels, [...COPY.greeting], "화면 읽기 프로그램은 처음부터 문장 전체를 읽는다");
  assert.deepEqual(view.visible, ["", ""], "들어오자마자 글자가 보였다");
  assert.equal(view.buttons.length, 0, "답하기 전에 단추가 나왔다");
  // 오브: 시작 화면이 정한 크기, 바로 위 로고에 이름이 있어 읽지 않는다, 처음엔 조용하다.
  assert.equal(view.orb.props.size, 150);
  assert.equal(view.orb.props.decorative, true);
  assert.equal(view.orb.props.mood, "calm");
  // 카드는 읽기 묶음이 아니다(accessible 이면 안의 칩·단추를 화면 읽기로 누를 수 없다).
  const [card] = find(view.nodes, (node) => node.type === "View" && Array.isArray(node.props.style)
    && node.props.style.some((style) => style && style.maxHeight === 520));
  assert.ok(card, "카드를 못 찾았다");
  assert.equal(card.props.accessible, undefined);
  assert.equal(card.props.accessibilityLabel, undefined);
  // 대화 칸은 새 줄이 생길 때도, 칩·마지막 단추가 나타나 칸이 줄 때도 맨 아래를 보인다(마지막 줄이 단추 위에서 잘리지 않게).
  const [thread] = find(view.nodes, (node) => node.type === "ScrollView");
  const scrolled = [];
  thread.props.ref.current = { scrollToEnd: (options) => scrolled.push(options) };
  thread.props.onContentSizeChange(320, 400);
  thread.props.onLayout({ nativeEvent: { layout: { height: 200 } } });
  assert.deepEqual(scrolled, [{ animated: false }, { animated: false }]);
  harness.runtime.unmount();
});

test("the orb blooms in with the shared entrance values, and does not move at all with reduce motion", () => {
  const moving = cardHarness();
  moving.draw();
  const orbIn = moving.started.find((entry) => entry.config.delay === ENTRANCE.orbInDelayMs);
  assert.ok(orbIn, "오브가 피어나지 않는다");
  assert.equal(orbIn.config.duration, ENTRANCE.orbInMs);
  assert.deepEqual(orbIn.config.easing, { bezier: [...ENTRANCE.orbInEase] });
  assert.equal(orbIn.config.useNativeDriver, true);
  const [wrapper] = find(moving.draw().nodes, (node) => node.type === "Animated.View");
  const scale = wrapper.props.style.find((style) => style && style.transform).transform[0].scale;
  assert.deepEqual(scale.outputRange, [ENTRANCE.orbInScale, 1]);
  moving.runtime.unmount();

  const still = cardHarness({ reduce: true });
  still.draw();
  assert.equal(still.started.length, 0, "움직임 줄이기인데 나타나는 움직임을 돌렸다");
  still.runtime.unmount();
});

test("the conversation runs on the shared script and the shared timing, and reads reduce motion as it goes", () => {
  const random = mock.method(Math, "random", () => 0.5);
  try {
    const harness = cardHarness();
    harness.draw();
    assert.equal(harness.runs.length, 1);
    const [{ script, timing, isReducedMotion }] = harness.runs;
    assert.equal(timing, meeting.FIRST_MEETING_VOICE_TIMING);
    assert.deepEqual([...script.greeting], [...COPY.greeting]);
    for (const stage of ["start", "researching", "booked"]) {
      assert.deepEqual([...script.replies(stage)], [...COPY.stageReplies[stage]]);
      assert.equal(script.stageAnswer(stage), copy.FIRST_CHAT_COPY.stages.find((option) => option.id === stage).answer);
    }
    for (const option of COPY.timings) assert.equal(script.timingAnswer(option.id), option.answer);
    assert.deepEqual([...script.closing("unknown")], [COPY.closeUnknown, COPY.handoff]);
    assert.deepEqual([...script.closing("this-year")], [COPY.closeKnown, COPY.handoff]);
    assert.deepEqual(script.lineSteps(COPY.greeting[0]), meeting.firstMeetingLineSteps(COPY.greeting[0], () => 0.5));
    assert.equal(isReducedMotion(), false);
    harness.env.reduce = true;
    harness.draw();
    assert.equal(isReducedMotion(), true, "말하는 도중 켠 움직임 줄이기를 못 읽는다");
    harness.draw();
    assert.equal(harness.runs.length, 1, "다시 그릴 때마다 대화를 새로 돌렸다");
    harness.runtime.unmount();
    assert.equal(harness.stops.length, 1, "떠날 때 대화를 멈추지 않았다");
  } finally {
    random.mock.restore();
  }
});

test("signals draw the conversation: letters, my answers, chips with their group name, then the two last buttons", () => {
  const harness = cardHarness();
  harness.draw();
  const { on } = harness.runs[0];

  on.reveal(0, 3);
  on.mood("speaking");
  let view = harness.draw();
  assert.equal(view.visible[0], Array.from(COPY.greeting[0]).slice(0, 3).join(""));
  assert.equal(view.labels[0], COPY.greeting[0], "글자가 늘어도 읽는 문장은 그대로다");
  assert.equal(view.orb.props.mood, "speaking");
  on.speak(COPY.greeting);
  assert.deepEqual(harness.announced, [[COPY.greeting.join(" "), { queue: true }]], "한 차례의 줄을 한 번에, 읽던 말 뒤에 알린다");
  // 로그인 화면을 위에 쌓아 열면 아래 대화는 이어 가도 알리지 않는다.
  harness.env.focused = false;
  harness.draw();
  on.speak(COPY.stageReplies.start);
  assert.equal(harness.announced.length, 1, "보이지 않는 화면의 말을 알렸다");
  harness.env.focused = true;
  harness.draw();
  on.speak(COPY.stageReplies.booked);
  assert.deepEqual(harness.announced.at(-1), [COPY.stageReplies.booked.join(" "), { queue: true }], "돌아오면 다시 알린다");
  on.ripple();
  on.pulse(0.8);
  assert.deepEqual(harness.voice, [["ripple", undefined], ["pulse", 0.8]]);

  on.ask("stage");
  view = harness.draw();
  assert.deepEqual(view.buttons.map((button) => button.props.label), copy.FIRST_CHAT_COPY.stages.map((option) => option.label));
  assert.deepEqual(
    view.buttons.map((button) => button.props.accessibilityLabel),
    copy.FIRST_CHAT_COPY.stages.map((option) => `${COPY.stageGroup} ${option.label}`),
  );
  assert.ok(view.buttons.every((button) => button.props.variant === "outline" && button.props.height === 42));
  assert.deepEqual(view.pops.map((pop) => pop.props.delayMs), [0, 60, 110], "칩이 하나씩 올라오는 간격");
  view.buttons[1].props.onPress();
  assert.deepEqual(harness.chosen, [["stage", "researching"]]);

  on.forget();
  assert.equal(harness.handlers.began, 1);
  on.ask(null);
  on.line({ id: 2, who: "you", text: copy.FIRST_CHAT_COPY.stages[1].answer, shown: 12 });
  view = harness.draw();
  assert.equal(view.buttons.length, 0, "고른 뒤에도 칩이 남았다");
  const bubble = view.pops.find((pop) => textOf(pop) === copy.FIRST_CHAT_COPY.stages[1].answer);
  assert.ok(bubble, "내 답이 말풍선으로 나오지 않았다");
  assert.equal(find(view.nodes, (node) => node.props.accessible === true).length, 2, "내 답은 아모라의 말로 읽히지 않는다");

  on.line({ id: 3, who: "amora", text: COPY.stageReplies.researching[0], shown: 0 });
  on.ask("timing");
  view = harness.draw();
  assert.deepEqual(view.labels.at(-1), COPY.stageReplies.researching[0]);
  assert.equal(view.visible.at(-1), "");
  assert.deepEqual(view.buttons.map((button) => button.props.label), COPY.timings.map((option) => option.label));
  assert.deepEqual(view.buttons.map((button) => button.props.accessibilityLabel), COPY.timings.map((option) => `${COPY.timingGroup} ${option.label}`));
  view.buttons[3].props.onPress();
  assert.deepEqual(harness.chosen.at(-1), ["timing", "unknown"]);

  on.remember("researching", "unknown");
  assert.deepEqual(harness.handlers.answered, [["researching", "unknown"]]);
  on.ask(null);
  on.done();
  view = harness.draw();
  const [next, example] = view.buttons;
  assert.equal(next.props.label, COPY.continue);
  assert.equal(next.props.variant, "ink");
  assert.equal(next.props.height, 56);
  assert.equal(example.props.label, copy.START_COPY.example);
  next.props.onPress();
  example.props.onPress();
  assert.equal(harness.handlers.continued, 1);
  assert.equal(harness.handlers.example, 1);
  harness.runtime.unmount();
});

// ── 시작 화면 ───────────────────────────────────────────────────────────────

function startHarness({ insets = { top: 47, bottom: 34 } } = {}) {
  const runtime = hookRuntime();
  const { Animated, Easing } = animatedMock();
  const appear = [];
  const module = compile("../components/invitation/InvitationStart.tsx", {
    react: runtime.react,
    "react/jsx-runtime": jsxRuntime,
    "react-native": { Animated, Image: "Image", StyleSheet: { create: (styles) => styles }, View: "View", Easing },
    "react-native-safe-area-context": { useSafeAreaInsets: () => insets },
    "@hanbang/shared/invitation": shared,
    "@/components/ui/AppText": { Text: "Text" },
    "./InvitationButton": { default: "InvitationButton" },
    "./InvitationFirstMeeting": {
      default: "InvitationFirstMeeting",
      useAppear: (options) => {
        appear.push(options);
        return new Animated.Value(1);
      },
    },
    "./invitationPhotos": { INVITATION_BACKDROP: "backdrop" },
    "./invitationStyle": {
      em: (size, value) => size * value,
      glass: { tagline: "tagline" },
      palette: { blush: "blush", white: "white" },
      photoFill: {},
      typo: { numeralMediumItalic: {}, sans: {} },
    },
  });
  const calls = { start: 0, example: 0 };
  const props = {
    onStart: () => (calls.start += 1),
    onExample: () => (calls.example += 1),
    onBeginAnswers: () => undefined,
    onAnswered: () => undefined,
  };
  const draw = () => expand(runtime.render(module.default, props));
  return { module, draw, calls, props, appear, runtime };
}

test("the start layout keeps the mockup's gap under the logo and lets the card grow up to 16 below the orb", () => {
  const { module } = startHarness();
  const layout = module.startScreenLayout;
  // 처음 그림: 화면 높이를 모르면 카드를 막지 않는다.
  assert.deepEqual(layout(null, 64), { orbTop: 146, orbSize: 150, cardMaxHeight: undefined });
  // 390×844(표시줄 47): 로고 위 64, 오브 위 146(시안의 128 - 46 = 82 아래), 카드는 844 - 12 - 146 - 150 - 16.
  assert.deepEqual(layout(844, 64), { orbTop: 146, orbSize: 150, cardMaxHeight: 520 });
  // 표시줄이 높으면 그만큼 내린다.
  assert.deepEqual(layout(852, 76), { orbTop: 158, orbSize: 150, cardMaxHeight: 516 });
  // 작은 화면(667): 오브는 그대로, 카드 343.
  assert.deepEqual(layout(667, 64), { orbTop: 146, orbSize: 150, cardMaxHeight: 343 });
  // 더 작으면 카드에 300 을 남기고 오브를 줄인다.
  assert.deepEqual(layout(600, 64), { orbTop: 146, orbSize: 126, cardMaxHeight: 300 });
  // 오브가 72 보다 작아지면 오브를 뺀다.
  assert.deepEqual(layout(540, 64), { orbTop: 146, orbSize: 0, cardMaxHeight: 382 });
});

test("the start screen shows the logo as the heading, a login pill and the first meeting card with its place and handlers", () => {
  const harness = startHarness();
  let nodes = harness.draw();
  const [heading] = find(nodes, (node) => node.type === "Text" && node.props.accessibilityRole === "header");
  assert.equal(textOf(heading), copy.START_COPY.wordmark);
  assert.ok(nodes.map(textOf).join("").includes(copy.START_COPY.tagline));
  // 로고는 시안 값으로 떠오른다.
  assert.deepEqual(harness.appear[0], { durationMs: ENTRANCE.riseMs, ease: ENTRANCE.riseEase });

  const [logIn] = find(nodes, (node) => node.type === "InvitationButton");
  assert.equal(logIn.props.label, copy.START_COPY.logIn);
  assert.equal(logIn.props.variant, "glass");
  assert.equal(logIn.props.height, 34);
  logIn.props.onPress();
  assert.equal(harness.calls.start, 1, "로그인 알약이 로그인 화면을 열지 않는다");

  let [card] = find(nodes, (node) => node.type === "InvitationFirstMeeting");
  assert.equal(card.props.orbTop, 146);
  assert.equal(card.props.orbSize, 150);
  assert.equal(card.props.cardMaxHeight, undefined);
  assert.equal(card.props.cardPaddingBottom, 22);
  assert.equal(card.props.onContinue, harness.props.onStart);
  assert.equal(card.props.onExample, harness.props.onExample);
  assert.equal(card.props.onBeginAnswers, harness.props.onBeginAnswers);
  assert.equal(card.props.onAnswered, harness.props.onAnswered);

  // 화면 높이를 알면 카드가 오브 아래 16 까지만 자란다.
  const [root] = nodes;
  root.props.onLayout({ nativeEvent: { layout: { height: 844 } } });
  nodes = harness.draw();
  [card] = find(nodes, (node) => node.type === "InvitationFirstMeeting");
  assert.equal(card.props.cardMaxHeight, 520);

  // 읽는 순서: 로고 → 로그인 → 대화.
  const order = [];
  walk(nodes, (node) => {
    if (node.props.accessibilityRole === "header") order.push("logo");
    if (node.type === "InvitationButton") order.push("login");
    if (node.type === "InvitationFirstMeeting") order.push("card");
  });
  assert.deepEqual(order, ["logo", "login", "card"]);
});

test("the start screen no longer draws the old heading, body or start button; the first meeting replaces them", () => {
  const start = code("../components/invitation/InvitationStart.tsx");
  for (const gone of ["headingLines", "START_COPY.body", "START_COPY.start"]) {
    assert.ok(!start.includes(gone), `시작 화면이 아직 ${gone} 를 그린다`);
  }
  assert.match(start, /<InvitationFirstMeeting/u);
});

// ── 루트: 가입 전 답은 이 기기에만 ───────────────────────────────────────────

test("signed-out root: the start screen's answers go to this device only, cleared then remembered in the order they happened", () => {
  const index = code("../../app/index.tsx");
  const loginCase = index.slice(index.indexOf('case "login":'), index.indexOf('case "consent":'));
  assert.match(loginCase, /onBeginAnswers=\{\(\) => queueFirstMeetingWrite\(\(\) => clearFirstMeetingAnswers\(AsyncStorage\)\)\}/u);
  assert.match(
    loginCase,
    /onAnswered=\{\(stage, timing\) => queueFirstMeetingWrite\(\(\) => rememberFirstMeetingAnswers\(AsyncStorage, stage, timing\)\)\}/u,
  );
  // 지우기와 남기기는 한 줄로 이어 누른 순서대로 일어난다.
  assert.match(index, /firstMeetingWrites\.current = firstMeetingWrites\.current\.then\(write\);/u);
  assert.match(index, /import \{ clearFirstMeetingAnswers, rememberFirstMeetingAnswers \} from "@\/lib\/firstMeetingAnswers";/u);
});

// ── 라운지: 첫 대화가 이어 받는다 ──────────────────────────────────────────────

test("the lounge reads the device answers once per person and hands them to the first chat, saved values first", () => {
  const lounge = code("../../app/(tabs)/lounge.tsx");
  assert.match(
    lounge,
    /void readFirstMeetingAnswers\(AsyncStorage\)\.then\(\(answers\) => \{\s*if \(!active\)\s*return;\s*setFirstMeeting\(\{\s*owner,\s*carry: answers \? firstChatCarryOver\(answers, Date\.now\(\)\) : null,\s*fresh: answeredFirstMeetingThisRun\(owner\),\s*\}\);\s*\}\);/u,
  );
  // 한 번만, 저장된 값과 첫 만남의 답을 둘 다 읽은 뒤에 옮긴다.
  assert.match(lounge, /if \(!conditions \|\| firstMeeting === null \|\| answersSeededRef\.current\)\s*return;/u);
  // 저장된 값이 이긴다: 단계는 비어 있을 때만, 시기는 달(정한 예식일 포함)이 없을 때만.
  assert.match(lounge, /const stageCarried = carry !== null && seeded\.stage === null;/u);
  assert.match(lounge, /carry !== null && carry\.askWhen !== null && seeded\.month === null/u);
  assert.match(lounge, /setAnswers\(stageCarried \? \{ \.\.\.seeded, stage: carry\.stage \} : seeded\);/u);
  // 첫 화면은 그 읽기를 기다린다(첫 대화가 이어 받기 전 모습으로 잠깐 비치지 않게).
  assert.match(
    lounge,
    /\|\| firstChatSkip === "checking"\s*\|\| homeVoice === null\s*\|\| firstMeeting === null\) \{\s*return <InvitationStateScreen busy\s*\/>;/u,
  );
  // 이번에 앱을 연 동안 시작 화면에서 답하고 들어왔으면 건너뛴 적이 있어도 첫 대화를 연다(웹의 ?conditions=1 과 같다). 며칠 뒤 같은
  // 기기로 들어온 다른 계정의 건너뛰기는 그대로 둔다.
  assert.match(lounge, /const firstMeetingWaiting = firstMeeting\.owner === owner && firstMeeting\.carry !== null && firstMeeting\.fresh;/u);
  assert.match(lounge, /\(firstChatRequested \|\| firstChatSkip === "not_skipped" \|\| firstMeetingWaiting\)/u);
  // 첫 대화에 이어 받은 말과 고칠게요를 넘긴다. 이어 받는 동안 연도는 그 시기의 해다.
  assert.match(lounge, /onEdit=\{editFirstChat\}/u);
  assert.match(lounge, /greeting: firstChatCarried\.greeting \?\? FIRST_CHAT_COPY\.greeting,/u);
  assert.match(lounge, /const firstChatYear = wedding\?\.year\s*\?\? timingCarried\?\.year\s*\?\?/u);
});

test("the lounge forgets the device answers once the first chat used them, or when there is nothing left to ask", () => {
  const lounge = code("../../app/(tabs)/lounge.tsx");
  const forget = lounge.slice(lounge.indexOf("const forgetFirstMeeting = useCallback"), lounge.indexOf("const skipFirstChat"));
  assert.match(forget, /void clearFirstMeetingAnswers\(AsyncStorage\);/u);
  assert.match(forget, /setFirstChatCarried\(null\);/u);
  // 건너뛰기(뒤로·나중에 할게요)와 저장(새로 고른 것이 없을 때 포함) 모두에서.
  const skip = lounge.slice(lounge.indexOf("const skipFirstChat"), lounge.indexOf("const timingCarried"));
  assert.match(skip, /forgetFirstMeeting\(\);/u);
  const confirm = lounge.slice(lounge.indexOf("const confirmFirstChat"), lounge.indexOf("}, [liveOwner, conditions, firstChatSaving"));
  assert.equal(confirm.match(/forgetFirstMeeting\(\);/gu)?.length, 2);
  assert.ok(confirm.indexOf("if (!result.ok)") < confirm.lastIndexOf("forgetFirstMeeting();"), "저장에 실패해도 지운다");
  // 조건이 이미 다 있으면(상대가 먼저 정했을 수도 있다) 이어 받을 곳이 없으니 지운다.
  assert.match(lounge, /const conditionsComplete = conditions !== null && conditions\.missing\.length === 0;/u);
  assert.match(lounge, /if \(conditionsComplete\)\s*void clearFirstMeetingAnswers\(AsyncStorage\);/u);
  // 고칠게요: 좁힌 시기만 거두고 그 안에서 고른 달을 비운다.
  const edit = lounge.slice(lounge.indexOf("const editFirstChat"), lounge.indexOf("}, [timingCarried]);"));
  assert.match(edit, /if \(!timingCarried\)\s*return;/u);
  assert.match(edit, /\{ \.\.\.current, timing: null \}/u);
  // 좁힌 목록에서 고른 달만 비운다("아직 몰라요"는 원래 목록에서 골랐다).
  assert.match(edit, /if \(timingCarried\.months !== null\) \{\s*setAnswers\(\(current\) => \(current\.monthChosen \? \{ \.\.\.current, month: null, monthChosen: false \} : current\)\);/u);
});

// ── 첫 대화: 이어 받은 말과 좁힌 달 ─────────────────────────────────────────

function firstChatHarness() {
  const runtime = hookRuntime();
  const module = compile("../components/invitation/InvitationFirstChat.tsx", {
    react: runtime.react,
    "react/jsx-runtime": jsxRuntime,
    "react-native": { Pressable: "Pressable", ScrollView: "ScrollView", StyleSheet: { create: (styles) => styles }, View: "View" },
    "react-native-safe-area-context": { useSafeAreaInsets: () => ({ top: 47, bottom: 34 }) },
    "@hanbang/shared/invitation": shared,
    "@/components/ui/AppText": { Text: "Text" },
    "@/components/ui/AmoraOrb": { default: "AmoraOrb" },
    "./InvitationBackButton": { default: "InvitationBackButton" },
    "./InvitationButton": { default: "InvitationButton" },
    "./InvitationCard": { default: "InvitationCard" },
    "./InvitationTabBar": { invitationTabBarClearance: () => 80 },
    "./invitationStyle": {
      hitSlopFor: () => undefined,
      lineHeight: (size, ratio) => size * ratio,
      opaqueScroll: {},
      palette: {},
      paragraph17: { paragraph: 17 },
      shadow: {},
      typo: { sans: {}, numeralMedium: {} },
    },
  });
  const edits = [];
  const live = {
    stage: "start",
    month: null,
    regions: [],
    region: null,
    guests: null,
    onStage: () => undefined,
    onMonth: () => undefined,
    onRegion: () => undefined,
    onGuests: () => undefined,
    onConfirm: () => undefined,
    canConfirm: false,
    saving: false,
    failed: false,
    onLater: () => undefined,
  };
  const draw = (extra = {}) => expand(runtime.render(module.default, {
    model: { year: 2027, region: "", guests: 0, names: { first: "민지", second: "준호" } },
    onBack: () => undefined,
    onNavigate: () => undefined,
    live,
    withTabBar: true,
    onEdit: () => edits.push("edit"),
    ...extra,
  }));
  return { draw, edits };
}

const paragraphs = (nodes) => find(nodes, (node) => node.type === "Text" && node.props.style?.paragraph === 17).map(textOf);
const MONTH_LABELS = new Set(Array.from({ length: 12 }, (_, index) => copy.FIRST_CHAT_COPY.monthLabel(index + 1)));
/** 달 고르기의 한 줄: 달 단추를 바로 아래에 둔 View. */
const monthRows = (nodes) => find(nodes, (node) => node.type === "View"
  && node.children.some((child) => typeof child !== "string" && child.type === "Pressable" && MONTH_LABELS.has(textOf(child))));

test("the first chat draws the carried greeting, question and narrowed months, keeping quarter-width cells", () => {
  const harness = firstChatHarness();
  // 이어 받은 것이 없으면 원래 문장과 여덟 달이다.
  let nodes = harness.draw();
  assert.ok(paragraphs(nodes).includes(copy.FIRST_CHAT_COPY.greeting));
  assert.ok(paragraphs(nodes).includes(copy.FIRST_CHAT_COPY.askWhen));
  let rows = monthRows(nodes);
  assert.deepEqual(rows.map((row) => row.children.length), [4, 4]);

  // 시작 화면에서 "내년 상반기"를 골랐다(한국 2026-12-04): 상반기 네 달만, 물음은 그 시기를 되읽는다.
  const carry = meeting.firstChatCarryOver(
    { stage: "start", timing: { kind: "first-half", year: 2027 }, savedAt: Date.UTC(2026, 11, 4, 3) },
    Date.UTC(2026, 11, 4, 3),
  );
  nodes = harness.draw({ carried: { greeting: carry.greeting, askWhen: carry.askWhen, months: carry.months } });
  assert.ok(paragraphs(nodes).includes(meeting.FIRST_CHAT_CARRY_COPY.greeting));
  assert.ok(paragraphs(nodes).includes(meeting.FIRST_CHAT_CARRY_COPY.askMonth("내년 상반기")));
  rows = monthRows(nodes);
  assert.equal(rows.length, 1);
  assert.deepEqual(find(rows, (node) => node.type === "Pressable").map(textOf), [3, 4, 5, 6].map((month) => copy.FIRST_CHAT_COPY.monthLabel(month)));

  // "올해 안"을 12월에 골랐다: 남은 달 하나지만 칸 너비는 넷 중 하나다(빈칸 셋).
  nodes = harness.draw({ carried: { greeting: copy.FIRST_CHAT_COPY.greeting, askWhen: "질문", months: [12] } });
  rows = monthRows(nodes);
  assert.deepEqual(rows.map((row) => row.children.length), [4]);
  assert.equal(find(rows, (node) => node.type === "Pressable").length, 1);

  // 좁힌 목록이 비어 오면 고를 달이 없어지지 않게 원래 여덟 달이다.
  rows = monthRows(harness.draw({ carried: { greeting: copy.FIRST_CHAT_COPY.greeting, askWhen: null, months: [] } }));
  assert.equal(find(rows, (node) => node.type === "Pressable").length, copy.FIRST_CHAT_COPY.months.length);

  // 고칠게요: 부모에게 알리고(좁힌 달을 되돌린다) 위로 올라간다.
  const [edit] = find(nodes, (node) => node.type === "InvitationButton" && node.props.label === copy.FIRST_CHAT_COPY.edit);
  edit.props.onPress();
  assert.deepEqual(harness.edits, ["edit"]);
});
