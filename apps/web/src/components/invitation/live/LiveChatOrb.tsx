"use client";

import { useEffect, useRef, useState } from "react";
import { amoraOrb } from "@hanbang/design-tokens";
import { getAmoraVisibleText } from "@hanbang/shared/amora-visible-text";
import { orbSpeechCue, type OrbSpeechCue } from "@hanbang/shared/invitation";

import AmoraOrb, { type AmoraOrbVoice } from "@/components/ui/AmoraOrb";
import { buzzSpeech } from "@/lib/amora/speechVibration";
import { useChatStore } from "@/stores/chatStore";

export type ChatOrbMood = "calm" | "working" | "speaking";

/** 마지막 숨과 마지막 문장 신호의 시각(ms). 대화는 랜딩보다 드물게 움직인다(`amoraOrb.voice.chat`). */
type OrbBeats = { pulse: number; sentence: number };

function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function now(): number {
  return typeof performance === "undefined" ? Date.now() : performance.now();
}

/**
 * 글이 늘어난 만큼 오브를 움직인다. 새 문장이면 물결과 진동(1초에 한 번까지), 글자만 늘었으면 숨(0.24초에 한 번까지).
 * 움직임 줄이기 설정이면 물결 대신 빛만 한 번 바꾸고(오브가 숨을 빛으로 바꾼다), 글자마다는 바꾸지 않는다.
 */
function cueOrb(kind: Exclude<OrbSpeechCue, "none">, voice: AmoraOrbVoice | null, beats: OrbBeats) {
  const { chat } = amoraOrb.voice;
  const at = now();
  const reduce = prefersReducedMotion();
  if (kind === "sentence" && at - beats.sentence >= chat.sentenceGapMs) {
    beats.sentence = at;
    beats.pulse = at;
    if (reduce) voice?.pulse(1);
    else voice?.ripple(chat.rippleStrength);
    buzzSpeech();
    return;
  }
  if (reduce || at - beats.pulse < chat.pulseGapMs) return;
  beats.pulse = at;
  voice?.pulse(chat.pulseStrength);
}

/**
 * 아모라 대화의 말하는 오브(2026-12-03 구슬 시안 ②, 파운더 "시안대로 시작"·"계속 이어서해주줘").
 *
 *   - 생각하는 동안(답을 기다리거나, 도구를 쓰느라 글을 비웠을 때): 빨리 돈다(`working`).
 *   - 글자가 오는 동안: 조금 빨리 돌고(`speaking`) 숨 쉬듯 살짝 커졌다 돌아온다. 문장이 시작될 때 물결과 진동이 한 번.
 *   - 글자가 멎으면(다 말하면): 저장·마무리를 기다리지 않고 바로 조용해진다(`calm`).
 *   - 자주 보는 화면이라 랜딩보다 작게 움직인다(`amoraOrb.voice.chat`).
 *   - 움직임 줄이기 설정이면 회전·숨·물결 없이 문장이 시작될 때 빛만 한 번 바뀐다.
 *
 * 따라가는 글은 대화 칸이 그리는 글과 같다(`getAmoraVisibleText`, 스트리밍). 화면 밖으로 보내는 것은 없다.
 */
export function useChatOrbVoice() {
  const streaming = useChatStore((state) => state.isStreaming);
  const content = useChatStore((state) => state.streamingContent);
  const visible = streaming ? getAmoraVisibleText(content, { streaming: true }) : "";
  const voiceRef = useRef<AmoraOrbVoice | null>(null);
  const previous = useRef("");
  const beats = useRef<OrbBeats>({ pulse: Number.NEGATIVE_INFINITY, sentence: Number.NEGATIVE_INFINITY });
  /** 글자가 멎었을 때의 글. 지금 글과 같으면 다 말한 것이다. */
  const [quietAt, setQuietAt] = useState<string | null>(null);

  useEffect(() => {
    const before = previous.current;
    previous.current = visible;
    const kind = orbSpeechCue(before, visible);
    if (kind !== "none") cueOrb(kind, voiceRef.current, beats.current);
    if (!visible.trim()) return;
    const timer = window.setTimeout(() => setQuietAt(visible), amoraOrb.voice.chat.quietAfterMs);
    return () => window.clearTimeout(timer);
  }, [visible]);

  const mood: ChatOrbMood = !streaming
    ? "calm"
    : !visible.trim()
      ? "working"
      : quietAt === visible
        ? "calm"
        : "speaking";
  return { mood, voiceRef };
}

/**
 * 대화 칸 옆의 오브(좁은 화면 머리 64px, 넓은 화면 두 칸 110px). 글자가 올 때마다 다시 그리는 것은 이 오브뿐이라
 * 둘레 화면은 그대로 둔다.
 */
export default function LiveChatOrb({ size }: { size: number }) {
  const { mood, voiceRef } = useChatOrbVoice();
  return <AmoraOrb size={size} mood={mood} voiceRef={voiceRef} />;
}
