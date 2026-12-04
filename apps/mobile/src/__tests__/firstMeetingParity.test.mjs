// 웹과 앱의 첫 만남이 같은 규칙과 문장을 쓰는가(2026-12-04 파운더 "앱 시작", 리드 원문: "웹과 앱이 같은 규칙과 문장을 쓰는지 대조하는
// 시험을 넣어요. 움직임 줄이기 설정을 따르고, \"오늘\"은 한국 날짜로 셉니다").
//   - 대본·한 줄을 말하는 순서·박자: 웹 랜딩 `FirstMeeting` 과 앱 `InvitationFirstMeeting` 이 같은 공유 함수와 값을 실제로 부른다. 자기
//     숫자나 자기 흔들림(Math.random)을 따로 두지 않는다. 소스의 글자 대신 구문 나무에서 가져오기와 부르기를 찾는다.
//   - 가입 전 답: 두 저장 모듈이 같은 공유 열쇠·모양·해석(한국 날짜로 해를 굳힌다)을 쓰고, 같은 때 지우고 남긴다.
//   - 이어 받기: 두 라운지가 같은 공유 `firstChatCarryOver` 로 첫 대화를 바꾼다.
//   - 로그인 알약 글자: 웹 랜딩 머리줄과 앱 시작 화면이 같은 낱말이다.
// 웹만 고치고 앱이 따라가지 않는 일이 되풀이돼 왔다(공유 기억 web-fixed-mobile-did-not-follow).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath, URL } from "node:url";
import ts from "typescript";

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

/** 주석을 걷어낸 소스. */
function code(relative) {
  return ts.transpileModule(read(`${REPO}${relative}`), {
    fileName: relative.endsWith(".tsx") ? "screen.tsx" : "screen.ts",
    compilerOptions: { jsx: ts.JsxEmit.Preserve, target: ts.ScriptTarget.ES2022, removeComments: true },
  }).outputText;
}

/** 한 파일이 공유 계약에서 가져온 값 이름과, 그 파일에서 실제로 부른 함수 이름. */
function usage(relative) {
  const kind = relative.endsWith(".tsx") ? ts.ScriptKind.TSX : relative.endsWith(".mjs") ? ts.ScriptKind.JS : ts.ScriptKind.TS;
  const source = ts.createSourceFile(relative, read(`${REPO}${relative}`), ts.ScriptTarget.Latest, true, kind);
  const imported = new Set();
  const called = new Set();
  const visit = (node) => {
    if (ts.isImportDeclaration(node) && node.moduleSpecifier.text === "@hanbang/shared/invitation") {
      const named = node.importClause?.namedBindings;
      if (!node.importClause?.isTypeOnly && named && ts.isNamedImports(named)) {
        for (const element of named.elements) if (!element.isTypeOnly) imported.add(element.name.text);
      }
    }
    if (ts.isCallExpression(node)) {
      if (ts.isIdentifier(node.expression)) called.add(node.expression.text);
      if (ts.isPropertyAccessExpression(node.expression)) called.add(node.expression.name.text);
    }
    if (ts.isNumericLiteral(node)) numbers.add(Number(node.text));
    ts.forEachChild(node, visit);
  };
  const numbers = new Set();
  visit(source);
  assert.ok(source.statements.length > 0, `${relative} 을 읽지 못했다`);
  return { imported, called, numbers, text: code(relative) };
}

/** 첫 만남의 박자 숫자(1초 기다림, 0.7초 생각, 0.2초, 0.42초 한 줄, 두 글자 확률, 숨 세기). 화면이 숫자로 적으면 공유 값과 갈라진다. */
const TIMING_NUMBERS = [1000, 700, 200, 420, 0.35, 0.7, 0.6, 32, 28];

const SHARED = `${REPO}packages/shared/src/invitation/`;
const copy = compile(`${SHARED}copy.ts`);

