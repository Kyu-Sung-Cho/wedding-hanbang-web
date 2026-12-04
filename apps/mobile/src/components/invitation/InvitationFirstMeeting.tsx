import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Platform,
  ScrollView,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { useFocusEffect } from "expo-router";
import {
  FIRST_CHAT_COPY,
  FIRST_MEETING_COPY,
  FIRST_MEETING_ENTRANCE,
  FIRST_MEETING_VOICE_TIMING,
  START_COPY,
  firstMeetingClosing,
  firstMeetingLineSteps,
  firstMeetingStageAnswer,
  firstMeetingTimingAnswer,
  type FirstMeetingTimingChoice,
  type PreparationStartStage,
} from "@hanbang/shared/invitation";
import { Text } from "@/components/ui/AppText";
import AmoraOrb, { useReduceMotion, type AmoraOrbVoice } from "@/components/ui/AmoraOrb";
import InvitationButton from "./InvitationButton";
import {
  runFirstMeeting,
  type FirstMeetingAsk,
  type FirstMeetingConversation,
  type FirstMeetingLine,
  type FirstMeetingMood,
  type FirstMeetingScript,
} from "./firstMeetingConversation.mjs";
import { em, glass, lineHeight, palette, typo } from "./invitationStyle";

const USE_NATIVE_DRIVER = Platform.OS !== "web";

/** 처음 그림부터 있는 인사 두 줄. 보이는 글자는 비어 있고, 들어온 뒤 오브가 한 글자씩 말한다(웹과 같다). */
const OPENING: readonly FirstMeetingLine[] = FIRST_MEETING_COPY.greeting.map((text, id) => ({ id, who: "amora", text, shown: 0 }));

/** 대본과 말하는 순서. 웹 랜딩 `FirstMeeting` 과 같은 공유 계약에서만 온다. */
const SCRIPT: FirstMeetingScript = {
  greeting: FIRST_MEETING_COPY.greeting,
  replies: (stage) => FIRST_MEETING_COPY.stageReplies[stage],
  closing: (timing) => firstMeetingClosing(timing),
  stageAnswer: (stage) => firstMeetingStageAnswer(stage),
  timingAnswer: (timing) => firstMeetingTimingAnswer(timing),
  lineSteps: (text) => firstMeetingLineSteps(text),
};

type Choice = { kind: "stage"; id: PreparationStartStage; label: string } | { kind: "timing"; id: FirstMeetingTimingChoice; label: string };

function choicesFor(ask: FirstMeetingAsk | null): readonly Choice[] {
  if (ask === "stage") return FIRST_CHAT_COPY.stages.map(({ id, label }) => ({ kind: "stage", id, label }));
  if (ask === "timing") return FIRST_MEETING_COPY.timings.map(({ id, label }) => ({ kind: "timing", id, label }));
  return [];
}

function visibleText(line: FirstMeetingLine): string {
  return line.who === "amora" ? Array.from(line.text).slice(0, line.shown).join("") : line.text;
}

/**
 * 아모라가 한 차례를 말하기 시작할 때 화면 읽기 프로그램에 그 차례의 줄을 한 번에 알린다. iOS 는 읽던 말 뒤에 세운다. 웹 내보내기
 * (화면 찍기용 react-native-web)에는 줄 세우기 판이 없어 그냥 알린다(거기서는 아무 일도 하지 않는다).
 */
function announce(text: string) {
  if (typeof AccessibilityInfo.announceForAccessibilityWithOptions === "function") {
    AccessibilityInfo.announceForAccessibilityWithOptions(text, { queue: true });
    return;
  }
  AccessibilityInfo.announceForAccessibility(text);
}

function chipDelay(index: number): number {
  const delays = FIRST_MEETING_ENTRANCE.chipDelaysMs;
  return delays[Math.min(index, delays.length - 1)];
}

/**
 * 나타나는 움직임 하나(0 → 1). 움직임 줄이기 설정이면 처음부터 1 이고, 도중에 켜면 바로 끝낸다. 크기(transform)와
 * 투명도에만 쓴다.
 */
