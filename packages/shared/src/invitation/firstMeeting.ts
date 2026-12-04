import { isPreparationStartStage } from "./conditions";
import { FIRST_CHAT_COPY, type PreparationStartStage } from "./copy";

/**
 * 첫 만남(2026-12-03, 파운더 원문 "시안대로 시작"). 랜딩에 들어오면 아모라가 먼저 인사하고, 정해 둔 칩으로 준비
 * 단계와 예식 시기를 묻는다.
 *
 * - 가입 전에는 AI 를 부르지 않는다. 아모라의 말은 전부 이 파일의 문장이다.
 * - 고른 답은 그 브라우저(앱이면 그 기기) 안에만 둔다. 서버·이용 통계·오류 기록으로 보내지 않는다.
 * - 가입 뒤 첫 대화(조건 묻기, `FIRST_CHAT_COPY`)가 그 답을 이어 받는다. 같은 것을 다시 묻지 않는다: 준비 단계는
 *   골라 둔 채로 두고, 예식 시기는 그 안의 달만 보여 주며 몇 월이 좋은지로 좁혀 묻는다.
 *
 * 대사의 출발점은 시안(아모라 구슬 시안)의 스크립트다. 오늘 되는 것만 약속하려고 두 줄을 고쳤다(PR 의 화면 문장
 * 표에 시안 문장과 나란히 적었다). 화면 문장은 파운더 승인(D-12) 전에는 병합하지 않는다.
 */

/** 시기 칩. 랜딩에서 고르는 그대로의 이름이다(올해·내년은 고른 날 기준). */
export type FirstMeetingTimingChoice = "this-year" | "next-first-half" | "next-second-half" | "unknown";

export const FIRST_MEETING_COPY = {
  /** 대화 카드의 이름(화면 읽기 프로그램이 읽는다). */
  region: "아모라와 첫 대화",
  greeting: ["안녕하세요, 저는 아모라예요.", "결혼 준비, 어디쯤 오셨어요?"],
  /** 준비 단계 칩 묶음의 이름. 칩 글자와 답은 첫 대화와 같은 정본(`FIRST_CHAT_COPY.stages`)이다. */
  stageGroup: "준비 단계",
  /** 단계를 고른 뒤 아모라가 하는 말. 마지막 줄이 예식 시기를 묻는다. */
  stageReplies: {
    start: ["잘 오셨어요. 처음엔 순서만 잡아도 마음이 편해져요.", "예식은 언제쯤 생각하세요?"],
    // 시안 원문 "알아보신 것부터 이어서 할게요."는 알아본 내용을 이어 받는다고 약속하는데, 가입 뒤 첫 대화는 그것을
    // 묻지 않는다. 오늘 되는 것만 말한다.
    researching: ["그럼 남은 것부터 하나씩 정해요.", "예식은 언제쯤 생각하세요?"],
    booked: ["정하신 곳이 있으면 훨씬 빨라요.", "예식은 언제예요?"],
  } satisfies Record<PreparationStartStage, readonly string[]>,
  timingGroup: "예식 시기",
  timings: [
    { id: "this-year", label: "올해 안에", answer: "올해 안이요" },
    { id: "next-first-half", label: "내년 상반기", answer: "내년 상반기요" },
    { id: "next-second-half", label: "내년 하반기", answer: "내년 하반기요" },
    { id: "unknown", label: "아직 몰라요", answer: "아직 몰라요" },
  ] as const satisfies readonly { id: FirstMeetingTimingChoice; label: string; answer: string }[],
  // 시안 원문 "좋아요. 그때에 맞춰 두 분 준비 순서를 세워 둘게요."는 준비 순서가 시기에 맞춰 짜인다고 약속하는데,
  // 준비 순서 단계는 시기와 상관없이 같다. 가입 뒤 첫 대화가 실제로 하는 일(그 시기 안의 달 고르기)을 말한다.
  closeKnown: "좋아요. 그중 몇 월이 좋을지부터 같이 정해요.",
  closeUnknown: "괜찮아요. 날짜 정하는 것부터 같이 해요.",
  handoff: "가입하면 방금 알려주신 것부터 이어서 시작해요.",
  continue: "이어서 시작하기",
} as const;

/** 고른 준비 단계를 사람 말로(내 답 말풍선). 첫 대화와 같은 정본(`FIRST_CHAT_COPY.stages`)이다. */
export function firstMeetingStageAnswer(stage: PreparationStartStage): string {
  return FIRST_CHAT_COPY.stages.find((option) => option.id === stage)?.answer ?? "";
}

