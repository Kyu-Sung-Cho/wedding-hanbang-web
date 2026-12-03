/**
 * 말하는 오브의 웹 진동(2026-12-03 구슬 시안). 되는 기기(안드로이드 크롬)에서만 문장을 시작할 때 아주 짧게 한 번 떤다.
 * 처음 누르기 전에는 브라우저가 막고 경고를 남기므로 부르지 않는다.
 *
 * 켜 둔다(2026-12-03 파운더 승인, 원문 "권함대로"). 랜딩 첫 만남과 아모라 대화가 함께 쓴다. 앱 진동은 새 네이티브
 * 빌드(`expo-haptics`)가 필요해 앱 첫 실행 PR 과 묶는다.
 */
export const SPEECH_VIBRATION = true;
export const SPEECH_VIBRATE_MS = 10;

export function buzzSpeech(): void {
  if (!SPEECH_VIBRATION || typeof navigator === "undefined") return;
  const nav = navigator as Navigator & { userActivation?: { hasBeenActive?: boolean } };
  if (typeof nav.vibrate !== "function" || nav.userActivation?.hasBeenActive === false) return;
  try {
    nav.vibrate(SPEECH_VIBRATE_MS);
  } catch {
    // 진동을 막아 둔 브라우저다. 말은 그대로 이어 간다.
  }
}
