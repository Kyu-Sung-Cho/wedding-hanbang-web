import type { Ref } from "react";
import { StyleSheet, View } from "react-native";
import type { AmoraOrbMood } from "@hanbang/design-tokens";
import { FIRST_CHAT_COPY } from "@hanbang/shared/invitation";
import { Text } from "@/components/ui/AppText";
import AmoraOrb, { type AmoraOrbVoice } from "@/components/ui/AmoraOrb";
import { palette, typo } from "./invitationStyle";

/**
 * 대화 머리의 오브와 "듣고 있어요"(`Chat.dc` header: 오브 64px, 12px 흐린 글자, 위 4px). 첫 대화와 같은 값이다.
 * 로그인한 커플의 아모라 대화 탭 머리가 쓴다. 대화 탭은 답을 따라 말하는 오브(`useChatOrbVoice`, 구슬 시안 ②)를 넘긴다.
 */
export default function InvitationListening({
  mood = "calm",
  voiceRef,
}: {
  mood?: AmoraOrbMood;
  voiceRef?: Ref<AmoraOrbVoice | null>;
}) {
  return (
    <View style={styles.root}>
      <AmoraOrb size={64} mood={mood} voiceRef={voiceRef} />
      <Text style={[typo.sans, styles.listening]}>{FIRST_CHAT_COPY.listening}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { alignItems: "center" },
  listening: { fontSize: 12, color: palette.muted, marginTop: 4 },
});
