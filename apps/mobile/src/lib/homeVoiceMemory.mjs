// 홈 구슬이 하루에 한 번만 말하게 하는 기억(2026-12-03 구슬 시안 ③, 2026-12-04 파운더 "앱 시작").
//
// 시안 원칙: "인사는 하루에 한 번만 해요. 자주 여는 화면이라 매번 길게 말하면 지쳐요." 웹 라운지(`homeVoiceMemory.ts`)와 같은 규칙이다.
// 이 기기에 사람마다 마지막으로 말한 날(한국 날짜 `YYYY-MM-DD`)만 적는다. 말한 글, 정할 것, 이름은 적지 않고 서버로도 보내지
// 않는다(첫 대화 건너뜀 `firstChatSkip` 와 같은 꼴의 화면 기억이다). 말하지 않는 날에도 글은 그대로 보인다.
//   - 저장소를 못 읽으면 이미 말한 것으로 본다(열 때마다 말하지 않게).
//   - 저장소에 못 적으면 그 실행 동안만 기억한다.
//   - 누구인지 모르면 말하지 않는다. 다른 사람의 날을 이 사람에게 쓰지 않는다.
// 날짜는 부르는 쪽이 공유 계약의 `todayYmdInKst` 로 구해 넘긴다(UTC 로 자르면 한국 새벽 0~9시에 어제가 된다).

export const HOME_VOICE_KEY_PREFIX = "@hanbang/invitation_home_voice.v1:";

const OWNER_ID = /^[A-Za-z0-9-]{1,64}$/u;
const YMD = /^\d{4}-\d{2}-\d{2}$/u;

/** 저장소에 적지 못했을 때 이 실행 동안만 기억하는 사람과 날. */
const spokenThisRun = new Map();

/** 사람마다의 저장 키. 사람 ID 꼴이 아니면 null. */
export function homeVoiceKey(ownerId) {
  if (typeof ownerId !== "string" || !OWNER_ID.test(ownerId)) return null;
  return `${HOME_VOICE_KEY_PREFIX}${ownerId.toLowerCase()}`;
}

/** 오늘(한국 날짜) 이 사람에게 이미 말했는가. 저장소를 읽지 못하거나 누구인지·오늘이 언제인지 모르면 true(말하지 않는다). */
export async function hasSpokenToday(storage, ownerId, today) {
  const key = homeVoiceKey(ownerId);
  if (!key || typeof today !== "string" || !YMD.test(today)) return true;
  if (spokenThisRun.get(key) === today) return true;
  try {
    return (await storage.getItem(key)) === today;
  } catch {
    return true;
  }
}

/** 오늘 말한 것을 적는다. 적었으면 true. 못 적어도 이 실행 동안은 기억한다(던지지 않는다). */
export async function rememberSpokeToday(storage, ownerId, today) {
  const key = homeVoiceKey(ownerId);
  if (!key || typeof today !== "string" || !YMD.test(today)) return false;
  spokenThisRun.set(key, today);
  try {
    await storage.setItem(key, today);
    return true;
  } catch {
    return false;
  }
}

/** 시험에서만 쓴다: 이 실행의 기억을 비운다. */
export function resetHomeVoiceMemoryForTest() {
  spokenThisRun.clear();
}
