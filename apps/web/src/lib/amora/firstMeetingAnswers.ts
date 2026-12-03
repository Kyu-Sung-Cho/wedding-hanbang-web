/**
 * 랜딩 첫 만남에서 고른 답(준비 단계·예식 시기)을 가입 뒤 첫 대화까지 들고 가는 자리(웹).
 *
 * ## 어디에 두나
 *
 * 이 브라우저의 localStorage 에만 둔다(2026-12-03 지시: 가입 전 답은 그 브라우저 안에만 두고 서버나 분석 도구로
 * 보내지 않는다). 가입 메일의 인증 링크가 새 탭으로 열려도 이어지도록 sessionStorage 가 아니라 localStorage 다.
 * 담는 것은 단계·시기·고른 시각뿐이다(`serializeFirstMeetingAnswers`). 이 파일은 네트워크·이용 통계를 부르지 않는다.
 *
 * ## 언제 지우나
 *
 * 가입 전 답이라 계정과 엮지 않는다. 그래서 같은 브라우저를 쓰는 다른 사람에게 남지 않게 빨리 지운다.
 * - 첫 대화가 조건을 저장했을 때, 첫 대화를 건너뛰었을 때(`clearFirstMeetingAnswers`).
 * - 조건이 이미 다 있는 계정이 라운지를 열었을 때(이어 받을 곳이 없다).
 * - 읽을 때 기간(7일)이 지났거나 모양이 깨진 값이면 그 자리에서.
 *
 * 저장소가 막힌 브라우저에서는 아무것도 남지 않고, 가입 뒤 첫 대화가 처음부터 묻는다(막지 않는다).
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

/** `window.localStorage` 에서 실제로 쓰는 부분만. 시험이 가짜를 넣을 수 있게 좁게 받는다. */
export interface FirstMeetingStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface FirstMeetingStorageOptions {
  storage?: FirstMeetingStorage | null;
  now?: number;
}

function defaultStorage(): FirstMeetingStorage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    // 저장소를 막아 둔 브라우저다. 없는 것으로 본다.
    return null;
  }
}

/** 랜딩에서 두 질문에 다 답했을 때 부른다. 시기는 고른 날 기준의 해로 굳혀 둔다. */
export function rememberFirstMeetingAnswers(
  stage: PreparationStartStage,
  timing: FirstMeetingTimingChoice,
  options: FirstMeetingStorageOptions = {},
): FirstMeetingAnswers {
  const { storage = defaultStorage(), now = Date.now() } = options;
  const answers: FirstMeetingAnswers = { stage, timing: firstMeetingTiming(timing, now), savedAt: now };
  if (!storage) return answers;
  try {
    storage.setItem(FIRST_MEETING_STORAGE_KEY, serializeFirstMeetingAnswers(answers));
  } catch {
    // 적지 못하면 가입 뒤 첫 대화가 처음부터 묻는다. 랜딩 대화는 그대로 이어 간다.
  }
  return answers;
}

/** 아직 쓸 수 있는 답. 기간이 지났거나 모양이 깨진 값은 지우고 null 이다. */
export function readFirstMeetingAnswers(options: FirstMeetingStorageOptions = {}): FirstMeetingAnswers | null {
  const { storage = defaultStorage(), now = Date.now() } = options;
  if (!storage) return null;
  try {
    const raw = storage.getItem(FIRST_MEETING_STORAGE_KEY);
    if (raw === null) return null;
    const answers = parseFirstMeetingAnswers(raw, now);
    if (!answers) storage.removeItem(FIRST_MEETING_STORAGE_KEY);
    return answers;
  } catch {
    return null;
  }
}

export function clearFirstMeetingAnswers(options: Pick<FirstMeetingStorageOptions, "storage"> = {}): void {
  const { storage = defaultStorage() } = options;
  if (!storage) return;
  try {
    storage.removeItem(FIRST_MEETING_STORAGE_KEY);
  } catch {
    // 지우지 못하면 기간(7일)이 대신 막는다.
  }
}
