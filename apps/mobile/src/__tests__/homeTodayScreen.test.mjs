// 앱 홈의 오늘(2026-12-03 구슬 시안 ③, 2026-12-04 파운더 "앱 시작"). 리드 원문: "홈 네 칸(packages/shared 의 homeToday
// 규칙 그대로, 빈 칸은 숨기기, 하루 한 번 말한 날은 기기 저장소에 사람별 한국 날짜만)".
//   - 칸 그리기(`HomeToday`)는 진짜 공유 계약으로 만든 모델을 그려 본다.
//   - 말하는 구슬(`HomeTodayVoice`)은 작은 훅 흉내로 그려 말하기 실행기와 이어진 모양을 본다.
//   - 라운지(`lounge.tsx`)는 커서 렌더러 없이 소스로 이어진 모양을 본다(이 저장소의 앱 화면 시험 방식).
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
const orbVoice = compile(`${SHARED}orbVoice.ts`);
const shared = {
  ...copy,
  ...copyStates,
  ...orbVoice,
  ...compile(`${SHARED}homeToday.ts`, { "./copy": copy, "./copyStates": copyStates, "./orbVoice": orbVoice }),
};
const tokens = compile("../../../../packages/design-tokens/src/invitation.ts");

const jsx = (type, props, key) => ({ type, props: props ?? {}, key: key ?? null });
const jsxRuntime = { jsx, jsxs: jsx, Fragment: "Fragment" };

