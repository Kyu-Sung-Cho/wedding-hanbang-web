/**
 * 말하는 오브가 아모라의 글을 따라가는 규칙(2026-12-03 구슬 시안 ②, 파운더 "시안대로 시작"·"계속 이어서해주줘").
 * 웹 대화가 쓰고, 앱 대화도 같은 규칙을 쓰도록 공유 계약에 둔다(앱은 앱 첫 실행 PR 과 함께 한다).
 *
 * 문장은 글의 첫 글자에서, 마침표·물음표·느낌표 다음에 빈칸이 오고 글자가 이어질 때, 줄을 바꾼 뒤 글자가 올 때
 * 시작한다. "3.5"처럼 마침표 바로 뒤에 글자가 붙으면 새 문장이 아니다. 랜딩 첫 만남이 문장을 나누는 부호(`.?!`)와 같다.
 */
const SENTENCE_START = /(?:^|[.?!]\s|\n)\s*\S/gu;

/** 글 안에서 시작한 문장의 수. 빈 글이면 0. */
export function countSentenceStarts(text: string): number {
  return text.match(SENTENCE_START)?.length ?? 0;
}

/** 오브가 할 일. `sentence` 는 새 문장이 시작됐다(물결·진동), `pulse` 는 글자만 늘었다(숨), `none` 은 할 일이 없다. */
export type OrbSpeechCue = "none" | "pulse" | "sentence";

/** 두 글이 처음부터 같은 글자 수. */
function sharedPrefixLength(a: string, b: string): number {
  const limit = Math.min(a.length, b.length);
  let index = 0;
  while (index < limit && a[index] === b[index]) index += 1;
  return index;
}

/**
 * 보이는 글이 `previous` 에서 `next` 로 바뀔 때 오브가 할 일.
 *
 * 두 글이 처음부터 같은 데까지는 이미 말한 글로 보고, 그 뒤에 새로 붙은 글만 본다. 그래서 글이 늘지 않았으면(그대로이거나,
 * 도구를 쓰느라 비웠거나, 화면이 내부 표시를 걷어 내며 끝을 다듬어 줄었으면) 할 일이 없고, 비운 뒤 새 글이 한꺼번에
 * 왔으면 처음부터 말하는 것으로 본다. 조각 여럿이 한 번에 와서 문장이 둘 이상 시작돼도 한 번만 알린다.
 */
export function orbSpeechCue(previous: string, next: string): OrbSpeechCue {
  const base = next.slice(0, sharedPrefixLength(previous, next));
  if (next.length <= base.length || next.trim().length === 0) return "none";
  return countSentenceStarts(next) > countSentenceStarts(base) ? "sentence" : "pulse";
}