/** 고른 시기를 사람 말로(내 답 말풍선). */
export function firstMeetingTimingAnswer(timing: FirstMeetingTimingChoice): string {
  return FIRST_MEETING_COPY.timings.find((option) => option.id === timing)?.answer ?? "";
}

/** 두 질문에 다 답한 뒤 아모라가 하는 마지막 두 줄: 시기에 맞춘 마무리, 그리고 가입 뒤로 넘기는 말. */
export function firstMeetingClosing(timing: FirstMeetingTimingChoice): readonly [string, string] {
  const close = timing === "unknown" ? FIRST_MEETING_COPY.closeUnknown : FIRST_MEETING_COPY.closeKnown;
  return [close, FIRST_MEETING_COPY.handoff];
}

/**
 * 첫 만남에서 오브가 말하는 박자. 웹 랜딩(`FirstMeeting`)과 앱 시작 화면(`InvitationFirstMeeting`, 2026-12-04 파운더
 * "앱 시작")이 같이 쓴다. 값은 2026-12-03 웹 첫 만남 그대로다.
 */
export const FIRST_MEETING_VOICE_TIMING = {
  /** 들어온 뒤 말을 시작하기까지(오브가 피어나는 동안은 말하지 않는다). */
  startDelayMs: 1000,
  /** 움직임 줄이기 설정이면 짧게 기다린다. */
  reducedStartDelayMs: 150,
  /** 답을 고른 뒤 생각하듯 빨리 도는 시간. */
  thinkMs: 700,
  reducedThinkMs: 200,
  /** 움직임 줄이기 설정이면 한 줄을 한 번에 보이고 이만큼 기다린다. */
  reducedLineMs: 420,
  /** 한 줄 안에서 다음 문장으로 넘어가기 전에 쉬는 시간. */
  sentencePauseMs: 300,
  /** 쉼표를 말한 뒤 쉬는 시간. */
  commaPauseMs: 150,
  /** 글자 사이의 기다림: 가장 짧은 값과 거기에 더하는 흔들림. */
  charMinMs: 32,
  charJitterMs: 28,
  /** 한 번에 두 글자가 나올 확률. 빈칸에서 시작하면 늘 두 글자다. */
  doubleCharChance: 0.35,
  /** 두 번에 한 번 쉬는 숨의 세기: 가장 작은 값과 거기에 더하는 흔들림. */
  pulseMinStrength: 0.7,
  pulseJitterStrength: 0.6,
} as const;

/**
 * 첫 만남 화면이 나타나는 움직임(2026-12-03 시안 값). 웹은 같은 값을 `globals.css` 의 `first-meeting-*` 에 적었고, 앱은
 * 여기서 읽는다(시험이 둘을 대조한다). 크기(transform)와 투명도만 바꾼다. 움직임 줄이기 설정이면 둘 다 움직이지 않는다.
 */
export const FIRST_MEETING_ENTRANCE = {
  /** 로고: 아래에서 살짝 떠오른다. */
  riseMs: 450,
  riseOffset: 6,
  riseEase: [0.23, 1, 0.32, 1],
  /** 오브: 조금 작게 시작해 피어난다. */
  orbInMs: 450,
  orbInDelayMs: 120,
  orbInScale: 0.92,
  orbInEase: [0.4, 0, 0.2, 1],
  /** 새 말풍선·칩·마지막 단추: 로고와 같은 꼴로 짧게. */
  popMs: 300,
  /** 칩이 하나씩 올라오는 간격(다섯째부터는 마지막 값). */
  chipDelaysMs: [0, 60, 110, 150, 180],
} as const;

/**
 * 오브가 한 줄을 말하는 한 걸음. 화면은 순서대로 따라 하기만 한다. 줄을 시작할 때(말하는 기분, 물결 한 번)는 화면이 먼저
 * 한다.
 *
 *   - `reveal`: 그 줄에서 보이는 글자 수.
 *   - `sentence`: 줄 안에서 다음 문장을 시작한다. 물결이 한 번 난다(웹은 진동도 한 번).
 *   - `pulse`: 숨(몸이 살짝 커졌다 돌아온다). `strength` 만큼.
 *   - `wait`: 기다린다.
 */
export type FirstMeetingSpeechStep =
  | { kind: "reveal"; count: number }
  | { kind: "sentence" }
  | { kind: "pulse"; strength: number }
  | { kind: "wait"; ms: number };

