import { useState } from "react";
import { Animated, Image, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  FIRST_MEETING_ENTRANCE,
  START_COPY,
  type FirstMeetingTimingChoice,
  type PreparationStartStage,
} from "@hanbang/shared/invitation";
import { Text } from "@/components/ui/AppText";
import InvitationButton from "./InvitationButton";
import InvitationFirstMeeting, { useAppear } from "./InvitationFirstMeeting";
import { INVITATION_BACKDROP } from "./invitationPhotos";
import { em, glass, palette, photoFill, typo } from "./invitationStyle";

/**
 * 시안(2026-12-03 아모라 구슬 시안 ①, 390×844 웹 화면이라 상태 표시줄이 없다)의 로고 위 46·오브 위 128. 앱은 로고를 11-17
 * 시작 화면 그대로 상태 표시줄 아래(위 여백 64, 표시줄 47 을 품은 값)에 두고, 오브를 시안과 같은 간격(82) 아래에 둔다.
 */
const MOCK_BRAND_TOP = 46;
const MOCK_ORB_TOP = 128;
const ORB_SIZE = 150;
const ORB_MIN_SIZE = 72;
/** 카드는 오브 아래 16 까지만 자란다(시안). 그 위로는 대화 칸만 넘긴다. */
const ORB_CARD_GAP = 16;
const CARD_BOTTOM = 12;
/** 작은 화면에서도 카드에 남길 높이(칩 두 줄과 대화 몇 줄). 이보다 좁으면 오브를 줄이고, 그래도 모자라면 오브를 뺀다. */
const CARD_MIN_HEIGHT = 300;

export type StartScreenLayout = { orbTop: number; orbSize: number; cardMaxHeight: number | undefined };

/** 화면 높이(처음 그림에서는 모른다)와 로고 위 여백으로 오브 자리·크기와 카드의 가장 큰 높이를 정한다. */
export function startScreenLayout(height: number | null, paddingTop: number): StartScreenLayout {
  const orbTop = paddingTop + (MOCK_ORB_TOP - MOCK_BRAND_TOP);
  if (height === null) return { orbTop, orbSize: ORB_SIZE, cardMaxHeight: undefined };
  const orbSize = Math.min(ORB_SIZE, height - CARD_BOTTOM - CARD_MIN_HEIGHT - ORB_CARD_GAP - orbTop);
  if (orbSize < ORB_MIN_SIZE) return { orbTop, orbSize: 0, cardMaxHeight: height - CARD_BOTTOM - orbTop };
  return { orbTop, orbSize, cardMaxHeight: height - CARD_BOTTOM - orbTop - orbSize - ORB_CARD_GAP };
}

type Props = {
  /** "이어서 시작하기"와 오른쪽 위 "로그인". 둘 다 로그인 화면을 이 화면 위에 쌓아 연다(가입은 그 화면에서). */
  onStart: () => void;
  onExample: () => void;
  /** 첫 만남에서 새로 답하기 시작했다. 이 기기에 남은 앞 답을 지운다. */
  onBeginAnswers: () => void;
  /** 첫 만남의 두 질문에 다 답했다. 이 기기에만 남긴다. */
  onAnswered: (stage: PreparationStartStage, timing: FirstMeetingTimingChoice) => void;
};

/**
 * 시작 화면. 로그인하지 않은 사람이 앱을 열면 보는 첫 화면이다(2026-11-17 파운더 디자인 아티팩트 `Main.dc`).
 *
 * 2026-12-04 파운더 "앱 시작"부터 카드 안은 아모라와의 첫 만남이다(웹 랜딩 첫 화면과 같은 구슬 시안 ①). 앱에는 랜딩이 없어 오브가
 * 먼저 말을 거는 자리를 이 화면으로 정했다: 로그인하지 않은 사람이 앱에서 가장 먼저 보는 곳이고, 가입 뒤 첫 대화(라운지의 조건
 * 묻기)가 여기서 고른 답을 이어 받는다. 바탕은 11-17 그대로다: 보케 사진을 꽉 채우고 위에 로고, 가운데 오브, 아래 반투명 카드.
 * 카드의 흐림(24px)은 새 네이티브 모듈 없이 못 그려 같은 반투명 흰색만 쓴다.
 *
 * 첫 만남 대화가 끝나야 시작 단추가 나오므로, 계정이 있는 사람이 바로 들어갈 길로 오른쪽 위에 로그인 알약을 둔다(웹 랜딩 머리줄과
 * 같은 자리·모양). 로고는 살짝 떠오르고 오브는 피어난다. 움직임 줄이기 설정이면 둘 다 바로 있다.
 */
export default function InvitationStart({ onStart, onExample, onBeginAnswers, onAnswered }: Props) {
  const insets = useSafeAreaInsets();
  const [height, setHeight] = useState<number | null>(null);
  // 아티팩트(390×844)의 위 여백 64 는 상태 표시줄 47 을 품은 값이다. 더 높은 표시줄이면 그만큼 내린다.
  const paddingTop = Math.max(64, insets.top + 17);
  const layout = startScreenLayout(height, paddingTop);
  const rise = useAppear({ durationMs: FIRST_MEETING_ENTRANCE.riseMs, ease: FIRST_MEETING_ENTRANCE.riseEase });
  const riseY = rise.interpolate({ inputRange: [0, 1], outputRange: [FIRST_MEETING_ENTRANCE.riseOffset, 0] });

  return (
    <View style={styles.root} onLayout={(event) => setHeight(event.nativeEvent.layout.height)}>
      <Image
        source={INVITATION_BACKDROP}
        resizeMode="cover"
        style={photoFill}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      />
      <Animated.View style={[styles.header, { paddingTop, opacity: rise, transform: [{ translateY: riseY }] }]}>
        <Text accessibilityRole="header" style={[typo.numeralMediumItalic, styles.wordmark]}>{START_COPY.wordmark}</Text>
        <Text style={[typo.sans, styles.tagline]}>{START_COPY.tagline}</Text>
      </Animated.View>
      <View style={[styles.account, { top: insets.top + 12 }]}>
        <InvitationButton
          label={START_COPY.logIn}
          onPress={onStart}
          variant="glass"
          height={34}
          paddingHorizontal={14}
          fontSize={13}
          weight="500"
        />
      </View>
      <InvitationFirstMeeting
        orbTop={layout.orbTop}
        orbSize={layout.orbSize}
        cardMaxHeight={layout.cardMaxHeight}
        cardPaddingBottom={Math.max(20, insets.bottom - 12)}
        onContinue={onStart}
        onExample={onExample}
        onBeginAnswers={onBeginAnswers}
        onAnswered={onAnswered}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, overflow: "hidden", backgroundColor: palette.blush },
  header: { position: "absolute", top: 0, left: 0, right: 0, alignItems: "center", gap: 4 },
  wordmark: { fontSize: 40, letterSpacing: em(40, 0.01), color: palette.white },
  tagline: { fontSize: 12, letterSpacing: em(12, 0.08), color: glass.tagline },
  // 웹 랜딩 머리줄: 오른쪽 12, 위는 안전 영역 + 12.
  account: { position: "absolute", right: 12 },
});
