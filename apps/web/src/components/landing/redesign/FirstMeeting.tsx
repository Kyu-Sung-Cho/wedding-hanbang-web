"use client";

import { useEffect, useRef, useState } from "react";
import {
  FIRST_CHAT_COPY,
  FIRST_MEETING_COPY,
  START_COPY,
  type FirstMeetingTimingChoice,
  type PreparationStartStage,
} from "@hanbang/shared/invitation";

import AmoraOrb, { type AmoraOrbVoice } from "@/components/ui/AmoraOrb";
import Button from "@/components/ui/Button";
import { clearFirstMeetingAnswers, rememberFirstMeetingAnswers } from "@/lib/amora/firstMeetingAnswers";

import { landingContent } from "./landingContent";
import TrackedLandingLink from "./TrackedLandingLink";

/** 아모라 말 한 줄 또는 사람 답 하나. 아모라 말은 `shown` 글자까지만 보이고, 읽어 주는 글은 처음부터 다 있다. */
type Line = { id: number; who: "amora" | "you"; text: string; shown: number };
type Ask = "stage" | "timing" | null;
type OrbMood = "calm" | "working" | "speaking";

/** 처음 그림(서버 그림)부터 있는 두 줄. 보이는 글자는 비어 있고, 들어온 뒤 오브가 한 글자씩 말한다. */
const OPENING: readonly Line[] = FIRST_MEETING_COPY.greeting.map((text, id) => ({ id, who: "amora", text, shown: 0 }));

/** 칩이 하나씩 올라오는 간격(시안 그대로). */
const CHIP_DELAYS_MS = [0, 60, 110, 150, 180] as const;

/**
 * 웹 진동은 되는 기기(안드로이드 크롬)에서만 문장을 시작할 때 아주 짧게 한 번. 처음 누르기 전에는 브라우저가 막고
 * 경고를 남기므로 부르지 않는다. 기본값(켜 둠)은 파운더 확인을 기다린다(PR 설명). 앱 진동은 새 네이티브 빌드가
 * 필요해 이 PR 밖이다.
 */
const SPEECH_VIBRATION = true;
const VIBRATE_MS = 10;

function buzz() {
  if (!SPEECH_VIBRATION || typeof navigator === "undefined") return;
  const nav = navigator as Navigator & { userActivation?: { hasBeenActive?: boolean } };
  if (typeof nav.vibrate !== "function" || nav.userActivation?.hasBeenActive === false) return;
  try {
    nav.vibrate(VIBRATE_MS);
  } catch {
    // 진동을 막아 둔 브라우저다. 말은 그대로 이어 간다.
  }
}

function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function visibleText(line: Line): string {
  return line.who === "amora" ? Array.from(line.text).slice(0, line.shown).join("") : line.text;
}

/**
 * 랜딩 첫 만남(2026-12-03 아모라 구슬 시안 ①, 파운더 "시안대로 시작").
 *
 * 들어오면 오브가 먼저 말을 건다: 인사 두 줄 → 준비 단계 칩 셋 → 아모라의 대답 → 예식 시기 칩 넷 → 마무리 두 줄 →
 * "이어서 시작하기"(로그인·가입을 거쳐 첫 대화로)와 "예시 커플로 둘러보기". 가입 전이라 AI 를 부르지 않는다. 말은 전부
 * `FIRST_MEETING_COPY` 의 정해 둔 문장이다.
 *
 * 말하는 모습(시안의 움직임 규칙): 글자가 나오는 동안 오브가 조금 빨리 돌고(`speaking`) 두 번에 한 번 살짝 커졌다
 * 돌아오며, 문장을 시작할 때 물결이 한 번 퍼진다. 답을 고른 뒤 잠깐은 생각하듯 더 빨리 돈다(`working`). 움직임 줄이기
 * 설정이면 회전과 물결 없이 빛만 바뀌고 글자는 한 번에 보인다.
 *
 * 고른 답은 두 질문에 다 답했을 때 이 브라우저에만 적는다(`rememberFirstMeetingAnswers`). 서버·이용 통계로 보내지
 * 않는다. 칩 누름은 계측하지 않는다. 계측은 마지막 두 링크의 자리 이름뿐이다.
 */