/**
 * 오브가 한 줄을 한 글자씩 말하는 순서. 한 번에 한두 글자가 나오고, 문장이 끝나면 잠깐 쉰 뒤 새 문장의 물결, 쉼표 뒤에는
 * 조금 쉬고, 그 밖에는 두 번에 한 번 숨을 쉰다. 2026-12-03 웹 첫 만남의 규칙 그대로다(`random` 을 부르는 순서까지).
 *
 * @param random 0 이상 1 미만의 수. 시험은 고정값을 넣는다.
 */
export function firstMeetingLineSteps(text: string, random: () => number = Math.random): FirstMeetingSpeechStep[] {
  const timing = FIRST_MEETING_VOICE_TIMING;
  const chars = Array.from(text);
  const steps: FirstMeetingSpeechStep[] = [];
  let shown = 0;
  let step = 0;
  while (shown < chars.length) {
    const size = chars[shown] === " " || random() < timing.doubleCharChance ? 2 : 1;
    const piece = chars.slice(shown, shown + size).join("");
    shown = Math.min(chars.length, shown + size);
    step += 1;
    steps.push({ kind: "reveal", count: shown });
    if (/[.?!]/u.test(piece) && shown < chars.length) {
      steps.push({ kind: "wait", ms: timing.sentencePauseMs }, { kind: "sentence" });
    } else if (piece.includes(",")) {
      steps.push({ kind: "wait", ms: timing.commaPauseMs });
    } else {
      if (step % 2 === 0) {
        steps.push({ kind: "pulse", strength: timing.pulseMinStrength + random() * timing.pulseJitterStrength });
      }
      steps.push({ kind: "wait", ms: timing.charMinMs + random() * timing.charJitterMs });
    }
  }
  return steps;
}

/** 고른 시기를 고른 날 기준의 해로 굳힌 값. "내년"이 해가 바뀐 뒤에 다른 해를 가리키지 않게 한다. */
export type FirstMeetingTiming =
  | { kind: "this-year" | "first-half" | "second-half"; year: number }
  | { kind: "unknown" };

export type FirstMeetingAnswers = {
  stage: PreparationStartStage;
  timing: FirstMeetingTiming;
  /** 고른 시각(ms). 이때부터 `FIRST_MEETING_TTL_MS` 가 지나면 쓰지 않는다. */
  savedAt: number;
};

/** 브라우저(기기) 저장 열쇠. 값 모양이 바뀌면 뒤 숫자를 올린다. */
export const FIRST_MEETING_STORAGE_KEY = "hanbang.firstMeeting.v1";

/** 고른 답을 이어 받는 기간. 메일 인증 같은 가입 단계를 하루 이틀 미뤄도 이어지게 7일로 둔다. */
export const FIRST_MEETING_TTL_MS = 7 * 24 * 60 * 60 * 1000;

// 이 제품은 한국 시간 하나만 쓴다(한국은 서머타임이 없어 +09:00 이 늘 맞다). `amoraFirstHello.ts` 와 같은 이유다.
const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

function kstYearMonth(now: number): { year: number; month: number } {
  const kst = new Date(now + KST_OFFSET_MS);
  return { year: kst.getUTCFullYear(), month: kst.getUTCMonth() + 1 };
}

/** 시기 칩을 고른 날 기준의 해로 굳힌다. */
export function firstMeetingTiming(choice: FirstMeetingTimingChoice, now: number): FirstMeetingTiming {
  const { year } = kstYearMonth(now);
  if (choice === "this-year") return { kind: "this-year", year };
  if (choice === "next-first-half") return { kind: "first-half", year: year + 1 };
  if (choice === "next-second-half") return { kind: "second-half", year: year + 1 };
  return { kind: "unknown" };
}

const MAX_STORED_LENGTH = 256;
const YEARED_KINDS: ReadonlySet<string> = new Set(["this-year", "first-half", "second-half"]);

/** 저장할 문자열. 단계·시기·고른 시각만 담는다(계정·기기를 가리키는 값은 넣지 않는다). */
export function serializeFirstMeetingAnswers(answers: FirstMeetingAnswers): string {
  const timing =
    answers.timing.kind === "unknown" ? { kind: "unknown" } : { kind: answers.timing.kind, year: answers.timing.year };
  return JSON.stringify({ v: 1, stage: answers.stage, timing, savedAt: answers.savedAt });
}

function parseTiming(value: unknown): FirstMeetingTiming | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (record.kind === "unknown") return { kind: "unknown" };
  if (typeof record.kind !== "string" || !YEARED_KINDS.has(record.kind)) return null;
  const year = record.year;
  if (typeof year !== "number" || !Number.isSafeInteger(year) || year < 2000 || year > 2200) return null;
  return { kind: record.kind as "this-year" | "first-half" | "second-half", year };
}

