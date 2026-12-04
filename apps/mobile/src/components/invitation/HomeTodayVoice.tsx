import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, StyleSheet, View } from "react-native";
import { useFocusEffect } from "expo-router";
import { amoraOrb } from "@hanbang/design-tokens";
import { HOME_TODAY_VOICE_TIMING, homeTodaySpeechSteps } from "@hanbang/shared/invitation";
import { Text } from "@/components/ui/AppText";
import AmoraOrb, { useReduceMotion, type AmoraOrbVoice } from "@/components/ui/AmoraOrb";
import { runHomeTodaySpeech } from "./homeTodaySpeech.mjs";
import { em, lineHeight, typo } from "./invitationStyle";

function charCount(line: string): number {
  return Array.from(line).length;
}

/**
 * 홈의 말하는 구슬(2026-12-03 구슬 시안 ③, 2026-12-04 파운더 "앱 시작"). 웹 `HomeTodayVoice` 와 같은 순서로 말한다.
 *
 * `speak` 이면 들어온 뒤 0.9초에 구슬이 줄을 한 글자씩 말한다. 글자가 나오는 동안 조금 빨리 돌고(`speaking`) 두 번에 한 번
 * 숨 쉬듯 커졌다 돌아오며, 줄과 문장을 시작할 때 물결이 한 번 난다. 자주 여는 화면이라 대화와 같은 세기로 작게 움직인다
 * (`amoraOrb.voice.chat`). 다 말하면 조용해진다. 진동은 없다(앱에 진동 모듈이 없어 다음 앱 빌드와 함께 한다).
 *
 * `speak` 이 아니면(오늘 이미 말했으면) 글을 처음부터 다 보이고 구슬은 가만히 있다. 움직임 줄이기 설정이면 글을 한 번에
 * 보이고 빛만 한 번 바꾼다. 화면 읽기 프로그램은 처음부터 줄 전체를 읽는다. 자리는 다 말한 글만큼 미리 잡아 두어 아래 칸이
 * 밀리지 않는다.
 *
 * 말할지는 처음 그릴 때 한 번 정한다. 정말 말을 시작한 때 `onStart` 를 한 번 부른다(하루 한 번 기억은 그때 남긴다). 그 전에
 * 떠나거나, 그때 이 화면이 보이지 않으면(다른 탭, 앱이 뒤에 있음) 말하지 않고 글만 보이며 `onStart` 도 부르지 않는다.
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
  const onStartRef = useRef(onStart);
  const reduceMotion = useReduceMotion();
  const reduceRef = useRef(reduceMotion);
  const focusedRef = useRef(false);
  const text = lines.join("\n");
  const [speakOnMount] = useState(speak);
  const [shown, setShown] = useState<readonly number[]>(() => lines.map((line) => (speakOnMount ? 0 : charCount(line))));
  const [mood, setMood] = useState<"calm" | "speaking">("calm");

  useEffect(() => {
    onStartRef.current = onStart;
  });

  useEffect(() => {
    reduceRef.current = reduceMotion;
    // 움직임 줄이기면 말하기 전에도 글을 다 보인다.
    if (reduceMotion) setShown(text.split("\n").map(charCount));
  }, [reduceMotion, text]);

  useFocusEffect(
    useCallback(() => {
      focusedRef.current = true;
      return () => {
        focusedRef.current = false;
      };
    }, []),
  );

  useEffect(() => {
    if (!speakOnMount) return undefined;
    const said = text.split("\n");
    const { chat } = amoraOrb.voice;
    return runHomeTodaySpeech({
      steps: homeTodaySpeechSteps(said),
      startDelayMs: HOME_TODAY_VOICE_TIMING.startDelayMs,
      reducedStartDelayMs: HOME_TODAY_VOICE_TIMING.reducedStartDelayMs,
      isReducedMotion: () => reduceRef.current,
      canSpeak: () => focusedRef.current && AppState.currentState !== "background",
      onStart: () => onStartRef.current?.(),
      onShowAll: () => setShown(said.map(charCount)),
      onGlow: () => voiceRef.current?.pulse(1),
      onStep: (step) => {
        if (step.kind === "line") {
          setMood("speaking");
          voiceRef.current?.ripple(chat.rippleStrength);
        } else if (step.kind === "sentence") {
          voiceRef.current?.ripple(chat.rippleStrength);
        } else if (step.kind === "reveal") {
          setShown((current) => current.map((value, at) => (at === step.line ? step.count : value)));
        } else {
          voiceRef.current?.pulse(chat.pulseStrength);
        }
      },
      onDone: () => setMood("calm"),
    });
  }, [speakOnMount, text]);

  return (
    <View style={styles.root}>
      <AmoraOrb size={orbSize} mood={mood} voiceRef={voiceRef} />
      <View style={styles.lines}>
        {lines.map((line, index) => (
          // 읽기만 하는 줄이라 하나로 묶어 줄 전체를 읽게 한다(누를 것이 없다).
          <View key={`${index}-${line}`} style={styles.line} accessible accessibilityLabel={line}>
            <Text style={[styles.text, styles.reserve]}>{line}</Text>
            <Text style={[styles.text, styles.typed]}>
              {Array.from(line).slice(0, shown[index] ?? charCount(line)).join("")}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  lines: { flex: 1, minWidth: 0, gap: 2, paddingTop: 4 },
  line: { position: "relative" },
  text: { ...typo.serif, fontSize: 16.5, lineHeight: lineHeight(16.5, 1.55), letterSpacing: em(16.5, -0.01) },
  // 다 말한 글만큼 자리를 잡는 보이지 않는 줄. 그 위에 지금까지 말한 글을 겹쳐 그린다.
  reserve: { opacity: 0 },
  typed: { position: "absolute", top: 0, left: 0, right: 0 },
});