/** 함수 부품을 펼친 그림 나무에서 노드를 모은다(훅이 없는 부품만). */
function expand(node) {
  if (Array.isArray(node)) return node.flatMap(expand);
  if (node === null || node === undefined || typeof node === "boolean") return [];
  if (typeof node === "string" || typeof node === "number") return [String(node)];
  // Pressable 의 자식 함수(({ pressed }) => …)는 누르지 않은 모습으로 펼친다.
  if (typeof node === "function") return expand(node({ pressed: false }));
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

// ── 칸 그리기 ───────────────────────────────────────────────────────────────

const stylePalette = { goldInk: "gold", white: "white", stepNow: "step-now", muted: "muted" };
const homeTodayModule = compile("../components/invitation/HomeToday.tsx", {
  "react/jsx-runtime": jsxRuntime,
  "react-native": { Pressable: "Pressable", StyleSheet: { create: (styles) => styles }, View: "View" },
  "@/components/ui/AppText": { Text: "Text" },
  "./HomeTodayVoice": { default: "HomeTodayVoice" },
  "./InvitationHome": { OwnerTag: "OwnerTag" },
  "./invitationStyle": {
    em: (size, value) => size * value,
    lineHeight: (size, ratio) => size * ratio,
    palette: stylePalette,
    shadow: { ring: "ring" },
    typo: { sans: {}, sansMedium: {} },
  },
});

const ROWS = [
  { key: "conditions", number: "01", title: "조건", sub: "", state: "done", optional: false, off: false },
  { key: "venue", number: "02", title: "웨딩홀 상담과 계약", sub: "조건에 맞는 홀부터 비교해요", state: "now", optional: false, off: false },
  { key: "families", number: "04", title: "첫인사와 상견례", sub: "홀과 같이 진행해도 돼요", state: "next", optional: true, off: false },
];
const SHARED_ACTION = { id: "action-a", title: "웨딩홀 투어 날짜 잡기", sub: "12월 20일까지", owner: { kind: "together" }, target: "journey" };
const PERSON_ACTION = { id: "action-b", title: "양가 인사 순서 정하기", sub: null, owner: { kind: "person", name: "준호" }, target: null };

function homeResponse(decisions, degraded = []) {
  return { home: { decisions }, degraded };
}

function drawHome(model, extra = {}) {
  const navigation = [];
  const lead = { id: shared.ASK_CONDITIONS_DECISION.id, onPress: () => navigation.push("first-chat") };
  const onSpeakStart = () => undefined;
  const tree = homeTodayModule.default({
    model,
    onNavigate: (route) => navigation.push(route),
    lead,
    decideStatus: jsx("Text", { children: copyStates.HOME_STATE_COPY.decisionsUnavailable }),
    speak: true,
    onSpeakStart,
    ...extra,
  });
  return { nodes: expand(tree), navigation, lead, onSpeakStart };
}

test("the home today draws the shared model: the orb's lines, then the cells in order with the lead row first", () => {
  const model = shared.buildLoungeHomeToday({
    viewerName: "민지",
    home: homeResponse([SHARED_ACTION, PERSON_ACTION]),
    journeyRows: ROWS,
    lead: shared.ASK_CONDITIONS_DECISION,
  });
  const { nodes, navigation, onSpeakStart } = drawHome(model);
  const [voice] = find(nodes, (node) => node.type === "HomeTodayVoice");
  assert.deepEqual(voice.props.lines, [shared.HOME_TODAY_COPY.greeting("민지"), shared.HOME_TODAY_COPY.focus(copyStates.ASK_CONDITIONS_COPY.title)]);
  assert.equal(voice.key, voice.props.lines.join("\n"), "줄이 바뀌면 새로 그린다");
  assert.equal(voice.props.speak, true);
  assert.equal(voice.props.orbSize, 44);
  assert.equal(voice.props.onStart, onSpeakStart);

  const headings = find(nodes, (node) => node.props.accessibilityRole === "header").map(textOf);
  assert.deepEqual(headings, ["지금 정할 일", "아모라가 준비한 것", "다음 안내"], "답변을 기다리는 일은 비어 있어 숨는다");

  const rows = find(nodes, (node) => node.type === "Pressable" || (node.type === "View" && Array.isArray(node.props.style) && node.props.style.length === 2));
  const titles = rows.map((row) => textOf(find([row], (node) => node.type === "Text")[0]));
  assert.deepEqual(titles, [
    copyStates.ASK_CONDITIONS_COPY.title,
    SHARED_ACTION.title,
    PERSON_ACTION.title,
    copy.HOME_COPY.nav.journey,
    "첫인사와 상견례",
  ]);
  // 맨 앞 줄만 지금 단계 색으로 칠한다(오늘의 한 가지).
  assert.equal(rows[0].props.style[1].backgroundColor, "step-now");
  assert.ok(rows.slice(1).every((row) => row.props.style[1].backgroundColor === "white"));
  // 꼬리표는 정할 것에만 붙는다(함께·이름).
  assert.deepEqual(find(nodes, (node) => node.type === "OwnerTag").map((node) => node.props.owner), [
    { kind: "together" },
    { kind: "together" },
    { kind: "person", name: "준호" },
  ]);
  // 앞줄은 첫 대화를 열고, 갈 곳이 있는 줄은 그 화면으로 가며, 갈 곳이 없는 줄은 누를 수 없다.
  rows[0].props.onPress();
  rows[1].props.onPress();
  rows[3].props.onPress();
  rows[4].props.onPress();
  assert.deepEqual(navigation, ["first-chat", "journey", "journey", "journey"]);
  assert.equal(rows[2].type, "View");
  assert.ok(rows.filter((row) => row.type === "Pressable").every((row) => row.props.accessibilityRole === "button"));
  // 웨딩홀 단계 설명은 다음 안내로 올리지 않는다(운영에 홀 자료가 없다). 다음 단계 설명은 그대로다.
  const text = nodes.map(textOf).join("");
  assert.ok(text.includes("지금은 웨딩홀 상담과 계약 차례예요"));
  assert.ok(text.includes("홀과 같이 진행해도 돼요"));
});

test("when the decisions could not be read, the orb says nothing and the first cell carries the notice instead of rows", () => {
  const model = shared.buildLoungeHomeToday({ viewerName: "민지", home: homeResponse([], ["decisions"]), journeyRows: [], lead: null });
  const { nodes } = drawHome(model);
  assert.equal(find(nodes, (node) => node.type === "HomeTodayVoice").length, 0);
  assert.deepEqual(find(nodes, (node) => node.props.accessibilityRole === "header").map(textOf), ["지금 정할 일"]);
  assert.ok(nodes.map(textOf).join("").includes(copyStates.HOME_STATE_COPY.decisionsUnavailable));
  assert.equal(find(nodes, (node) => node.type === "Pressable").length, 0);
});

test("with nothing to decide the orb says so and no empty cell is drawn; the empty-line choice draws a promise-free line", () => {
  const quiet = shared.buildLoungeHomeToday({ viewerName: "민지", home: homeResponse([]), journeyRows: [], lead: null });
  const drawn = drawHome(quiet).nodes;
  assert.deepEqual(find(drawn, (node) => node.type === "HomeTodayVoice")[0].props.lines, [copyStates.HOME_STATE_COPY.noDecisions]);
  assert.equal(find(drawn, (node) => node.props.accessibilityRole === "header").length, 0);

  const lined = shared.buildLoungeHomeToday({ viewerName: "민지", home: homeResponse([SHARED_ACTION]), journeyRows: [], lead: null, emptyMode: "line" });
  const lines = drawHome(lined).nodes;
  assert.deepEqual(find(lines, (node) => node.props.accessibilityRole === "header").map(textOf), [
    "지금 정할 일",
    "아모라가 준비한 것",
    "답변을 기다리는 일",
    "다음 안내",
  ]);
  assert.equal(nodes(lines).filter((text) => text === shared.HOME_TODAY_COPY.emptyLine).length, 3);
});

function nodes(list) {
  const texts = [];
  walk(list, (node) => {
    for (const child of node.children ?? []) if (typeof child === "string") texts.push(child);
  });
  return texts;
}

test("the default is to hide empty cells, as the founder will be asked to confirm", () => {
  assert.equal(shared.HOME_TODAY_EMPTY_MODE, "hide");
});

// ── 말하는 구슬 ─────────────────────────────────────────────────────────────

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

function voiceHarness({ reduce = false, focused = true, appState = "active" } = {}) {
  const runtime = hookRuntime();
  const env = { reduce, focused, appState };
  const runs = [];
  const stops = [];
  const appStateModule = {
    get currentState() {
      return env.appState;
    },
  };
  const module = compile("../components/invitation/HomeTodayVoice.tsx", {
    react: runtime.react,
    "react/jsx-runtime": jsxRuntime,
    "react-native": { AppState: appStateModule, StyleSheet: { create: (styles) => styles }, View: "View" },
    "expo-router": {
      useFocusEffect: (callback) => runtime.react.useEffect(() => (env.focused ? callback() : undefined), [callback, env.focused]),
    },
    "@hanbang/design-tokens": tokens,
    "@hanbang/shared/invitation": shared,
    "@/components/ui/AppText": { Text: "Text" },
    "@/components/ui/AmoraOrb": { default: "AmoraOrb", useReduceMotion: () => env.reduce },
    "./homeTodaySpeech.mjs": {
      runHomeTodaySpeech: (options) => {
        runs.push(options);
        return () => stops.push(options);
      },
    },
    "./invitationStyle": { em: (size, value) => size * value, lineHeight: (size, ratio) => size * ratio, typo: { serif: {} } },
  });
  const calls = [];
  const voice = { pulse: (strength) => calls.push(["pulse", strength]), ripple: (strength) => calls.push(["ripple", strength]) };
  const draw = (props) => {
    const nodesDrawn = expand(runtime.render(module.default, props));
    const [orb] = find(nodesDrawn, (node) => node.type === "AmoraOrb");
    orb.props.voiceRef.current = voice;
    const lineViews = find(nodesDrawn, (node) => node.type === "View" && typeof node.props.accessibilityLabel === "string");
    return {
      orb,
      lineViews,
      typed: lineViews.map((view) => textOf(view.children[1])),
      reserved: lineViews.map((view) => textOf(view.children[0])),
    };
  };
  return { env, runs, stops, calls, draw, runtime };
}

const LINES = ["민지 님, 오늘은 하나만 정하면 돼요.", "웨딩홀 투어 날짜 잡기부터 해요."];

test("already spoken today: the words are all there, the orb is calm and nothing runs", () => {
  const harness = voiceHarness();
  const view = harness.draw({ lines: LINES, speak: false, orbSize: 44 });
  assert.deepEqual(view.typed, LINES);
  assert.equal(view.orb.props.mood, "calm");
  assert.equal(harness.runs.length, 0);
});

test("first visit of the day: the words start empty and the shared steps run with the 0.9s and 0.15s waits", () => {
  const random = mock.method(Math, "random", () => 0.5);
  try {
    const harness = voiceHarness();
    const view = harness.draw({ lines: LINES, speak: true, orbSize: 44 });
    assert.deepEqual(view.typed, ["", ""]);
    assert.deepEqual(view.reserved, LINES, "다 말한 글만큼 자리를 미리 잡는다");
    assert.equal(harness.runs.length, 1);
    const [options] = harness.runs;
    assert.equal(options.startDelayMs, 900);
    assert.equal(options.reducedStartDelayMs, 150);
    assert.deepEqual(options.steps, shared.homeTodaySpeechSteps(LINES));
  } finally {
    random.mock.restore();
  }
});

test("the orb speaks only when this screen is in front and the app is not in the background", () => {
  const harness = voiceHarness();
  harness.draw({ lines: LINES, speak: true, orbSize: 44 });
  const [options] = harness.runs;
  assert.equal(options.canSpeak(), true);
  harness.env.appState = "background";
  assert.equal(options.canSpeak(), false);
  harness.env.appState = "active";

  const unfocused = voiceHarness({ focused: false });
  unfocused.draw({ lines: LINES, speak: true, orbSize: 44 });
  assert.equal(unfocused.runs[0].canSpeak(), false);
});

test("the start signal reaches the latest onStart, once the orb really starts", () => {
  const harness = voiceHarness();
  const started = [];
  harness.draw({ lines: LINES, speak: true, orbSize: 44, onStart: () => started.push("first") });
  harness.draw({ lines: LINES, speak: true, orbSize: 44, onStart: () => started.push("latest") });
  assert.deepEqual(started, [], "그리기만 해서는 그날을 쓰지 않는다");
  harness.runs[0].onStart();
  assert.deepEqual(started, ["latest"]);
});

test("each step draws: line and sentence ripple softly, pulses breathe, letters appear line by line, then calm", () => {
  const harness = voiceHarness();
  harness.draw({ lines: LINES, speak: true, orbSize: 44 });
  const [options] = harness.runs;
  const { chat } = tokens.amoraOrb.voice;
  options.onStep({ kind: "line", line: 0 });
  options.onStep({ kind: "reveal", line: 0, count: 3 });
  options.onStep({ kind: "pulse" });
  options.onStep({ kind: "sentence" });
  let view = harness.draw({ lines: LINES, speak: true, orbSize: 44 });
  assert.equal(view.orb.props.mood, "speaking");
  assert.deepEqual(view.typed, [Array.from(LINES[0]).slice(0, 3).join(""), ""]);
  assert.deepEqual(harness.calls, [["ripple", chat.rippleStrength], ["pulse", chat.pulseStrength], ["ripple", chat.rippleStrength]]);
  options.onShowAll();
  options.onDone();
  view = harness.draw({ lines: LINES, speak: true, orbSize: 44 });
  assert.deepEqual(view.typed, LINES);
  assert.equal(view.orb.props.mood, "calm");
  options.onGlow();
  assert.deepEqual(harness.calls.at(-1), ["pulse", 1], "움직임 줄이기의 빛 한 번");
});

test("what was decided at the first draw holds: a later speak change neither restarts nor stops the run; leaving stops it", () => {
  const harness = voiceHarness();
  harness.draw({ lines: LINES, speak: true, orbSize: 44 });
  harness.draw({ lines: LINES, speak: false, orbSize: 44 });
  assert.equal(harness.runs.length, 1);
  assert.equal(harness.stops.length, 0);
  harness.runtime.unmount();
  assert.equal(harness.stops.length, 1);

  const quiet = voiceHarness();
  quiet.draw({ lines: LINES, speak: false, orbSize: 44 });
  quiet.draw({ lines: LINES, speak: true, orbSize: 44 });
  assert.equal(quiet.runs.length, 0, "오늘 이미 말했으면 나중에 말하라고 해도 말하지 않는다");
});

test("with reduce motion every word is shown before speaking, and screen readers hear each full line", () => {
  const harness = voiceHarness({ reduce: true });
  harness.draw({ lines: LINES, speak: true, orbSize: 44 });
  const view = harness.draw({ lines: LINES, speak: true, orbSize: 44 });
  assert.deepEqual(view.typed, LINES);
  assert.equal(harness.runs[0].isReducedMotion(), true);
  assert.deepEqual(view.lineViews.map((line) => line.props.accessibilityLabel), LINES);
  assert.ok(view.lineViews.every((line) => line.props.accessible === true), "누를 것이 없는 줄이라 하나로 묶어 읽는다");
});

// ── 라운지가 이어진 모양 ─────────────────────────────────────────────────────

test("the lounge builds the home today with the shared function and the shared lead row, from data it already reads", () => {
  const lounge = code("../../app/(tabs)/lounge.tsx");
  assert.match(lounge, /const homeToday = buildLoungeHomeToday\(\{\s*viewerName: data\.name,\s*home,\s*journeyRows: journey && journey\.owner === owner \? journey\.rows : \[\],\s*lead: conditionsMissing \? ASK_CONDITIONS_DECISION : null,\s*\}\);/u);
  assert.doesNotMatch(lounge, /\bbuildHomeToday\(/u, "칸 조립은 웹과 같은 공유 함수 하나로만 한다");
  // 준비 순서는 이미 있는 길(GET /api/invitation/journey)로 읽고, 읽은 사람을 함께 적는다.
  // 홈을 다시 읽을 때(당겨서 새로 고침, 조건 저장 뒤) 같이 다시 읽는다.
  assert.match(lounge, /void liveOwner\.api\.journey\(\)\.then\(\(result\) => \{\s*if \(active && result\.ok\)\s*setJourney\(\{ owner, rows: result\.data\.journey\.rows \}\);\s*\}\);\s*return \(\) => \{\s*active = false;\s*\};\s*\}, \[liveOwner, invitationVersion\]\);/u);
  // 홈의 오늘이 "두 분이 정할 것" 목록 자리를 맡는다.
  assert.match(lounge, /today=\{\s*<HomeToday\s+model=\{homeToday\}\s+onNavigate=\{navigate\}\s+lead=\{\{ id: ASK_CONDITIONS_DECISION\.id, onPress: openFirstChat \}\}/u);
  assert.doesNotMatch(lounge, /\bdecisionsNote=|\bleadDecision=/u);
});

test("the lounge reads the day once per person and writes it only when the orb really starts", () => {
  const lounge = code("../../app/(tabs)/lounge.tsx");
  assert.match(lounge, /void hasSpokenToday\(AsyncStorage, owner, todayYmdInKst\(\)\)\.then\(\(spoken\) => \{\s*if \(active\)\s*setHomeVoice\(\{ owner, allowed: !spoken, started: false \}\);\s*\}\);/u);
  assert.equal((lounge.match(/rememberSpokeToday\(/gu) ?? []).length, 1, "적는 곳은 한 곳뿐이다");
  const start = lounge.slice(lounge.indexOf("const handleHomeVoiceStart"), lounge.indexOf("}, [liveOwner]);", lounge.indexOf("const handleHomeVoiceStart")));
  assert.match(start, /void rememberSpokeToday\(AsyncStorage, owner, todayYmdInKst\(\)\);/u);
  assert.match(start, /setHomeVoice\(\(current\) => \(current && current\.owner === owner \? \{ \.\.\.current, started: true \} : current\)\);/u);
  assert.match(lounge, /const speakHome = homeVoice\.owner === owner && homeVoice\.allowed && !homeVoice\.started;/u);
  assert.match(lounge, /speak=\{speakHome\}\s+onSpeakStart=\{handleHomeVoiceStart\}/u);
  // 한국 날짜는 공유 도우미로만 구한다(UTC 로 자르면 한국 새벽 0~9시에 어제다).
  assert.doesNotMatch(lounge, /toISOString\(\)\.slice\(0, 10\)/u);
});

test("the home places today right under the notices; the example couple keeps the 11-17 list", () => {
  const home = code("../components/invitation/InvitationHome.tsx");
  assert.match(home, /\{notices\}\s*\{today\}\s*\{model\.update \?/u);
  assert.match(home, /\{today === undefined && \(rows\.length > 0 \|\| showDecisionsNote\) \?/u);
  assert.doesNotMatch(code("../../app/example/index.tsx"), /\btoday=/u);
});
