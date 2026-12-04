/**
 * 시작 화면 첫 만남에서 고른 답(준비 단계·예식 시기)을 가입 뒤 첫 대화까지 들고 가는 자리(앱, 2026-12-04 파운더 "앱 시작").
 * 웹 `lib/amora/firstMeetingAnswers.ts` 와 같은 열쇠·모양·기간이다(공유 `FIRST_MEETING_STORAGE_KEY`,
 * `serializeFirstMeetingAnswers`, `parseFirstMeetingAnswers`, `FIRST_MEETING_TTL_MS`).
 *
 * ## 어디에 두나
 *
 * 이 기기의 앱 저장소(AsyncStorage)에만 둔다. 가입 확인 메일을 열러 앱을 떠났다가 다음 날 돌아와도 이어지게 7일 둔다. 담는 것은
 * 단계·시기·고른 시각뿐이다. 이 파일은 네트워크·이용 통계·오류 기록을 부르지 않는다. 저장소는 부르는 쪽이 넘긴다(시험이 가짜를
 * 넣는다).
 *
 * ## 언제 지우나
 *
 * 가입 전 답이라 계정과 엮지 않는다. 같은 기기를 쓰는 다른 사람에게 남지 않게 빨리 지운다(웹과 같다).
 * - 첫 만남에서 새로 답하기 시작할 때(앞 사람의 답).
 * - 첫 대화가 조건을 저장했을 때, 첫 대화를 건너뛰었을 때(나중에 할게요·뒤로).
 * - 조건이 이미 다 있는 계정이 라운지를 열었을 때(이어 받을 곳이 없다).
 * - 읽을 때 기간(7일)이 지났거나 모양이 깨진 값이면 그 자리에서.
 *
 * 저장소가 실패하면 아무것도 남지 않고, 가입 뒤 첫 대화가 처음부터 묻는다(막지 않는다).
 */

import {
  FIRST_MEETING_STORAGE_KEY,
  firstMeetingTiming,
  parseFirstMeetingAnswers,
  serializeFirstMeetingAnswers,
  type FirstMeetingAnswers,
  type FirstMeetingTimingChoice,
  type PreparationStartStage,
} from "@hanbang/shared/invitation";

/** AsyncStorage 에서 실제로 쓰는 부분만. */
export type FirstMeetingStorage = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
};

/**
 * 이번에 앱을 연 동안 시작 화면에서 두 답을 남겼는가(기기 저장과 따로, 메모리에만 둔다. 앱을 다시 켜면 false).
 *
 * 라운지는 이것이 참일 때만 첫 대화를 건너뛴 적이 있어도 연다. 방금 답하고 들어온 사람에게 "가입하면 방금 알려주신 것부터 이어서
 * 시작해요"를 지키되, 며칠 뒤 같은 기기로 들어온 다른 계정의 건너뛰기는 그대로 둔다(독립 검토). 웹도 방금 답하고 "이어서 시작하기"를
 * 누른 사람만 그렇게 연다(`?conditions=1`). 첫 대화가 원래 열리는 사람(처음 가입한 사람)은 이것과 상관없이 이어 받는다.
 */
let answeredInThisRun = false;
/** 답한 뒤 처음 읽은 계정. 그 계정만 "방금 답하고 들어온 사람"으로 본다(같은 실행에서 다른 계정으로 바꿔 들어와도 그 계정의 건너뛰기는 그대로). */
let claimedBy: string | null = null;

export function answeredFirstMeetingThisRun(owner: string): boolean {
  if (!answeredInThisRun) return false;
  if (claimedBy === null) claimedBy = owner;
  return claimedBy === owner;
}

/** 시작 화면에서 두 질문에 다 답했을 때 부른다. 시기는 고른 날(한국 날짜) 기준의 해로 굳혀 둔다. */
export async function rememberFirstMeetingAnswers(
  storage: FirstMeetingStorage,
  stage: PreparationStartStage,
  timing: FirstMeetingTimingChoice,
  now: number = Date.now(),
): Promise<FirstMeetingAnswers> {
  const answers: FirstMeetingAnswers = { stage, timing: firstMeetingTiming(timing, now), savedAt: now };
  answeredInThisRun = true;
  claimedBy = null;
  try {
    await storage.setItem(FIRST_MEETING_STORAGE_KEY, serializeFirstMeetingAnswers(answers));
  } catch {
    // 적지 못하면 가입 뒤 첫 대화가 처음부터 묻는다. 시작 화면 대화는 그대로 이어 간다.
  }
  return answers;
}

/** 아직 쓸 수 있는 답. 기간이 지났거나 모양이 깨진 값은 지우고 null 이다. 저장소를 못 읽으면 null 이다. */
export async function readFirstMeetingAnswers(
  storage: FirstMeetingStorage,
  now: number = Date.now(),
): Promise<FirstMeetingAnswers | null> {
  try {
    const raw = await storage.getItem(FIRST_MEETING_STORAGE_KEY);
    if (raw === null) return null;
    const answers = parseFirstMeetingAnswers(raw, now);
    if (!answers) await storage.removeItem(FIRST_MEETING_STORAGE_KEY);
    return answers;
  } catch {
    // 못 읽으면 이어 받지 않는다. 첫 대화가 처음부터 묻는다.
    return null;
  }
}

export async function clearFirstMeetingAnswers(storage: FirstMeetingStorage): Promise<void> {
  answeredInThisRun = false;
  claimedBy = null;
  try {
    await storage.removeItem(FIRST_MEETING_STORAGE_KEY);
  } catch {
    // 지우지 못하면 기간(7일)이 대신 막는다.
  }
}
