"use client";

import { useEffect, useRef, useState } from "react";
import { amoraOrb } from "@hanbang/design-tokens";
import { countSentenceStarts } from "@hanbang/shared/invitation";

import AmoraOrb, { type AmoraOrbVoice } from "@/components/ui/AmoraOrb";
import { buzzSpeech } from "@/lib/amora/speechVibration";

/** 들어오고 나서 말을 시작하기까지(시안 그대로). 움직임 줄이기면 짧게 기다린다. */
const START_DELAY_MS = 900;
const REDUCED_START_DELAY_MS = 150;
/** 한 줄을 다 말하고 다음 줄을 시작하기까지. */
const LINE_GAP_MS = 360;
/** 한 줄 안에서 다음 문장으로 넘어가기 전에 쉬는 시간(랜딩 첫 만남과 같다). */
const SENTENCE_PAUSE_MS = 300;

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined"
    && typeof window.matchMedia === "function"
    && window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function charCount(line: string): number {
  return Array.from(line).length;
}

/**
 * 홈의 말하는 구슬(2026-12-03 구슬 시안 ③, 파운더 "시안대로 시작", 2026-12-04 "③ 시작").
 *
 * `speak` 이면 들어온 뒤 구슬이 줄을 한 글자씩 말한다. 글자가 나오는 동안 조금 빨리 돌고(`speaking`) 두 번에 한 번 숨
 * 쉬듯 커졌다 돌아오며, 문장을 시작할 때 물결과 진동이 한 번 난다(진동은 되는 기기에서 처음 누른 뒤부터). 자주 여는
 * 화면이라 대화와 같은 세기로 작게 움직인다(`amoraOrb.voice.chat`). 다 말하면 조용해진다.
 *
 * `speak` 이 아니면(오늘 이미 말했으면) 글을 처음부터 다 보이고 구슬은 가만히 있다. 움직임 줄이기 설정이면 회전과 물결
 * 없이 글을 한 번에 보이고 빛만 한 번 바꾼다. 읽어 주는 글은 처음부터 다 있다(보이는 글자만 늘어난다). 자리는 다 말한
 * 글만큼 미리 잡아 두어 아래 칸이 밀리지 않는다. 문장을 나누는 규칙은 대화 구슬과 같은 `countSentenceStarts` 다.
 *
 * 말할지는 처음 그릴 때 한 번 정한다. 말하기 시작한 뒤 부르는 쪽이 `speak` 을 내려도 하던 말은 끝까지 한다. 정말 말을
 * 시작한 때(기다림이 끝나고 첫 물결이 날 때) `onStart` 를 한 번 부른다. 그 전에 떠나거나, 그때 이 자리가 숨은 칸
 * (`hidden`, 넓은 화면의 다른 탭) 안이면 말하지 않고 글만 보이며 `onStart` 도 부르지 않는다. 그래서 하루 한 번 기억은 실제로
 * 말한 날만 남는다.
 *
 * 줄이 바뀌면 부르는 쪽이 `key` 를 바꿔 새로 그린다.
 */
export default function HomeTodayVoice({
  lines,
  speak,
  orbSize,
  onStart,
}: {
  lines: readonly string[];
  speak: boolean;
  orbSize: number;
  onStart?: () => void;
}) {
  const voiceRef = useRef<AmoraOrbVoice | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const onStartRef = useRef(onStart);
  const text = lines.join("\n");
  const [speakOnMount] = useState(speak);
  const [shown, setShown] = useState<readonly number[]>(() =>
    lines.map((line) => (speakOnMount && !prefersReducedMotion() ? 0 : charCount(line))),
  );
  const [mood, setMood] = useState<"calm" | "speaking">("calm");

  useEffect(() => {
    onStartRef.current = onStart;
  });

  useEffect(() => {
    if (!speakOnMount) return;
    const said = text.split("\n");
    const { chat } = amoraOrb.voice;
    let cancelled = false;
    const timers = new Set<number>();
    const wait = (ms: number) =>
      new Promise<void>((resolve) => {
        const handle = window.setTimeout(() => {
          timers.delete(handle);
          resolve();
        }, ms);
        timers.add(handle);
      });
    const reveal = (index: number, count: number) =>
      setShown((current) => current.map((value, at) => (at === index ? count : value)));
    const sentence = () => {
      voiceRef.current?.ripple(chat.rippleStrength);
      buzzSpeech();
    };

    async function run() {
      const reduce = prefersReducedMotion();
      await wait(reduce ? REDUCED_START_DELAY_MS : START_DELAY_MS);
      if (cancelled) return;
      if (rootRef.current?.closest("[hidden]")) {
        // 보이지 않는 칸이다. 말하지 않고 글만 둔다(이 날은 아직 말하지 않은 것으로 남는다).
        setShown(said.map(charCount));
        return;
      }
      onStartRef.current?.();
      if (reduce) {
        // 글은 처음부터 다 보인다. 말했다는 표시로 빛만 한 번 바꾼다.
        voiceRef.current?.pulse(1);
        buzzSpeech();
        return;
      }
      for (let index = 0; index < said.length; index += 1) {
        const chars = Array.from(said[index]);
        setMood("speaking");
        sentence();
        let count = 0;
        let step = 0;
        while (count < chars.length) {
          if (cancelled) return;
          const size = chars[count] === " " || Math.random() < 0.35 ? 2 : 1;
          const next = Math.min(chars.length, count + size);
          const before = chars.slice(0, count).join("");
          if (count > 0 && countSentenceStarts(chars.slice(0, next).join("")) > countSentenceStarts(before)) {
            // 한 줄 안에서 다음 문장이 시작된다. 잠깐 쉬고 새 문장의 물결과 진동.
            await wait(SENTENCE_PAUSE_MS);
            if (cancelled) return;
            sentence();
          }
          const piece = chars.slice(count, next).join("");
          count = next;
          step += 1;
          reveal(index, count);
          if (piece.includes(",")) {
            await wait(150);
          } else {
            if (step % 2 === 0) voiceRef.current?.pulse(chat.pulseStrength);
            await wait(32 + Math.random() * 28);
          }
        }
        if (cancelled) return;
        if (index < said.length - 1) await wait(LINE_GAP_MS);
      }
      if (!cancelled) setMood("calm");
    }

    void run();
    return () => {
      cancelled = true;
      for (const handle of timers) window.clearTimeout(handle);
      timers.clear();
    };
  }, [speakOnMount, text]);

  return (
    <div ref={rootRef} className="flex items-start gap-3" data-home-voice={speakOnMount ? "speak" : "still"}>
      <AmoraOrb size={orbSize} mood={mood} voiceRef={voiceRef} className="flex-none" />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5 pt-1">
        {lines.map((line, index) => (
          <p key={`${index}-${line}`} className="relative font-inv-serif text-[16.5px] leading-[1.55] tracking-[-0.01em]">
            <span className="invisible" aria-hidden="true">
              {line}
            </span>
            <span className="absolute inset-0" aria-hidden="true" data-home-voice-line={index}>
              {Array.from(line).slice(0, shown[index] ?? charCount(line)).join("")}
            </span>
            <span className="sr-only">{line}</span>
          </p>
        ))}
      </div>
    </div>
  );
}