const WEB = {
  meeting: "apps/web/src/components/landing/redesign/FirstMeeting.tsx",
  storage: "apps/web/src/lib/amora/firstMeetingAnswers.ts",
  lounge: "apps/web/src/components/invitation/live/LiveLounge.tsx",
  landing: "apps/web/src/components/landing/redesign/landingContent.ts",
};
const APP = {
  meeting: "apps/mobile/src/components/invitation/InvitationFirstMeeting.tsx",
  conversation: "apps/mobile/src/components/invitation/firstMeetingConversation.mjs",
  storage: "apps/mobile/src/lib/firstMeetingAnswers.ts",
  lounge: "apps/mobile/app/(tabs)/lounge.tsx",
  start: "apps/mobile/src/components/invitation/InvitationStart.tsx",
};

test("both first meetings speak with the one shared script, line steps and timing, and keep no numbers of their own", () => {
  for (const file of [WEB.meeting, APP.meeting]) {
    const { imported, called, text } = usage(file);
    for (const name of ["firstMeetingLineSteps", "firstMeetingClosing", "firstMeetingStageAnswer", "firstMeetingTimingAnswer"]) {
      assert.ok(imported.has(name) && called.has(name), `${file}: 공유 ${name} 를 부르지 않는다`);
    }
    for (const name of ["FIRST_MEETING_COPY", "FIRST_MEETING_VOICE_TIMING", "FIRST_MEETING_ENTRANCE"]) {
      assert.ok(imported.has(name), `${file}: 공유 ${name} 를 읽지 않는다`);
    }
    assert.ok(!text.includes("Math.random"), `${file}: 흔들림을 따로 만든다(공유 걸음에 있다)`);
    const own = TIMING_NUMBERS.filter((value) => usage(file).numbers.has(value));
    assert.deepEqual(own, [], `${file}: 박자 숫자를 따로 적었다`);
    assert.doesNotMatch(text, /\[0, 60, 110, 150, 180\]/u, `${file}: 칩 간격을 따로 적었다`);
    assert.doesNotMatch(text, /FIRST_MEETING_COPY\.closeKnown|FIRST_MEETING_COPY\.closeUnknown/u, `${file}: 마무리 고르기를 따로 한다`);
  }
  // 앱은 공유 박자를 대화 실행기에 그대로 넘기고, 실행기는 넘겨받은 것만 쓴다.
  assert.match(usage(APP.meeting).text, /timing: FIRST_MEETING_VOICE_TIMING,/u);
  const runner = usage(APP.conversation).text;
  // 0(새 줄의 보이는 글자 수)과 1(움직임 줄이기의 빛 세기, 웹도 같다)뿐이다.
  assert.deepEqual([...usage(APP.conversation).numbers].filter((value) => value !== 0 && value !== 1), [], "실행기가 박자 숫자를 따로 적었다");
  for (const key of ["startDelayMs", "reducedStartDelayMs", "thinkMs", "reducedThinkMs", "reducedLineMs"]) {
    assert.match(runner, new RegExp(`timing\\.${key}\\b`, "u"), `실행기가 timing.${key} 를 안 쓴다`);
  }
});