export function useAppear({ durationMs, delayMs = 0, ease }: { durationMs: number; delayMs?: number; ease: readonly number[] }) {
  const reduce = useReduceMotion();
  const progress = useRef(new Animated.Value(reduce ? 1 : 0)).current;
  const easeRef = useRef(ease);
  useEffect(() => {
    if (reduce) {
      progress.stopAnimation();
      progress.setValue(1);
      return undefined;
    }
    const [x1, y1, x2, y2] = easeRef.current;
    const animation = Animated.timing(progress, {
      toValue: 1,
      duration: durationMs,
      delay: delayMs,
      easing: Easing.bezier(x1, y1, x2, y2),
      useNativeDriver: USE_NATIVE_DRIVER,
    });
    animation.start();
    return () => animation.stop();
  }, [reduce, progress, durationMs, delayMs]);
  return progress;
}

/** 새 말풍선·칩·마지막 단추가 아래에서 살짝 떠오르며 나타난다(웹 `first-meeting-pop`). */
function Pop({ delayMs = 0, style, children }: { delayMs?: number; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const progress = useAppear({ durationMs: FIRST_MEETING_ENTRANCE.popMs, delayMs, ease: FIRST_MEETING_ENTRANCE.riseEase });
  const translateY = progress.interpolate({ inputRange: [0, 1], outputRange: [FIRST_MEETING_ENTRANCE.riseOffset, 0] });
  return <Animated.View style={[style, { opacity: progress, transform: [{ translateY }] }]}>{children}</Animated.View>;
}

type Props = {
  /** 오브의 위 자리와 크기(시작 화면이 정한다). 크기가 0 이면 오브를 그리지 않는다. */
  orbTop: number;
  orbSize: number;
  /** 카드가 자랄 수 있는 가장 큰 높이. 그보다 길어지면 대화 칸만 넘긴다. 모르면(처음 그림) 막지 않는다. */
  cardMaxHeight?: number;
  /** 카드 아래 안쪽 여백(홈 표시줄 자리를 품는다). */
  cardPaddingBottom: number;
  /** "이어서 시작하기". */
  onContinue: () => void;
  /** "예시 커플로 둘러보기". */
  onExample: () => void;
  /** 첫 칩을 눌러 새로 답하기 시작했다. 이 기기에 남은 앞 답을 지운다. */
  onBeginAnswers: () => void;
  /** 두 질문에 다 답했다. 이 기기에만 남긴다(가입 뒤 첫 대화가 이어 받는다). */
  onAnswered: (stage: PreparationStartStage, timing: FirstMeetingTimingChoice) => void;
};

/**
 * 시작 화면 첫 만남(2026-12-03 아모라 구슬 시안 ①, 2026-12-04 파운더 "앱 시작"). 웹 랜딩 `FirstMeeting` 과 같은 대화다.
 *
 * 들어오면 오브가 먼저 말을 건다: 인사 두 줄 → 준비 단계 칩 셋 → 아모라의 대답 → 예식 시기 칩 넷 → 마무리 두 줄 →
 * "이어서 시작하기"(로그인·가입을 거쳐 첫 대화로)와 "예시 커플로 둘러보기". 가입 전이라 AI 도 서버도 부르지 않는다. 말은 전부
 * `FIRST_MEETING_COPY` 의 정해 둔 문장이다.
 *
 * 말하는 모습: 글자가 나오는 동안 오브가 조금 빨리 돌고(`speaking`) 두 번에 한 번 살짝 커졌다 돌아오며, 문장을 시작할 때 물결이
 * 한 번 퍼진다. 답을 고른 뒤 잠깐은 생각하듯 더 빨리 돈다(`working`). 움직임 줄이기 설정이면 회전과 물결 없이 빛만 바뀌고 글자는
 * 한 번에 보인다. 진동은 없다(앱에 진동 모듈이 없어 다음 앱 빌드와 함께 한다).
 *
 * 화면 읽기: 아모라의 줄은 처음부터 문장 전체를 읽어 주고(글자마다 읽히지 않게), 한 차례(인사·대답·마무리)를 말하기 시작할 때 그
 * 줄들을 한 번에 알린다(이 화면이 보일 때만). 칩은 묶음 이름을 붙여 읽는다("준비 단계 이제 시작해요"). 카드 자체는 읽기 묶음으로
 * 만들지 않는다(안의 단추가 눌리지 않게 된다).
 *
 * 저장은 이 화면이 하지 않는다. 앞 답 지우기와 두 답 남기기는 부르는 쪽(루트 화면)이 맡는다.
 */
export default function InvitationFirstMeeting({
  orbTop,
  orbSize,
  cardMaxHeight,
  cardPaddingBottom,
  onContinue,
  onExample,
  onBeginAnswers,
  onAnswered,
}: Props) {
  const reduceMotion = useReduceMotion();
  const reduceRef = useRef(reduceMotion);
  const [lines, setLines] = useState<readonly FirstMeetingLine[]>(OPENING);
  const [ask, setAsk] = useState<FirstMeetingAsk | null>(null);
  const [done, setDone] = useState(false);
  const [mood, setMood] = useState<FirstMeetingMood>("calm");
  const voiceRef = useRef<AmoraOrbVoice | null>(null);
  const conversationRef = useRef<FirstMeetingConversation | null>(null);
  const answersRef = useRef({ onBeginAnswers, onAnswered });
  const threadRef = useRef<ScrollView>(null);
  // 이 화면이 보이는가. 로그인 화면을 위에 쌓아 열면 아래의 대화는 이어 가도(돌아오면 그대로 있다) 화면 읽기 프로그램에는 알리지
  // 않는다(로그인 화면 위로 인사가 읽히지 않게, 독립 검토).
  const focusedRef = useRef(true);
  useFocusEffect(
    useCallback(() => {
      focusedRef.current = true;
      return () => {
        focusedRef.current = false;
      };
    }, []),
  );
  const orbIn = useAppear({
    durationMs: FIRST_MEETING_ENTRANCE.orbInMs,
    delayMs: FIRST_MEETING_ENTRANCE.orbInDelayMs,
    ease: FIRST_MEETING_ENTRANCE.orbInEase,
  });

  useEffect(() => {
    reduceRef.current = reduceMotion;
  }, [reduceMotion]);

  useEffect(() => {
    answersRef.current = { onBeginAnswers, onAnswered };
  }, [onBeginAnswers, onAnswered]);

  useEffect(() => {
    const conversation = runFirstMeeting({
      script: SCRIPT,
      timing: FIRST_MEETING_VOICE_TIMING,
      isReducedMotion: () => reduceRef.current,
      on: {
        line: (line) => setLines((current) => [...current, line]),
        speak: (turn) => {
          if (focusedRef.current) announce(turn.join(" "));
        },
        reveal: (id, count) => setLines((current) => current.map((line) => (line.id === id ? { ...line, shown: count } : line))),
        mood: setMood,
        ripple: () => voiceRef.current?.ripple(),
        pulse: (strength) => voiceRef.current?.pulse(strength),
        ask: setAsk,
        forget: () => answersRef.current.onBeginAnswers(),
        remember: (stage, timing) => answersRef.current.onAnswered(stage, timing),
        done: () => setDone(true),
      },
    });
    conversationRef.current = conversation;
    return () => {
      conversation.stop();
      conversationRef.current = null;
    };
  }, []);

  function pick(choice: Choice) {
    const conversation = conversationRef.current;
    if (!conversation) return;
    if (choice.kind === "stage") conversation.choose("stage", choice.id);
    else conversation.choose("timing", choice.id);
  }

  const choices = choicesFor(ask);
  const groupLabel = ask === "timing" ? FIRST_MEETING_COPY.timingGroup : FIRST_MEETING_COPY.stageGroup;
  const orbScale = orbIn.interpolate({ inputRange: [0, 1], outputRange: [FIRST_MEETING_ENTRANCE.orbInScale, 1] });

  return (
    <>
      {orbSize > 0 ? (
        <Animated.View
          pointerEvents="none"
          style={[styles.orb, { top: orbTop, opacity: orbIn, transform: [{ scale: orbScale }] }]}
        >
          {/* 이름(amora)이 바로 위 로고에 있어 오브는 읽어 주지 않는다. */}
          <AmoraOrb size={orbSize} mood={mood} decorative voiceRef={voiceRef} />
        </Animated.View>
      ) : null}

      {/* 카드는 읽기 묶음으로 만들지 않는다(accessible·이름을 달면 안의 칩과 단추를 화면 읽기로 누를 수 없게 된다). */}
      <View style={[styles.card, { paddingBottom: cardPaddingBottom }, cardMaxHeight !== undefined && { maxHeight: cardMaxHeight }]}>
        {/* 새 줄이 생기거나(글 높이), 칩·마지막 단추가 나타나 대화 칸이 줄면(칸 높이) 맨 아래를 보인다(웹 첫 만남과 같다). */}
        <ScrollView
          ref={threadRef}
          style={styles.thread}
          contentContainerStyle={styles.threadContent}
          showsVerticalScrollIndicator={false}
          onContentSizeChange={() => threadRef.current?.scrollToEnd({ animated: false })}
          onLayout={() => threadRef.current?.scrollToEnd({ animated: false })}
        >
          {lines.map((line) =>
            line.who === "amora" ? (
              <Text key={line.id} accessible accessibilityLabel={line.text} style={[typo.serif, styles.say]}>
                {visibleText(line)}
              </Text>
            ) : (
              <Pop key={line.id} style={styles.bubble}>
                <Text style={[typo.sans, styles.bubbleText]}>{line.text}</Text>
              </Pop>
            ),
          )}
        </ScrollView>

        {choices.length > 0 ? (
          <View style={styles.chips}>
            {choices.map((choice, index) => (
              <Pop key={`${choice.kind}-${choice.id}`} delayMs={chipDelay(index)}>
                <InvitationButton
                  label={choice.label}
                  accessibilityLabel={`${groupLabel} ${choice.label}`}
                  onPress={() => pick(choice)}
                  variant="outline"
                  height={42}
                  paddingHorizontal={16}
                  fontSize={14}
                  weight="500"
                />
              </Pop>
            ))}
          </View>
        ) : null}

        {done ? (
          <Pop style={styles.cta}>
            <InvitationButton label={FIRST_MEETING_COPY.continue} onPress={onContinue} variant="ink" height={56} fontSize={16} weight="700" />
            <InvitationButton label={START_COPY.example} onPress={onExample} variant="plain" height={44} fontSize={14} weight="500" />
          </Pop>
        ) : null}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  orb: { position: "absolute", left: 0, right: 0, alignItems: "center" },
  // 웹 첫 만남 카드와 같은 값: 아래·옆 12, 반경 36, 흰색 86%, 안쪽 위 26·옆 22, 사이 14. 흐림(24px)은 새 네이티브 모듈 없이
  // 못 그려 같은 반투명 흰색만 쓴다(11-17 시작 화면과 같다).
  card: {
    position: "absolute",
    left: 12,
    right: 12,
    bottom: 12,
    backgroundColor: glass.startCard,
    borderRadius: 36,
    paddingTop: 26,
    paddingHorizontal: 22,
    gap: 14,
  },
  thread: { flexGrow: 0, flexShrink: 1 },
  threadContent: { gap: 10 },
  say: { fontSize: 19, lineHeight: lineHeight(19, 1.5), letterSpacing: em(19, -0.01) },
  bubble: {
    alignSelf: "flex-end",
    maxWidth: "82%",
    backgroundColor: palette.stone,
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  bubbleText: { fontSize: 14, lineHeight: lineHeight(14, 1.5) },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  cta: { gap: 4 },
});
