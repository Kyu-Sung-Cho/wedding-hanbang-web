// 앱 아모라 대화 머리의 말하는 오브(2026-12-03 구슬 시안 ②, 2026-12-04 파운더 "앱 시작"). 리드 원문: "대화 구슬이 글을 따라
// 움직이기(#544 와 같은 규칙: 생각할 때 빨리 돎, 글자 나올 때 숨, 문장 시작마다 물결, 0.6초 멎으면 조용, 움직임 줄이기면 빛만)".
// 규칙은 웹 대화와 같은 공유 계약(`orbSpeechCue`·`chatOrbBeat`·`chatOrbMood`)이다. 진동은 넣지 않는다(다음 앱 빌드와 함께).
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

function code(relative) {
  return ts.transpileModule(read(relative), {
    fileName: relative.endsWith(".tsx") ? "screen.tsx" : "screen.ts",
    compilerOptions: { jsx: ts.JsxEmit.Preserve, target: ts.ScriptTarget.ES2022, removeComments: true },
  }).outputText;
}

const orbVoice = compile("../../../../packages/shared/src/invitation/orbVoice.ts");
const tokens = compile("../../../../packages/design-tokens/src/invitation.ts");
const { chat } = tokens.amoraOrb.voice;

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
      const result = component(props);
      const run = queue;
      queue = [];
      for (const effect of run) effect();
      return result;
    },
  };
}

/** 대화 화면처럼 훅을 부르고, 오브 손잡이에 닿은 숨·물결을 모은다. 첫 그리기는 답을 받기 전이다. */
function chatOrb({ reduce = false } = {}) {
  const runtime = hookRuntime();
  const env = { reduce };
  const module = compile("../components/invitation/useChatOrbVoice.ts", {
    react: runtime.react,
    "@hanbang/design-tokens": tokens,
    "@hanbang/shared/invitation": orbVoice,
    "@/components/ui/AmoraOrb": { useReduceMotion: () => env.reduce },
  });
  const calls = [];
  const first = runtime.render(({ text }) => module.useChatOrbVoice(text), { text: null });
  first.voiceRef.current = {
    pulse: (strength) => calls.push(["pulse", strength]),
    ripple: (strength) => calls.push(["ripple", strength]),
  };
  return {
    env,
    calls,
    say: (text) => runtime.render(({ text: value }) => module.useChatOrbVoice(value), { text }).mood,
  };
}

function withClock(run) {
  mock.timers.enable({ apis: ["setTimeout", "Date"], now: 10_000 });
  try {
    run();
  } finally {
    mock.timers.reset();
  }
}

test("not answering: the orb is calm and nothing moves", () => {
  withClock(() => {
    const orb = chatOrb();
    assert.equal(orb.say(null), "calm");
    assert.deepEqual(orb.calls, []);
  });
});

test("waiting for the first words (or after a tool cleared them): the orb thinks fast and nothing else moves", () => {
  withClock(() => {
    const orb = chatOrb();
    assert.equal(orb.say(""), "working");
    assert.deepEqual(orb.calls, []);
  });
});

test("the first letters ripple once, softly, and the orb speaks; more letters breathe at most every 0.24s", () => {
  withClock(() => {
    const orb = chatOrb();
    assert.equal(orb.say("안녕"), "speaking");
    assert.deepEqual(orb.calls, [["ripple", chat.rippleStrength]]);
    mock.timers.tick(100);
    orb.say("안녕하");
    assert.deepEqual(orb.calls, [["ripple", chat.rippleStrength]], "0.24초 안에는 숨 쉬지 않는다");
    mock.timers.tick(140);
    orb.say("안녕하세");
    assert.deepEqual(orb.calls.at(-1), ["pulse", chat.pulseStrength]);
  });
});

test("a new sentence ripples at most once a second; sooner it only breathes", () => {
  withClock(() => {
    const orb = chatOrb();
    orb.say("네.");
    mock.timers.tick(400);
    orb.say("네. 좋");
    assert.deepEqual(orb.calls, [["ripple", chat.rippleStrength], ["pulse", chat.pulseStrength]]);
    mock.timers.tick(700);
    orb.say("네. 좋아요. 그럼");
    assert.deepEqual(orb.calls.at(-1), ["ripple", chat.rippleStrength]);
  });
});

test("0.6s without new letters means the orb has said it all and goes calm, without waiting for the save", () => {
  withClock(() => {
    const orb = chatOrb();
    assert.equal(orb.say("다 정했어요."), "speaking");
    mock.timers.tick(599);
    assert.equal(orb.say("다 정했어요."), "speaking");
    mock.timers.tick(1);
    assert.equal(orb.say("다 정했어요."), "calm");
  });
});

test("when a tool clears the words the orb thinks again, then the new words ripple from the start", () => {
  withClock(() => {
    const orb = chatOrb();
    orb.say("찾아볼게요");
    mock.timers.tick(2000);
    assert.equal(orb.say(""), "working");
    assert.equal(orb.calls.length, 1);
    orb.say("세 곳을 찾았어요");
    assert.deepEqual(orb.calls.at(-1), ["ripple", chat.rippleStrength]);
  });
});

test("when the screen trims the end of the words nothing moves again", () => {
  withClock(() => {
    const orb = chatOrb();
    orb.say("확인했어요 [");
    mock.timers.tick(2000);
    orb.say("확인했어요");
    assert.equal(orb.calls.length, 1);
  });
});