test("both first meetings forget the earlier answer on the first stage pick and remember both answers once, right after the timing pick", () => {
  const web = usage(WEB.meeting).text;
  const app = usage(APP.conversation).text;
  // 웹: 단계를 받은 바로 뒤에 지우고, 시기를 받은 바로 뒤에 남긴다(한 번씩).
  assert.match(web, /const stage = await choose\("stage"\);\s*if \(cancelled\)\s*return;\s*clearFirstMeetingAnswers\(\);\s*answer\(firstMeetingStageAnswer\(stage\)\);/u);
  assert.match(web, /answer\(firstMeetingTimingAnswer\(timing\)\);\s*rememberFirstMeetingAnswers\(stage, timing\);\s*await think\(\);/u);
  // 앱: 같은 자리에서 루트에 알린다(루트가 이 기기에서 지우고 남긴다).
  assert.match(app, /const stage = await ask\("stage"\);\s*if \(stopped\)\s*return;\s*on\.forget\(\);\s*answer\(script\.stageAnswer\(stage\)\);/u);
  assert.match(app, /answer\(script\.timingAnswer\(when\)\);\s*on\.remember\(stage, when\);\s*await think\(\);/u);
  assert.equal(app.match(/on\.forget\(\)/gu)?.length, 1);
  assert.equal(app.match(/on\.remember\(/gu)?.length, 1);
});

test("both storage modules use the shared key, shape and Korean-calendar timing, and nothing else", () => {
  for (const file of [WEB.storage, APP.storage]) {
    const { imported, called, text } = usage(file);
    for (const name of ["FIRST_MEETING_STORAGE_KEY", "serializeFirstMeetingAnswers", "parseFirstMeetingAnswers", "firstMeetingTiming"]) {
      assert.ok(imported.has(name), `${file}: 공유 ${name} 를 쓰지 않는다`);
    }
    for (const name of ["serializeFirstMeetingAnswers", "parseFirstMeetingAnswers", "firstMeetingTiming"]) {
      assert.ok(called.has(name), `${file}: ${name} 를 부르지 않는다`);
    }
    assert.ok(!text.includes("hanbang.firstMeeting"), `${file}: 열쇠를 따로 적었다`);
    assert.doesNotMatch(text, /JSON\.(?:stringify|parse)\(/u, `${file}: 모양을 따로 만든다`);
  }
});

test("both lounges carry the answers with the one shared function and forget them at the same moments", () => {
  for (const file of [WEB.lounge, APP.lounge]) {
    const { imported, called } = usage(file);
    assert.ok(imported.has("firstChatCarryOver") && called.has("firstChatCarryOver"), `${file}: 공유 이어 받기를 쓰지 않는다`);
    assert.ok(called.has("readFirstMeetingAnswers") && called.has("clearFirstMeetingAnswers"), `${file}: 읽고 지우지 않는다`);
  }
  const web = usage(WEB.lounge).text;
  const app = usage(APP.lounge).text;
  // 조건이 이미 다 있을 때.
  assert.match(web, /if \(conditionsComplete\)\s*clearFirstMeetingAnswers\(\);/u);
  assert.match(app, /if \(conditionsComplete\)\s*void clearFirstMeetingAnswers\(AsyncStorage\);/u);
  // 저장에 성공했을 때.
  assert.match(web, /if \(result\.ok\) \{\s*clearFirstMeetingAnswers\(\);/u);
  assert.match(app, /if \(!result\.ok\) \{[\s\S]{0,80}return;\s*\}\s*forgetFirstMeeting\(\);/u);
  // 건너뛸 때(뒤로·나중에 할게요).
  assert.match(web, /onLater=\{\(\) => leaveWithout\(onLater\)\}/u);
  assert.match(app, /const skipFirstChat = useCallback\(\(\) => \{[\s\S]*?forgetFirstMeeting\(\);\s*\}/u);
  // 저장된 커플 값이 이긴다: 단계는 비어 있을 때만, 시기는 달이 없을 때만.
  assert.match(web, /const stageCarried = carry !== null && !stored\?\.startStage;/u);
  assert.match(web, /carry !== null && carry\.askWhen !== null && stored\?\.hopedMonth == null/u);
  assert.match(app, /const stageCarried = carry !== null && seeded\.stage === null;/u);
  assert.match(app, /carry !== null && carry\.askWhen !== null && seeded\.month === null/u);
  // 고칠게요는 좁힌 시기를 거둔다.
  assert.match(web, /setTimingCarry\(null\);/u);
  assert.match(app, /\{ \.\.\.current, timing: null \}/u);
});

test("the login pill says the same word on the web landing and on the app start screen", () => {
  const landing = usage(WEB.landing).text;
  const label = /logIn:\s*\{\s*label:\s*"([^"]+)"/u.exec(landing)?.[1];
  assert.equal(label, copy.START_COPY.logIn);
  assert.match(usage(APP.start).text, /label=\{START_COPY\.logIn\}/u);
});
