"use client";

import { ymdInKst } from "@/lib/utils/kstDate";

/**
 * 홈 구슬이 하루에 한 번만 말하게 하는 기억(2026-12-03 구슬 시안 ③: "인사는 하루에 한 번만 해요. 자주 여는 화면이라
 * 매번 길게 말하면 지쳐요.").
 *
 * 이 브라우저에 사람마다 마지막으로 말한 날(한국 날짜)만 적는다. 말한 내용이나 정할 것은 적지 않고 서버로도 보내지
 * 않는다(첫 대화 건너뜀 `firstChatLater` 와 같은 꼴의 화면 기억이다). 말하지 않는 날에도 글은 그대로 보인다.
 *
 * 저장소를 읽지 못하면 이미 말한 것으로 본다(열 때마다 말하지 않게). 적지 못하면 이 탭이 열려 있는 동안만 기억한다.
 */

const STORAGE_PREFIX = "hanbang_invitation_home_voice:";

/** 저장소에 적지 못했을 때 이 탭에서만 기억하는 사람과 날. */
const spokenThisTab = new Map<string, string>();

export function homeVoiceStorageKey(owner: string): string {
  return `${STORAGE_PREFIX}${owner}`;
}

/** 오늘(한국 날짜) 이 사람에게 이미 말했는가. 저장소를 읽지 못하면 말한 것으로 본다. */
export function hasSpokenToday(owner: string, today: string = ymdInKst()): boolean {
  if (spokenThisTab.get(owner) === today) return true;
  try {
    return window.localStorage.getItem(homeVoiceStorageKey(owner)) === today;
  } catch {
    return true;
  }
}

/** 오늘 말한 것을 기억한다. 저장소에 적지 못해도 이 탭에서는 기억한다. */
export function rememberSpokeToday(owner: string, today: string = ymdInKst()): void {
  spokenThisTab.set(owner, today);
  try {
    window.localStorage.setItem(homeVoiceStorageKey(owner), today);
  } catch {
    // 저장소를 막아 둔 브라우저다. 이 탭이 열려 있는 동안은 위 기억이 대신한다.
  }
}

/** 시험에서만 쓴다: 이 탭의 기억을 비운다. */
export function resetHomeVoiceMemoryForTest(): void {
  spokenThisTab.clear();
}
