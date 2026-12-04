// 웹과 앱이 같은 규칙과 문장을 쓰는가(2026-12-04 파운더 "앱 시작", 리드 원문: "웹과 앱이 같은 규칙과 문장을 쓰는지 대조하는
// 시험을 넣어요. 움직임 줄이기 설정을 따르고, \"오늘\"은 한국 날짜로 셉니다").
//   - 규칙: 홈의 오늘(칸 나누기·앞줄·말하는 순서)과 대화 오브(숨·물결·기분)는 두 쪽 다 같은 공유 함수를 실제로 부른다.
//     자기 숫자나 자기 조립을 따로 두지 않는다. 소스의 글자 대신 구문 나무에서 가져오기와 부르기를 찾고, 못 찾으면 실패한다.
//   - 같은 입력에 같은 결과: 한국 날짜와 하루 한 번 기억은 웹 코드와 앱 코드를 나란히 돌려 비교한다.
// 웹만 고치고 앱이 따라가지 않는 일이 되풀이돼 왔다(공유 기억 web-fixed-mobile-did-not-follow).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath, URL } from "node:url";
import ts from "typescript";
import {
  hasSpokenToday as appHasSpokenToday,
  rememberSpokeToday as appRememberSpokeToday,
  resetHomeVoiceMemoryForTest as resetAppMemory,
} from "../lib/homeVoiceMemory.mjs";

const REPO = "../../../../";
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

