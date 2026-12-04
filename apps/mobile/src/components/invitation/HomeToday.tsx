import type { ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import type {
  DecisionItem,
  DecisionOwner,
  HomeTodayModel,
  HomeTodaySection,
  InvitationRouteKey,
} from "@hanbang/shared/invitation";
import { Text } from "@/components/ui/AppText";
import HomeTodayVoice from "./HomeTodayVoice";
import { OwnerTag } from "./InvitationHome";
import { em, lineHeight, palette, shadow, typo } from "./invitationStyle";

/** 홈 구슬 크기(시안 ③ 그대로, 웹 좁은 홈과 같다). */
const ORB_SIZE = 44;

/** 맨 앞 줄(조건 묻기). 그 줄을 누르면 첫 대화를 다시 연다. */
type LeadPress = { id: string; onPress: () => void };

function decisionPress(
  decision: DecisionItem,
  onNavigate: (route: InvitationRouteKey) => void,
  lead: LeadPress | undefined,
): (() => void) | undefined {
  if (lead && decision.id === lead.id) return lead.onPress;
  const target = decision.target;
  return target ? () => onNavigate(target) : undefined;
}

/** 칸의 한 줄(시안 ③의 줄 모양: 흰 바탕, 둥근 18, 얇은 둘레). 오늘의 한 가지는 지금 단계 색으로 칠하고 둘레를 뺀다. */
function TodayRow({
  title,
  sub,
  now,
  owner,
  onPress,
}: {
  title: string;
  sub: string | null;
  now: boolean;
  owner?: DecisionOwner;
  onPress?: () => void;
}) {
  const content = (pressed: boolean) => (
    <>
      <View style={styles.rowText}>
        <Text style={[typo.sansMedium, styles.rowTitle, pressed && { color: palette.muted }]}>{title}</Text>
        {sub ? <Text style={[typo.sans, styles.rowSub]}>{sub}</Text> : null}
      </View>
      {owner ? <OwnerTag owner={owner} /> : null}
    </>
  );
  const rowStyle = [styles.row, now ? styles.rowNow : styles.rowPlain];
  if (!onPress) return <View style={rowStyle}>{content(false)}</View>;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={rowStyle}>
      {({ pressed }) => content(pressed)}
    </Pressable>
  );
}

function TodaySection({
  section,
  onNavigate,
  lead,
  decideStatus,
}: {
  section: HomeTodaySection;
  onNavigate: (route: InvitationRouteKey) => void;
  lead?: LeadPress;
  decideStatus?: ReactNode;
}) {
  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={[typo.sansMedium, styles.heading]}>
        {section.heading}
      </Text>
      {section.key === "decide" ? (
        <>
          {section.decisions.map((decision, index) => (
            <TodayRow
              key={decision.id}
              title={decision.title}
              sub={decision.sub}
              now={index === 0}
              owner={decision.owner}
              onPress={decisionPress(decision, onNavigate, lead)}
            />
          ))}
          {section.unavailable ? decideStatus : null}
        </>
      ) : section.items.length > 0 ? (
        section.items.map((item) => {
          const target = item.target;
          return (
            <TodayRow
              key={item.id}
              title={item.title}
              sub={item.sub}
              now={false}
              onPress={target ? () => onNavigate(target) : undefined}
            />
          );
        })
      ) : (
        <Text style={[typo.sans, styles.empty]}>{section.emptyLine}</Text>
      )}
    </View>
  );
}

/**
 * 청첩장 홈의 오늘(2026-12-03 구슬 시안 ③, 2026-12-04 파운더 "앱 시작"). 맨 위에서 구슬이 오늘 할 일을 말하고
 * (`HomeTodayVoice`), 그 아래를 네 칸으로 나눈다. 칸을 나누는 규칙과 문장은 웹과 같은 공유 계약(`buildLoungeHomeToday`)에
 * 있고 이 부품은 그리기만 한다. 예시 커플 화면은 11-17 시안 그대로라 쓰지 않는다.
 *
 *   - 지금 정할 일: 맨 앞 줄이 구슬이 짚는 오늘의 한 가지라 지금 단계 색으로 칠한다. 꼬리표(함께·이름)는 원래 목록과 같다.
 *     앞줄(조건 묻기)은 `lead.onPress`(첫 대화를 다시 연다)로 간다.
 *   - `decideStatus`: 정할 것을 읽지 못했을 때 그 칸에 두는 상태 줄.
 *   - `speak`: 오늘 처음 연 화면이면 구슬이 한 글자씩 말한다. 아니면 글을 한 번에 보인다.
 *   - `onSpeakStart`: 구슬이 정말 말을 시작했을 때 한 번(하루 한 번 기억을 그때 남긴다).
 */
export default function HomeToday({
  model,
  onNavigate,
  lead,
  decideStatus,
  speak,
  onSpeakStart,
}: {
  model: HomeTodayModel;
  onNavigate: (route: InvitationRouteKey) => void;
  lead?: LeadPress;
  decideStatus?: ReactNode;
  speak: boolean;
  onSpeakStart?: () => void;
}) {
  return (
    <View style={styles.root}>
      {model.lines.length > 0 ? (
        <HomeTodayVoice
          key={model.lines.join("\n")}
          lines={model.lines}
          speak={speak}
          orbSize={ORB_SIZE}
          onStart={onSpeakStart}
        />
      ) : null}
      {model.sections.length > 0 ? (
        <View style={styles.sections}>
          {model.sections.map((section) => (
            <TodaySection
              key={section.key}
              section={section}
              onNavigate={onNavigate}
              lead={lead}
              decideStatus={decideStatus}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: 24 },
  sections: { gap: 16 },
  section: { gap: 8 },
  heading: { fontSize: 12, letterSpacing: em(12, 0.08), color: palette.goldInk },
  row: { flexDirection: "row", alignItems: "center", gap: 12, borderRadius: 18, paddingHorizontal: 14, paddingVertical: 13 },
  rowPlain: { backgroundColor: palette.white, boxShadow: shadow.ring },
  rowNow: { backgroundColor: palette.stepNow },
  rowText: { flex: 1, minWidth: 0, gap: 2 },
  rowTitle: { fontSize: 14, lineHeight: lineHeight(14, 1.45) },
  rowSub: { fontSize: 12, lineHeight: lineHeight(12, 1.5), color: palette.muted },
  empty: { fontSize: 13, lineHeight: lineHeight(13, 1.6), color: palette.muted },
});