test("with reduce motion each sentence changes the light once and letters move nothing", () => {
  withClock(() => {
    const orb = chatOrb({ reduce: true });
    orb.say("네");
    mock.timers.tick(500);
    orb.say("네 좋아요");
    mock.timers.tick(1000);
    orb.say("네 좋아요. 다음");
    assert.deepEqual(orb.calls, [["pulse", 1], ["pulse", 1]]);
  });
});

test("no vibration module is used for the chat orb (it waits for the next app build)", () => {
  const hook = read("../components/invitation/useChatOrbVoice.ts");
  assert.doesNotMatch(hook, /expo-haptics|Vibration/u);
  const pkg = JSON.parse(read("../../package.json"));
  assert.equal({ ...pkg.dependencies, ...pkg.devDependencies }["expo-haptics"], undefined);
});

// ── 어느 줄을 따라가나 ───────────────────────────────────────────────────────

const replyModule = compile("../components/invitation/useChatOrbVoice.ts", {
  react: hookRuntime().react,
  "@hanbang/design-tokens": tokens,
  "@hanbang/shared/invitation": orbVoice,
  "@/components/ui/AmoraOrb": { useReduceMotion: () => false },
});
const KEY = "request-7";
const row = (id, sender, content, metadata) => ({ id, sender_type: sender, content, metadata });

test("the orb follows the answer by its request key: the temp row while it streams", () => {
  const { streamingReplyContent } = replyModule;
  assert.equal(streamingReplyContent([], KEY), null, "아직 줄이 없으면 받는 중이 아니다");
  assert.equal(streamingReplyContent([row("temp_1", "ai", "안녕", { client_request_id: KEY })], null), null);
  assert.equal(streamingReplyContent([row("temp_0", "ai", "안녕", { client_request_id: null })], null), null, "열쇠가 없으면 찾지 않는다");
  assert.equal(streamingReplyContent([row("u1", "bride", "질문", { client_request_id: KEY })], KEY), null, "사람이 보낸 줄은 답이 아니다");
  assert.equal(
    streamingReplyContent([row("temp_1", "ai", "좋", { client_request_id: KEY }), row("server-9", "ai", "좋아요", { client_request_id: KEY })], KEY),
    "좋아요",
    "같은 답의 줄이 둘이면 뒤의 것을 본다",
  );
  const messages = [
    row("u1", "bride", "질문", { client_request_id: KEY }),
    row("old", "ai", "지난 답", { client_request_id: "request-6" }),
    row("temp_1", "ai", "", { client_request_id: KEY }),
  ];
  assert.equal(streamingReplyContent(messages, KEY), "", "글이 오기 전에는 빈 글이다(생각하는 중)");
  messages[2] = row("temp_1", "ai", "좋아요. 웨딩", { client_request_id: KEY });
  assert.equal(streamingReplyContent(messages, KEY), "좋아요. 웨딩");
});

test("when the server row arrives mid-stream and replaces the temp row, the orb keeps following the same answer", () => {
  const { streamingReplyContent } = replyModule;
  const merged = [
    row("u1", "bride", "질문", { client_request_id: KEY }),
    row("server-9", "ai", "좋아요. 웨딩홀 투어", { client_request_id: KEY, serverMessageId: "server-9" }),
  ];
  assert.equal(streamingReplyContent(merged, KEY), "좋아요. 웨딩홀 투어");
  const visible = [row("server-9", "ai", "좋아요", { client_visible_request_id: KEY, client_request_id: "internal" })];
  assert.equal(streamingReplyContent(visible, KEY), "좋아요", "보이는 요청 열쇠를 먼저 본다(대화 화면과 같다)");
  assert.equal(streamingReplyContent([row("x", "ai", "다른 답", { client_request_id: "request-8" })], KEY), null);
  assert.equal(streamingReplyContent([row("x", "ai", null, { client_request_id: KEY })], KEY), "");
});

test("the chat screen feeds the orb only the Amora answer it is receiving, from the moment it starts to the moment it ends", () => {
  const screen = code("../../app/(tabs)/chat.tsx");
  assert.match(screen, /const \[amoraReplyKey, setAmoraReplyKey\] = useState\(null\);/u);
  assert.match(screen, /const amoraReplyText = streamingReplyContent\(messages, amoraReplyKey\);/u);
  // 대화 칸이 그리는 글과 같은 글(보이는 글, 스트리밍)을 따른다.
  assert.match(screen, /const chatOrb = useChatOrbVoice\(amoraReplyText === null \? null : getAmoraVisibleText\(amoraReplyText, \{ streaming: true \}\)\);/u);
  const stream = screen.slice(screen.indexOf("async function streamAiRequest("), screen.indexOf("async function sendAiDraft("));
  assert.match(stream, /setStreaming\(true\);\s*setAmoraReplyKey\(request\.serverRequestKey\);\s*setMessages\(/u);
  assert.match(stream, /finally \{[\s\S]*setAmoraReplyKey\(\(current\) => \(current === request\.serverRequestKey \? null : current\)\);\s*\}/u);
  assert.equal((screen.match(/setAmoraReplyKey\(/gu) ?? []).length, 2, "답을 받는 흐름 한 곳에서만 켜고 끈다");
  const partner = screen.slice(screen.indexOf("async function sendPartnerDraft("), screen.indexOf("async function streamAiRequest("));
  assert.doesNotMatch(partner, /setAmoraReplyKey/u, "상대에게 보내는 동안 오브는 움직이지 않는다");
});
