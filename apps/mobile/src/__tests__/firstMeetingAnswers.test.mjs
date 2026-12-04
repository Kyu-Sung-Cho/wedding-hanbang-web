// 시작 화면 첫 만남의 답을 이 기기에 두는 자리(2026-12-04 파운더 "앱 시작"). 리드 원문: "가입 전 답을 기기에 남긴다면 처리방침
// 제8조의 첫 대화 줄(…)을 앱까지 맞게 고친 안을 D-25 표로 같이 올려 주세요", "\"오늘\"은 한국 날짜로 셉니다".
// 웹 `lib/amora/firstMeetingAnswers.ts` 와 같은 열쇠·모양·기간을 공유 계약에서 읽는다. 진짜 공유 함수를 넣어 돌린다.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath, URL } from "node:url";
import ts from "typescript";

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
const storageModule = compile("../lib/firstMeetingAnswers.ts", { "@hanbang/shared/invitation": meeting });
const { answeredFirstMeetingThisRun, clearFirstMeetingAnswers, readFirstMeetingAnswers, rememberFirstMeetingAnswers } = storageModule;
const KEY = meeting.FIRST_MEETING_STORAGE_KEY;
const DAY = 24 * 60 * 60 * 1000;

/** 한국 2026-12-04 12:00. */
const DEC_4 = Date.UTC(2026, 11, 4, 3, 0);

function memoryStorage({ failGet = false, failSet = false, failRemove = false } = {}) {
  const values = new Map();
  const calls = [];
  return {
    values,
    calls,
    async getItem(key) {
      calls.push(["get", key]);
      if (failGet) throw new Error("get failed");
      return values.has(key) ? values.get(key) : null;
    },
    async setItem(key, value) {
      calls.push(["set", key]);
      if (failSet) throw new Error("set failed");
      values.set(key, value);
    },
    async removeItem(key) {
      calls.push(["remove", key]);
      if (failRemove) throw new Error("remove failed");
      values.delete(key);
    },
  };
}

test("both answers go under the one shared key with only the stage, the year-fixed timing and when they were picked", async () => {
  assert.equal(KEY, "hanbang.firstMeeting.v1");
  const storage = memoryStorage();
  const answers = await rememberFirstMeetingAnswers(storage, "start", "next-first-half", DEC_4);
  assert.deepEqual(answers, { stage: "start", timing: { kind: "first-half", year: 2027 }, savedAt: DEC_4 });
  assert.deepEqual([...storage.values.keys()], [KEY]);
  assert.deepEqual(JSON.parse(storage.values.get(KEY)), { v: 1, stage: "start", timing: { kind: "first-half", year: 2027 }, savedAt: DEC_4 });
  assert.equal(storage.values.get(KEY), meeting.serializeFirstMeetingAnswers(answers), "웹과 같은 모양으로 적는다");
  assert.deepEqual(await readFirstMeetingAnswers(storage, DEC_4 + DAY), answers);
});

test("this year and next year are counted on the Korean calendar", async () => {
  // 한국 2027-01-01 00:30 은 UTC 로는 아직 2026-12-31 이다.
  const newYearKst = Date.UTC(2026, 11, 31, 15, 30);
  const storage = memoryStorage();
  assert.deepEqual((await rememberFirstMeetingAnswers(storage, "booked", "this-year", newYearKst)).timing, { kind: "this-year", year: 2027 });
  assert.deepEqual((await rememberFirstMeetingAnswers(storage, "booked", "next-second-half", newYearKst)).timing, { kind: "second-half", year: 2028 });
  // 한 시간 전(한국 2026-12-31 23:30)은 아직 2026 년이다.
  const lastHour = newYearKst - 60 * 60 * 1000;
  assert.deepEqual((await rememberFirstMeetingAnswers(storage, "booked", "this-year", lastHour)).timing, { kind: "this-year", year: 2026 });
  assert.deepEqual((await rememberFirstMeetingAnswers(storage, "booked", "unknown", lastHour)).timing, { kind: "unknown" });
});

