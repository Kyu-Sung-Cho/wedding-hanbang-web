// 홈 구슬의 하루 한 번 기억(2026-12-03 구슬 시안 ③, 2026-12-04 파운더 "앱 시작", 리드 원문: "하루 한 번 말한 날은 기기
// 저장소에 사람별 한국 날짜만"). 이 기기에 사람마다 한국 날짜 하나만 적고, 읽지 못하면 말하지 않으며, 못 적으면 그 실행
// 동안만 기억한다. 라운지가 이 기억을 쓰는 모양은 `homeTodayScreen.test.mjs` 가 본다.
import assert from "node:assert/strict";
import test from "node:test";
import {
  HOME_VOICE_KEY_PREFIX,
  hasSpokenToday,
  homeVoiceKey,
  rememberSpokeToday,
  resetHomeVoiceMemoryForTest,
} from "../lib/homeVoiceMemory.mjs";

const OWNER_A = "0B6E2F0A-1111-4C2B-9A55-0123456789AB";
const OWNER_B = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
const TODAY = "2026-12-04";
const YESTERDAY = "2026-12-03";

function memoryStorage({ failGet = false, failSet = false, values = new Map() } = {}) {
  const writes = [];
  return {
    values,
    writes,
    async getItem(key) {
      if (failGet) throw new Error("read failed");
      return values.has(key) ? values.get(key) : null;
    },
    async setItem(key, value) {
      writes.push([key, value]);
      if (failSet) throw new Error("write failed");
      values.set(key, value);
    },
  };
}

test("the key is one per person, lowercased under its own prefix, and nobody else's id fits", () => {
  assert.equal(HOME_VOICE_KEY_PREFIX, "@hanbang/invitation_home_voice.v1:");
  assert.equal(homeVoiceKey(OWNER_A), `${HOME_VOICE_KEY_PREFIX}${OWNER_A.toLowerCase()}`);
  assert.notEqual(homeVoiceKey(OWNER_A), homeVoiceKey(OWNER_B));
  for (const bad of [null, undefined, "", "not an id", "a/b", "x".repeat(65), 42]) {
    assert.equal(homeVoiceKey(bad), null, String(bad));
  }
});

test("only the Korean date is written, under that person's key, and nothing else", async () => {
  resetHomeVoiceMemoryForTest();
  const storage = memoryStorage();
  assert.equal(await rememberSpokeToday(storage, OWNER_A, TODAY), true);
  assert.deepEqual(storage.writes, [[homeVoiceKey(OWNER_A), TODAY]]);
  assert.match(storage.writes[0][1], /^\d{4}-\d{2}-\d{2}$/u);
});

test("the orb speaks again on a new day and stays quiet on the same day", async () => {
  resetHomeVoiceMemoryForTest();
  const storage = memoryStorage();
  assert.equal(await hasSpokenToday(storage, OWNER_A, TODAY), false, "처음에는 말한다");
  await rememberSpokeToday(storage, OWNER_A, YESTERDAY);
  resetHomeVoiceMemoryForTest();
  assert.equal(await hasSpokenToday(storage, OWNER_A, TODAY), false, "어제 말했으면 오늘은 다시 말한다");
  await rememberSpokeToday(storage, OWNER_A, TODAY);
  resetHomeVoiceMemoryForTest();
  assert.equal(await hasSpokenToday(storage, OWNER_A, TODAY), true, "오늘 이미 말했으면 조용하다");
});

test("one person's day does not keep another person quiet", async () => {
  resetHomeVoiceMemoryForTest();
  const storage = memoryStorage();
  await rememberSpokeToday(storage, OWNER_A, TODAY);
  assert.equal(await hasSpokenToday(storage, OWNER_B, TODAY), false);
  assert.equal(await hasSpokenToday(storage, OWNER_A, TODAY), true);
});

test("an unreadable store, an unknown person or an unknown day keeps the orb quiet", async () => {
  resetHomeVoiceMemoryForTest();
  assert.equal(await hasSpokenToday(memoryStorage({ failGet: true }), OWNER_A, TODAY), true);
  assert.equal(await hasSpokenToday(memoryStorage(), "not an id", TODAY), true);
  assert.equal(await hasSpokenToday(memoryStorage(), OWNER_A, "2026-12-4"), true);
  assert.equal(await hasSpokenToday(memoryStorage(), OWNER_A, undefined), true);
  assert.equal(await rememberSpokeToday(memoryStorage(), "not an id", TODAY), false);
  assert.equal(await rememberSpokeToday(memoryStorage(), OWNER_A, "today"), false);
});

test("a store that cannot be written still keeps the orb quiet for the rest of this run, for that person only", async () => {
  resetHomeVoiceMemoryForTest();
  const storage = memoryStorage({ failSet: true });
  assert.equal(await rememberSpokeToday(storage, OWNER_A, TODAY), false);
  assert.equal(await hasSpokenToday(storage, OWNER_A, TODAY), true);
  assert.equal(await hasSpokenToday(storage, OWNER_B, TODAY), false);
  assert.equal(await hasSpokenToday(storage, OWNER_A, "2026-12-05"), false, "이 실행 기억도 그날에만 걸린다");
  resetHomeVoiceMemoryForTest();
  assert.equal(await hasSpokenToday(storage, OWNER_A, TODAY), false, "다음 실행에서는 다시 말할 수 있다");
});