export default function FirstMeeting() {
  const { start } = landingContent;
  const [lines, setLines] = useState<readonly Line[]>(OPENING);
  const [ask, setAsk] = useState<Ask>(null);
  const [done, setDone] = useState(false);
  const [mood, setMood] = useState<OrbMood>("calm");
  const orb = useRef<AmoraOrbVoice | null>(null);
  const cardRef = useRef<HTMLElement>(null);
  const threadRef = useRef<HTMLDivElement>(null);
  const answerRef = useRef<((value: string) => void) | null>(null);
  /** 칩을 키보드·초점으로 골랐다. 다음 칩(또는 마지막 링크)이 나오면 초점을 그리로 옮긴다. */
  const keepFocusRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    let nextId = OPENING.length;
    const timers = new Set<number>();

    const wait = (ms: number) =>
      new Promise<void>((resolve) => {
        const handle = window.setTimeout(() => {
          timers.delete(handle);
          resolve();
        }, ms);
        timers.add(handle);
      });

    const reveal = (id: number, shown: number) =>
      setLines((current) => current.map((line) => (line.id === id ? { ...line, shown } : line)));

    /** 한 줄을 말한다. 끝까지 말했으면 true, 화면을 떠났으면 false. */
    async function speak(text: string, existingId?: number): Promise<boolean> {
      const chars = Array.from(text);
      const reduce = prefersReducedMotion();
      const id = existingId ?? nextId++;
      if (existingId === undefined) {
        setLines((current) => [...current, { id, who: "amora", text, shown: reduce ? chars.length : 0 }]);
      }
      if (reduce) {
        reveal(id, chars.length);
        orb.current?.pulse(1);
        buzz();
        await wait(420);
        return !cancelled;
      }
      setMood("speaking");
      orb.current?.ripple();
      buzz();
      let shown = 0;
      let step = 0;
      while (shown < chars.length) {
        if (cancelled) return false;
        const size = chars[shown] === " " || Math.random() < 0.35 ? 2 : 1;
        const piece = chars.slice(shown, shown + size).join("");
        shown = Math.min(chars.length, shown + size);
        step += 1;
        reveal(id, shown);
        if (/[.?!]/u.test(piece) && shown < chars.length) {
          // 한 줄 안에서 다음 문장으로 넘어간다. 잠깐 쉬고 새 문장의 물결과 진동.
          await wait(300);
          if (cancelled) return false;
          orb.current?.ripple();
          buzz();
        } else if (piece.includes(",")) {
          await wait(150);
        } else {
          if (step % 2 === 0) orb.current?.pulse(0.7 + Math.random() * 0.6);
          await wait(32 + Math.random() * 28);
        }
      }
      return !cancelled;
    }

    function answer(text: string) {
      const id = nextId++;
      setLines((current) => [...current, { id, who: "you", text, shown: Array.from(text).length }]);
    }

    function choose<T extends string>(kind: Exclude<Ask, null>): Promise<T> {
      return new Promise<T>((resolve) => {
        answerRef.current = (value) => resolve(value as T);
        setAsk(kind);
      });
    }

    async function think() {
      setMood("working");
      await wait(prefersReducedMotion() ? 200 : 700);
    }

    async function run() {
      await wait(prefersReducedMotion() ? 150 : 1000);
      if (cancelled) return;
      for (const [id, text] of FIRST_MEETING_COPY.greeting.entries()) {
        if (!(await speak(text, id))) return;
      }
      setMood("calm");

      const stage = await choose<PreparationStartStage>("stage");
      if (cancelled) return;
      // 새로 답하기 시작했다. 이 브라우저에 남아 있던 앞 답(같은 기기를 쓰는 다른 사람의 것일 수도 있다)은 지운다 —
      // 끝까지 답하지 않고 가입해도 남의 답이 첫 대화로 이어지지 않게.
      clearFirstMeetingAnswers();
      answer(FIRST_CHAT_COPY.stages.find((option) => option.id === stage)?.answer ?? "");
      await think();
      for (const text of FIRST_MEETING_COPY.stageReplies[stage]) {
        if (!(await speak(text))) return;
      }
      setMood("calm");

      const timing = await choose<FirstMeetingTimingChoice>("timing");
      if (cancelled) return;
      answer(FIRST_MEETING_COPY.timings.find((option) => option.id === timing)?.answer ?? "");
      // 두 질문에 다 답했다. 이 브라우저에만 적는다(가입 뒤 첫 대화가 이어 받는다).
      rememberFirstMeetingAnswers(stage, timing);
      await think();
      const close = timing === "unknown" ? FIRST_MEETING_COPY.closeUnknown : FIRST_MEETING_COPY.closeKnown;
      if (!(await speak(close))) return;
      if (!(await speak(FIRST_MEETING_COPY.handoff))) return;
      setMood("calm");
      setDone(true);
    }

    void run();
    return () => {
      cancelled = true;
      for (const handle of timers) window.clearTimeout(handle);
      timers.clear();
      answerRef.current = null;
    };
  }, []);

  // 새 줄이 생기면 대화 칸의 맨 아래를 보인다(카드 높이가 다 차면 대화 칸만 넘긴다).
  useEffect(() => {
    const thread = threadRef.current;
    if (thread) thread.scrollTop = thread.scrollHeight;
  }, [lines, ask, done]);

  useEffect(() => {
    if (!keepFocusRef.current) return;
    const card = cardRef.current;
    const target = ask
      ? card?.querySelector<HTMLElement>("[data-first-meeting-choice] button")
      : done
        ? card?.querySelector<HTMLElement>("[data-first-meeting-continue] a")
        : null;
    if (!target) return;
    keepFocusRef.current = false;
    target.focus({ preventScroll: true });
  }, [ask, done]);

  function pick(value: string) {
    const respond = answerRef.current;
    if (!respond) return;
    answerRef.current = null;
    keepFocusRef.current = Boolean(cardRef.current?.contains(document.activeElement));
    setAsk(null);
    respond(value);
  }

  const choices =
    ask === "stage"
      ? FIRST_CHAT_COPY.stages.map(({ id, label }) => ({ id: id as string, label }))
      : ask === "timing"
        ? FIRST_MEETING_COPY.timings.map(({ id, label }) => ({ id: id as string, label }))
        : [];

  return (
    <>
      {/* 이름(amora)이 바로 위 제목에 있어 오브는 읽어 주지 않는다. */}
      <div className="first-meeting-orb-in absolute inset-x-0 top-[128px] flex justify-center">
        <AmoraOrb size={150} mood={mood} decorative voiceRef={orb} />
      </div>

      <section
        ref={cardRef}
        aria-label={FIRST_MEETING_COPY.region}
        data-first-meeting
        // 아모라의 말은 낱말 단위로 줄을 바꾼다(웹 전체 규칙, `break-keep`). 시작 화면 틀은 글자 단위(`word-break:normal`)라
        // 그대로 두면 "마음이"가 "마 / 음이"로 갈린다(2026-12-03 390px 실측).
        className="absolute inset-x-3 bottom-3 mx-auto flex max-h-[calc(100%_-_306px)] max-w-[440px] flex-col gap-3.5 break-keep rounded-[36px] bg-inv-white/86 px-[22px] pb-5 pt-[26px] backdrop-blur-[24px] md:bottom-10 md:max-h-[calc(100%_-_334px)]"
      >
        <div ref={threadRef} aria-live="polite" className="scrollbar-hide flex min-h-0 flex-col gap-2.5 overflow-y-auto">
          {lines.map((line) =>
            line.who === "amora" ? (
              <p key={line.id} className="m-0 font-inv-serif text-[19px] leading-[1.5] tracking-[-0.01em]">
                {/* 보이는 글자는 한 글자씩 늘고, 읽어 주는 글은 처음부터 한 번에 있다(글자마다 읽히지 않게). */}
                <span aria-hidden="true">{visibleText(line)}</span>
                <span className="sr-only">{line.text}</span>
              </p>
            ) : (
              <p
                key={line.id}
                className="first-meeting-pop m-0 max-w-[82%] self-end rounded-[20px] bg-inv-stone px-3.5 py-[9px] text-[14px] leading-[1.5]"
              >
                {line.text}
              </p>
            ),
          )}
        </div>

        {ask ? (
          <div
            role="group"
            aria-label={ask === "stage" ? FIRST_MEETING_COPY.stageGroup : FIRST_MEETING_COPY.timingGroup}
            data-first-meeting-choice={ask}
            className="flex shrink-0 flex-wrap gap-2"
          >
            {choices.map((choice, index) => (
              <Button
                key={choice.id}
                variant="outline"
                size="pill-42"
                weight="medium"
                className="first-meeting-pop px-4"
                style={{ animationDelay: `${CHIP_DELAYS_MS[Math.min(index, CHIP_DELAYS_MS.length - 1)]}ms` }}
                onClick={() => pick(choice.id)}
              >
                {choice.label}
              </Button>
            ))}
          </div>
        ) : null}

        {done ? (
          <div data-first-meeting-continue className="first-meeting-pop flex shrink-0 flex-col gap-1">
            <TrackedLandingLink
              href={start.continue.href}
              source="landing_hero_primary"
              prefetch={false}
              variant="ink"
              size="pill-56"
              weight="bold"
            >
              {FIRST_MEETING_COPY.continue}
            </TrackedLandingLink>
            <TrackedLandingLink
              href={start.example.href}
              source="landing_hero_secondary"
              variant="text"
              size="pill-44"
              weight="medium"
            >
              {START_COPY.example}
            </TrackedLandingLink>
          </div>
        ) : null}
      </section>
    </>
  );
}