test("answers older than seven days, from the future or broken are not carried and are removed on the spot", async () => {
  const ttl = meeting.FIRST_MEETING_TTL_MS;
  assert.equal(ttl, 7 * DAY);
  for (const [label, raw, now] of [
    ["기간이 지난 답", meeting.serializeFirstMeetingAnswers({ stage: "start", timing: { kind: "unknown" }, savedAt: DEC_4 }), DEC_4 + ttl + 1],
    ["시계가 뒤로 간 뒤의 답", meeting.serializeFirstMeetingAnswers({ stage: "start", timing: { kind: "unknown" }, savedAt: DEC_4 }), DEC_4 - 1],
    ["모양이 깨진 값", "{\"v\":1,\"stage\":\"start\"", DEC_4],
    ["모르는 단계", JSON.stringify({ v: 1, stage: "married", timing: { kind: "unknown" }, savedAt: DEC_4 }), DEC_4],
  ]) {
    const storage = memoryStorage();
    storage.values.set(KEY, raw);
    assert.equal(await readFirstMeetingAnswers(storage, now), null, label);
    assert.equal(storage.values.has(KEY), false, `${label}: 남겨 두었다`);
  }
  const fresh = memoryStorage();
  fresh.values.set(KEY, meeting.serializeFirstMeetingAnswers({ stage: "start", timing: { kind: "unknown" }, savedAt: DEC_4 }));
  assert.notEqual(await readFirstMeetingAnswers(fresh, DEC_4 + ttl), null, "7일째까지는 이어 받는다");
  assert.equal(await readFirstMeetingAnswers(memoryStorage(), DEC_4), null, "남긴 것이 없으면 null");
});

test("a failing storage never throws: nothing is carried and the first chat asks from the start", async () => {
  assert.equal(await readFirstMeetingAnswers(memoryStorage({ failGet: true }), DEC_4), null);
  const answers = await rememberFirstMeetingAnswers(memoryStorage({ failSet: true }), "researching", "unknown", DEC_4);
  assert.deepEqual(answers.timing, { kind: "unknown" });
  await clearFirstMeetingAnswers(memoryStorage({ failRemove: true }));
  const broken = memoryStorage({ failRemove: true });
  broken.values.set(KEY, "broken");
  assert.equal(await readFirstMeetingAnswers(broken, DEC_4), null);
});

test("answering marks this app run only (in memory), and clearing unmarks it even when the storage fails", async () => {
  // 라운지는 이 표시가 있을 때만 건너뛴 적이 있는 첫 대화를 연다(방금 답하고 들어온 사람). 기기에는 적지 않는다.
  await clearFirstMeetingAnswers(memoryStorage());
  assert.equal(answeredFirstMeetingThisRun(), false);
  const storage = memoryStorage();
  await rememberFirstMeetingAnswers(storage, "start", "this-year", DEC_4);
  assert.equal(answeredFirstMeetingThisRun(), true);
  assert.deepEqual([...storage.values.keys()], [KEY], "표시를 기기에 따로 적었다");
  await clearFirstMeetingAnswers(memoryStorage({ failRemove: true }));
  assert.equal(answeredFirstMeetingThisRun(), false);
  // 기기에 적지 못해도 표시는 남는다(이어 받을 답이 없으니 라운지는 아무것도 열지 않는다).
  await rememberFirstMeetingAnswers(memoryStorage({ failSet: true }), "start", "this-year", DEC_4);
  assert.equal(answeredFirstMeetingThisRun(), true);
  await clearFirstMeetingAnswers(memoryStorage());
});

test("clearing removes only that key", async () => {
  const storage = memoryStorage();
  storage.values.set("other", "keep");
  await rememberFirstMeetingAnswers(storage, "start", "this-year", DEC_4);
  await clearFirstMeetingAnswers(storage);
  assert.deepEqual([...storage.values.entries()], [["other", "keep"]]);
});

test("the module only touches the storage it is given: no network, analytics, error reports or logs", () => {
  const source = ts.transpileModule(read("../lib/firstMeetingAnswers.ts"), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, removeComments: true },
  }).outputText;
  for (const banned of ["fetch(", "XMLHttpRequest", "supabase", "@/lib/api", "analytics", "posthog", "Sentry", "console.", "AsyncStorage"]) {
    assert.ok(!source.includes(banned), `저장 모듈이 ${banned} 를 쓴다`);
  }
  const imports = [...source.matchAll(/from "([^"]+)"/gu)].map((match) => match[1]);
  assert.deepEqual(imports, ["@hanbang/shared/invitation"]);
});