/**
 * 저장된 문자열에서 아직 쓸 수 있는 답을 꺼낸다. 모양이 깨졌거나, 기간이 지났거나, 고른 시각이 지금보다 뒤면
 * null 이다(기기 시계가 뒤로 돌아간 뒤 저장된 값이 영영 만료되지 않는 것을 막는다).
 */
export function parseFirstMeetingAnswers(
  raw: unknown,
  now: number,
  ttlMs: number = FIRST_MEETING_TTL_MS,
): FirstMeetingAnswers | null {
  if (typeof raw !== "string" || raw.length === 0 || raw.length > MAX_STORED_LENGTH) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return null;
  const record = parsed as Record<string, unknown>;
  if (record.v !== 1 || !isPreparationStartStage(record.stage)) return null;
  const timing = parseTiming(record.timing);
  if (!timing) return null;
  const savedAt = record.savedAt;
  if (typeof savedAt !== "number" || !Number.isFinite(savedAt)) return null;
  const age = now - savedAt;
  if (age < 0 || age > ttlMs) return null;
  return { stage: record.stage, timing, savedAt };
}

/** 가입 뒤 첫 대화가 랜딩의 답을 이어 받을 때 하는 말. */
export const FIRST_CHAT_CARRY_COPY = {
  greeting: "다시 만나서 반가워요. 알려주신 것부터 이어서 할게요.",
  /** 고른 시기 안에서 달을 좁혀 묻는다. `period` 는 "내년 상반기"처럼 받침 없는 말이거나 "올해 안이"다. */
  askMonth: (period: string) => `${period}라고 하셨죠. 몇 월이 좋으세요?`,
  unknownWhen: "날짜는 아직이라고 하셨죠. 마음에 둔 달이 있으면 골라 주세요.",
} as const;

/** 첫 대화가 랜딩의 답으로 바꾸는 것. null 인 칸은 첫 대화의 원래 값을 쓴다. */
export type FirstChatCarry = {
  stage: PreparationStartStage;
  /** 첫 인사(`FIRST_CHAT_COPY.greeting` 자리). 단계를 다시 묻지 않는다. */
  greeting: string;
  /** 달 고르기 위의 말. null 이면 원래 물음(`FIRST_CHAT_COPY.askWhen`). */
  askWhen: string | null;
  /** 달 고르기 카드의 해. null 이면 원래 해. */
  year: number | null;
  /** 고를 수 있는 달(첫 대화의 달 목록 안에서). null 이면 원래 목록 전부. */
  months: readonly number[] | null;
};

function yearWord(year: number, currentYear: number): string {
  if (year === currentYear) return "올해";
  if (year === currentYear + 1) return "내년";
  return `${year}년`;
}

/** 그 시기 안에서 아직 지나지 않은 달. 해가 지났거나 다 지났으면 빈 목록이다. */
function monthsWithin(
  timing: Exclude<FirstMeetingTiming, { kind: "unknown" }>,
  current: { year: number; month: number },
): number[] {
  if (timing.year < current.year || timing.year > current.year + 1) return [];
  if (timing.kind === "this-year" && timing.year !== current.year) return [];
  const inPeriod = FIRST_CHAT_COPY.months.filter((month) =>
    timing.kind === "first-half" ? month <= 6 : timing.kind === "second-half" ? month >= 7 : true,
  );
  return timing.year === current.year ? inPeriod.filter((month) => month >= current.month) : [...inPeriod];
}

/**
 * 랜딩의 답을 첫 대화에 옮긴다. 시기가 이미 지났으면(해가 바뀌었거나 그 안의 달이 다 지났다) 시기는 이어 받지 않고
 * 원래 물음으로 묻는다. 지난 시기를 "하셨죠"라고 되읽으면 틀린 말이 된다.
 */
export function firstChatCarryOver(answers: FirstMeetingAnswers, now: number): FirstChatCarry {
  const base = { stage: answers.stage, greeting: FIRST_CHAT_CARRY_COPY.greeting };
  const { timing } = answers;
  if (timing.kind === "unknown") {
    return { ...base, askWhen: FIRST_CHAT_CARRY_COPY.unknownWhen, year: null, months: null };
  }
  const current = kstYearMonth(now);
  const months = monthsWithin(timing, current);
  if (months.length === 0) return { ...base, askWhen: null, year: null, months: null };
  const period =
    timing.kind === "this-year"
      ? "올해 안이"
      : `${yearWord(timing.year, current.year)} ${timing.kind === "first-half" ? "상반기" : "하반기"}`;
  return { ...base, askWhen: FIRST_CHAT_CARRY_COPY.askMonth(period), year: timing.year, months };
}
