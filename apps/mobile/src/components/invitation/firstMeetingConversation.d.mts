import type {
  FirstMeetingSpeechStep,
  FirstMeetingTimingChoice,
  PreparationStartStage,
} from "@hanbang/shared/invitation";

/** 대화 칸의 한 줄. 아모라 말은 `shown` 글자까지만 보이고, 읽어 주는 글은 처음부터 다 있다. */
export type FirstMeetingLine = { id: number; who: "amora" | "you"; text: string; shown: number };
export type FirstMeetingAsk = "stage" | "timing";
export type FirstMeetingMood = "calm" | "working" | "speaking";

export type FirstMeetingScript = {
  /** 처음부터 있는 인사 줄(id 는 0 부터 순서대로). */
  greeting: readonly string[];
  replies: (stage: PreparationStartStage) => readonly string[];
  closing: (timing: FirstMeetingTimingChoice) => readonly string[];
  stageAnswer: (stage: PreparationStartStage) => string;
  timingAnswer: (timing: FirstMeetingTimingChoice) => string;
  lineSteps: (text: string) => readonly FirstMeetingSpeechStep[];
};

export type FirstMeetingConversationOptions = {
  script: FirstMeetingScript;
  timing: {
    startDelayMs: number;
    reducedStartDelayMs: number;
    thinkMs: number;
    reducedThinkMs: number;
    reducedLineMs: number;
  };
  isReducedMotion: () => boolean;
  on: {
    /** 새 줄을 놓는다(아모라 말 또는 내 답). */
    line: (line: FirstMeetingLine) => void;
    /** 아모라가 한 차례(인사·대답·마무리)를 말하기 시작한다. 그 차례의 줄 전부다(화면 읽기 프로그램에 한 번 알린다). */
    speak: (lines: readonly string[]) => void;
    reveal: (id: number, count: number) => void;
    mood: (mood: FirstMeetingMood) => void;
    ripple: () => void;
    pulse: (strength: number) => void;
    /** 칩을 보인다. null 이면 칩을 거둔다. */
    ask: (kind: FirstMeetingAsk | null) => void;
    /** 새로 답하기 시작했다. 이 기기에 남은 앞 답을 지운다. */
    forget: () => void;
    /** 두 질문에 다 답했다. 이 기기에만 남긴다. */
    remember: (stage: PreparationStartStage, timing: FirstMeetingTimingChoice) => void;
    done: () => void;
  };
  setTimer?: (callback: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
};

export type FirstMeetingConversation = {
  /** 칩을 눌렀다. 지금 묻는 것의 답이면 받고 true, 아니면(이미 답했거나 멈췄으면) false. */
  choose(kind: "stage", value: PreparationStartStage): boolean;
  choose(kind: "timing", value: FirstMeetingTimingChoice): boolean;
  stop(): void;
};

export function runFirstMeeting(options: FirstMeetingConversationOptions): FirstMeetingConversation;
