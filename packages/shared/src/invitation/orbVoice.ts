/**
 * 말하는 오브가 아모라의 글을 따라가는 규칙(2026-12-03 구슬 시안 ②, 파운더 "시안대로 시작"·"계속 이어서해주줘").
 * 웹 대화와 앱 대화가 같은 규칙을 쓰도록 공유 계약에 둔다(앱은 2026-12-04 파운더 "앱 시작").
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

/** 대화 오브의 기분. 디자인 토큰 `AmoraOrbMood` 의 일부다. */
export type ChatOrbMood = "calm" | "working" | "speaking";

/**
 * 대화 오브의 기분(2026-12-03 구슬 시안 ②). 웹 대화와 앱 대화가 같은 함수를 쓴다.
 *
 *   - 답을 받는 중이 아니면(`text` 가 null) 조용하다.
 *   - 답을 받는데 보이는 글이 없으면(답을 기다리거나 도구를 쓰느라 글을 비웠을 때) 생각하느라 빨리 돈다(`working`).
 *   - 글자가 멎은 지 오래면(`quietAt` 이 지금 글과 같으면) 다 말한 것으로 보고 조용하다. 저장·마무리를 기다리지 않는다.
 *   - 그 밖에는 말하는 중이다(`speaking`).
 *
 * @param text 지금 받는 답의 보이는 글. 답을 받는 중이 아니면 null.
 * @param quietAt 글자가 멎었을 때(`amoraOrb.voice.chat.quietAfterMs` 동안 그대로일 때)의 글.
 */
export function chatOrbMood(text: string | null, quietAt: string | null): ChatOrbMood {
  if (text === null) return "calm";
  if (!text.trim()) return "working";
  return quietAt === text ? "calm" : "speaking";
}

/** 대화 오브가 마지막으로 숨 쉰 시각과 마지막으로 문장 신호를 낸 시각(ms). */
export type OrbBeats = { readonly pulse: number; readonly sentence: number };

/** 아직 아무 신호도 내지 않은 오브. */
export const ORB_BEATS_START: OrbBeats = { pulse: Number.NEGATIVE_INFINITY, sentence: Number.NEGATIVE_INFINITY };

/**
 * 글이 늘었다는 신호(`orbSpeechCue`)를 대화 오브가 지금 낼 움직임으로 바꾼다(2026-12-03 구슬 시안 ②). 웹 대화와 앱 대화가
 * 같은 함수를 쓴다. 자주 보는 화면이라 드물게 움직인다(간격은 디자인 토큰 `amoraOrb.voice.chat` 에서 받는다).
 *
 *   - 새 문장이고 마지막 문장 신호에서 `sentenceGapMs` 가 지났으면 `sentence`(물결, 움직임 줄이기면 빛 한 번. 웹은 진동도 한 번).
 *     숨 시각도 그때로 맞춘다.
 *   - 그 밖에 마지막 숨에서 `pulseGapMs` 가 지났으면 `pulse`(숨). 너무 빨리 온 새 문장도 숨으로 낸다.
 *   - 움직임 줄이기 설정이면 글자마다 숨 쉬지 않는다(`null`).
 *
 * 받은 `beats` 는 바꾸지 않고 다음 시각을 새로 돌려준다.
 */
export function chatOrbBeat(
  cue: Exclude<OrbSpeechCue, "none">,
  at: number,
  beats: OrbBeats,
  options: { reduceMotion: boolean; pulseGapMs: number; sentenceGapMs: number },
): { beat: "sentence" | "pulse" | null; beats: OrbBeats } {
  if (cue === "sentence" && at - beats.sentence >= options.sentenceGapMs) {
    return { beat: "sentence", beats: { pulse: at, sentence: at } };
  }
  if (options.reduceMotion || at - beats.pulse < options.pulseGapMs) return { beat: null, beats };
  return { beat: "pulse", beats: { pulse: at, sentence: beats.sentence } };
}
