import { useEffect, useRef, useState, type RefObject } from "react";
import { amoraOrb } from "@hanbang/design-tokens";
import {
  ORB_BEATS_START,
  chatOrbBeat,
  chatOrbMood,
  orbSpeechCue,
  type ChatOrbMood,
  type OrbBeats,
} from "@hanbang/shared/invitation";
import { useReduceMotion, type AmoraOrbVoice } from "@/components/ui/AmoraOrb";

/** 대화 칸의 한 줄 가운데 이 판단에 쓰는 칸만. */
type ReplyRow = {
  sender_type?: unknown;
  content?: unknown;
  metadata?: { client_request_id?: unknown; client_visible_request_id?: unknown } | null;
};

/**
 * 지금 받고 있는 아모라 답의 글(대화 칸에 놓인 줄의 글). 그 요청의 열쇠를 가진 아모라 줄 가운데 맨 뒤 것을 본다. 받는 동안
 * 같은 답의 서버 줄이 실시간으로 먼저 들어와 임시 줄을 대신해도, 끝에서 임시 줄이 서버 id 로 바뀌어도 같은 답을 따른다.
 * 열쇠가 없거나 그런 줄이 아직 없으면 null 이다(답을 받는 중이 아니다). 열쇠를 읽는 법은 대화 화면(`messageRequestKey`)과 같다.
 */
export function streamingReplyContent(messages: readonly ReplyRow[], requestKey: string | null): string | null {
  if (requestKey === null) return null;
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (message.sender_type !== "ai") continue;
    const key = message.metadata?.client_visible_request_id ?? message.metadata?.client_request_id;
    if (key === requestKey) return typeof message.content === "string" ? message.content : "";
  }
  return null;
}

/**
 * 아모라 대화 머리의 말하는 오브(2026-12-03 구슬 시안 ②, 2026-12-04 파운더 "앱 시작"). 웹 대화(`LiveChatOrb`)와 같은
 * 공유 계약(`orbSpeechCue`, `chatOrbBeat`, `chatOrbMood`)을 쓴다.
 *
 *   - 생각하는 동안(답을 기다리거나, 도구를 쓰느라 글을 비웠을 때): 빨리 돈다(`working`).
 *   - 글자가 오는 동안: 조금 빨리 돌고(`speaking`) 숨 쉬듯 살짝 커졌다 돌아온다. 문장이 시작될 때 물결이 한 번.
 *   - 글자가 0.6초 멎으면(다 말하면): 저장·마무리를 기다리지 않고 조용해진다(`calm`).
 *   - 자주 보는 화면이라 작게 움직인다(`amoraOrb.voice.chat`).
 *   - 움직임 줄이기 설정이면 회전·숨·물결 없이 문장이 시작될 때 빛만 한 번 바뀐다.
 *   - 진동은 없다. 앱에 진동 모듈이 없어서 다음 앱 빌드와 함께 한다(2026-12-04 리드 지시).
 *
 * @param text 지금 받는 답의 보이는 글(대화 칸이 그리는 글과 같다). 답을 받는 중이 아니면 null.
 */
export function useChatOrbVoice(text: string | null): { mood: ChatOrbMood; voiceRef: RefObject<AmoraOrbVoice | null> } {
  const reduceMotion = useReduceMotion();
  const visible = text ?? "";
  const voiceRef = useRef<AmoraOrbVoice | null>(null);
  const previous = useRef("");
  const beats = useRef<OrbBeats>(ORB_BEATS_START);
  const reduceRef = useRef(reduceMotion);
  /** 글자가 멎었을 때의 글. 지금 글과 같으면 다 말한 것이다. */
  const [quietAt, setQuietAt] = useState<string | null>(null);

  useEffect(() => {
    reduceRef.current = reduceMotion;
  }, [reduceMotion]);

  useEffect(() => {
    const before = previous.current;
    previous.current = visible;
    const cue = orbSpeechCue(before, visible);
    if (cue !== "none") {
      const { chat } = amoraOrb.voice;
      const reduce = reduceRef.current;
      const result = chatOrbBeat(cue, Date.now(), beats.current, {
        reduceMotion: reduce,
        pulseGapMs: chat.pulseGapMs,
        sentenceGapMs: chat.sentenceGapMs,
      });
      beats.current = result.beats;
      if (result.beat === "sentence") {
        if (reduce) voiceRef.current?.pulse(1);
        else voiceRef.current?.ripple(chat.rippleStrength);
      } else if (result.beat === "pulse") {
        voiceRef.current?.pulse(chat.pulseStrength);
      }
    }
    if (!visible.trim()) return undefined;
    const timer = setTimeout(() => setQuietAt(visible), amoraOrb.voice.chat.quietAfterMs);
    return () => clearTimeout(timer);
  }, [visible]);

  return { mood: chatOrbMood(text, quietAt), voiceRef };
}