/** 한 파일이 공유 계약에서 가져온 값 이름과, 그 파일에서 실제로 부른 함수 이름. */
function usage(relative) {
  const source = ts.createSourceFile(relative, read(`${REPO}${relative}`), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const imported = new Set();
  const called = new Set();
  const constants = [];
  const visit = (node) => {
    if (ts.isImportDeclaration(node) && node.moduleSpecifier.text === "@hanbang/shared/invitation") {
      const named = node.importClause?.namedBindings;
      if (!node.importClause?.isTypeOnly && named && ts.isNamedImports(named)) {
        for (const element of named.elements) if (!element.isTypeOnly) imported.add(element.name.text);
      }
    }
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) called.add(node.expression.text);
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && /_(MS|DELAY|GAP|PAUSE)$/u.test(node.name.text)) {
      constants.push(node.name.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  assert.ok(source.statements.length > 0, `${relative} 을 읽지 못했다`);
  return { imported, called, constants, text: read(`${REPO}${relative}`) };
}

const PAIRS = {
  homeAssembly: ["apps/web/src/components/invitation/live/LiveHomeToday.tsx", "apps/mobile/app/(tabs)/lounge.tsx"],
  leadRow: ["apps/web/src/components/invitation/live/LiveLounge.tsx", "apps/mobile/app/(tabs)/lounge.tsx"],
  speech: ["apps/web/src/components/invitation/HomeTodayVoice.tsx", "apps/mobile/src/components/invitation/HomeTodayVoice.tsx"],
  chatOrb: ["apps/web/src/components/invitation/live/LiveChatOrb.tsx", "apps/mobile/src/components/invitation/useChatOrbVoice.ts"],
};

test("both lounges build the home today with the one shared assembly and never assemble the cells themselves", () => {
  for (const file of PAIRS.homeAssembly) {
    const { imported, called } = usage(file);
    assert.ok(imported.has("buildLoungeHomeToday") && called.has("buildLoungeHomeToday"), `${file}: 공유 조립을 부르지 않는다`);
    assert.ok(!called.has("buildHomeToday"), `${file}: 칸을 따로 조립한다`);
    assert.ok(!called.has("journeyPreparedItem") && !called.has("journeyNextItem"), `${file}: 준비 순서 줄을 따로 고른다`);
  }
});

test("both lounges put the same shared ask-conditions row first", () => {
  for (const file of PAIRS.leadRow) {
    const { imported, text } = usage(file);
    assert.ok(imported.has("ASK_CONDITIONS_DECISION"), `${file}: 공유 앞줄을 쓰지 않는다`);
    assert.doesNotMatch(text, /id: "ask-conditions"/u, `${file}: 앞줄을 따로 적었다`);
  }
});

test("both home orbs speak in the shared order with the shared timing and keep no timing of their own", () => {
  for (const file of PAIRS.speech) {
    const { imported, called, constants, text } = usage(file);
    assert.ok(imported.has("homeTodaySpeechSteps") && called.has("homeTodaySpeechSteps"), `${file}: 공유 말하기 순서를 쓰지 않는다`);
    assert.ok(imported.has("HOME_TODAY_VOICE_TIMING"), `${file}: 공유 빠르기를 쓰지 않는다`);
    assert.match(text, /\.reducedStartDelayMs\b/u, `${file}: 움직임 줄이기 기다림을 따르지 않는다`);
    assert.match(text, /\.startDelayMs\b/u, `${file}: 들어온 뒤 기다림을 공유 값에서 읽지 않는다`);
    assert.deepEqual(constants, [], `${file}: 자기 빠르기 값을 둔다`);
    assert.doesNotMatch(text, /Math\.random\(\) < 0\.\d/u, `${file}: 글자 묶음 규칙을 따로 둔다`);
  }
});

test("both chat orbs follow the words with the shared cue, beat and mood rules and the shared chat strengths", () => {
  for (const file of PAIRS.chatOrb) {
    const { imported, called, text } = usage(file);
    for (const name of ["orbSpeechCue", "chatOrbBeat", "chatOrbMood"]) {
      assert.ok(imported.has(name) && called.has(name), `${file}: ${name} 을 부르지 않는다`);
    }
    assert.match(text, /amoraOrb\.voice/u, `${file}: 대화 세기를 토큰에서 읽지 않는다`);
    assert.match(text, /chat\.rippleStrength/u);
    assert.match(text, /chat\.pulseStrength/u);
    assert.match(text, /quietAfterMs/u);
  }
});

test("the app home cells and orb take every word from the shared copy (no Korean written in the app screens)", () => {
  for (const file of [
    "apps/mobile/src/components/invitation/HomeToday.tsx",
    "apps/mobile/src/components/invitation/HomeTodayVoice.tsx",
    "apps/mobile/src/components/invitation/useChatOrbVoice.ts",
  ]) {
    const code = ts.transpileModule(read(`${REPO}${file}`), {
      fileName: file.endsWith(".tsx") ? "screen.tsx" : "screen.ts",
      compilerOptions: { jsx: ts.JsxEmit.Preserve, target: ts.ScriptTarget.ES2022, removeComments: true },
    }).outputText;
    assert.deepEqual(code.match(/[ㄱ-ㆎ가-힣]+/gu) ?? [], [], `${file}: 화면 글자를 직접 적었다`);
  }
});

// ── 같은 입력에 같은 결과 ───────────────────────────────────────────────────

const webKst = compile(`${REPO}apps/web/src/lib/utils/kstDate.ts`);
const sharedKst = compile(`${REPO}packages/shared/src/utils/kstDay.ts`);

/** 한국 자정 앞뒤, 한국 새벽 0~9시(UTC 로는 전날), 해와 달이 바뀌는 때. */
function instants() {
  const list = [];
  for (const day of ["2026-12-03", "2026-12-31", "2027-02-28", "2028-02-29"]) {
    const kstMidnight = Date.parse(`${day}T00:00:00+09:00`);
    for (const offsetMinutes of [-61, -1, 0, 1, 60, 8 * 60 + 59, 9 * 60, 9 * 60 + 1, 23 * 60 + 59]) {
      list.push(kstMidnight + offsetMinutes * 60_000);
    }
  }
  return list;
}

test("the web and the app count today in the same Korean date, including the hours when UTC is still yesterday", () => {
  const list = instants();
  assert.ok(list.length >= 30);
  for (const at of list) {
    assert.equal(sharedKst.todayYmdInKst(at), webKst.ymdInKst(new Date(at)), new Date(at).toISOString());
  }
  // 한국 새벽 1시는 UTC 로 전날 16시다. 그래도 오늘이다.
  const earlyMorning = Date.parse("2026-12-04T01:00:00+09:00");
  assert.equal(new Date(earlyMorning).toISOString().slice(0, 10), "2026-12-03");
  assert.equal(sharedKst.todayYmdInKst(earlyMorning), "2026-12-04");
});

test("the web and the app remember the day the same way: speak once a day per person, stay quiet when the store fails", async () => {
  const storage = new Map();
  let failRead = false;
  const localStorage = {
    getItem(key) {
      if (failRead) throw new Error("blocked");
      return storage.has(key) ? storage.get(key) : null;
    },
    setItem(key, value) {
      storage.set(key, value);
    },
  };
  const previousWindow = globalThis.window;
  globalThis.window = { localStorage };
  try {
    const web = compile(`${REPO}apps/web/src/components/invitation/live/homeVoiceMemory.ts`, { "@/lib/utils/kstDate": webKst });
    const appStore = new Map();
    let appFailRead = false;
    const asyncStorage = {
      async getItem(key) {
        if (appFailRead) throw new Error("blocked");
        return appStore.has(key) ? appStore.get(key) : null;
      },
      async setItem(key, value) {
        appStore.set(key, value);
      },
    };
    const owner = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
    const other = "0b6e2f0a-1111-4c2b-9a55-0123456789ab";
    const today = sharedKst.todayYmdInKst(Date.parse("2026-12-04T01:00:00+09:00"));
    const tomorrow = sharedKst.todayYmdInKst(Date.parse("2026-12-05T08:59:00+09:00"));
    web.resetHomeVoiceMemoryForTest();
    resetAppMemory();

    const cases = [];
    const both = async (label, webValue, appValue) => cases.push([label, webValue, await appValue]);
    await both("처음", web.hasSpokenToday(owner, today), appHasSpokenToday(asyncStorage, owner, today));
    web.rememberSpokeToday(owner, today);
    await appRememberSpokeToday(asyncStorage, owner, today);
    await both("같은 날", web.hasSpokenToday(owner, today), appHasSpokenToday(asyncStorage, owner, today));
    await both("다른 사람", web.hasSpokenToday(other, today), appHasSpokenToday(asyncStorage, other, today));
    await both("다음 날", web.hasSpokenToday(owner, tomorrow), appHasSpokenToday(asyncStorage, owner, tomorrow));
    failRead = true;
    appFailRead = true;
    await both("못 읽음", web.hasSpokenToday(other, tomorrow), appHasSpokenToday(asyncStorage, other, tomorrow));
    for (const [label, webValue, appValue] of cases) assert.equal(appValue, webValue, label);
    assert.deepEqual(cases.map(([, value]) => value), [false, true, false, false, true]);
    // 둘 다 적는 것은 한국 날짜 하나뿐이다.
    assert.deepEqual([...storage.values()], [today]);
    assert.deepEqual([...appStore.values()], [today]);
  } finally {
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
  }
});
