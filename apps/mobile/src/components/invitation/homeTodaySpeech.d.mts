import type { HomeTodaySpeechStep } from "@hanbang/shared/invitation";

export type HomeTodaySpeechOptions = {
  steps: readonly HomeTodaySpeechStep[];
  startDelayMs: number;
  reducedStartDelayMs: number;
  isReducedMotion: () => boolean;
  canSpeak: () => boolean;
  onStart: () => void;
  onShowAll: () => void;
  onGlow: () => void;
  onStep: (step: Exclude<HomeTodaySpeechStep, { kind: "wait" }>) => void;
  onDone: () => void;
  setTimer?: (callback: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
};

export function runHomeTodaySpeech(options: HomeTodaySpeechOptions): () => void;
