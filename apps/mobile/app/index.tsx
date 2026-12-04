import { readMobileSignupConsentAccess } from "@/lib/signupConsentAccess";
// 루트: 세션 → 온보딩 여부 → 웨딩 라운지 or 시작 화면(로그아웃)
import { useCallback, useEffect, useRef, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { Session } from "@supabase/supabase-js";
import { Redirect, router } from "expo-router";
import { View, ActivityIndicator, StyleSheet } from "react-native";
import { Text } from "@/components/ui/AppText";
import { colors } from "@hanbang/design-tokens";
import { supabase } from "@/lib/supabase";
import {
  resolveRootDestination,
  rootGateNeedsProfile,
  type RootDestination,
} from "@/lib/rootDestination";
import { PrimaryButton } from "@/components/ui/AppUI";
import { resolveMobileSiteOrigin } from "@/lib/siteUrl.mjs";
import { verifyMobileWebRuntime } from "@/lib/mobileWebRuntime";
import InvitationStart from "@/components/invitation/InvitationStart";
import { clearFirstMeetingAnswers, rememberFirstMeetingAnswers } from "@/lib/firstMeetingAnswers";

type GateStatus = "loading" | "ready" | "error" | "mismatch";

export default function Index() {
  const [status, setStatus] = useState<GateStatus>("loading");
  const [dest, setDest] = useState<RootDestination>("login");
  const [loadAttempt, setLoadAttempt] = useState(0);
  // 시작 화면 첫 만남의 답은 이 기기에만 둔다(2026-12-04, `firstMeetingAnswers`). 앞 답 지우기와 두 답 남기기가 누른 순서대로
  // 일어나게 한 줄로 잇는다. 저장소 함수는 실패해도 던지지 않는다(못 남기면 가입 뒤 첫 대화가 처음부터 묻는다).
  const firstMeetingWrites = useRef<Promise<unknown>>(Promise.resolve());
  const queueFirstMeetingWrite = useCallback((write: () => Promise<unknown>) => {
    firstMeetingWrites.current = firstMeetingWrites.current.then(write);
  }, []);

  useEffect(() => {
    let active = true;
    let epoch = 0;
    let controller: AbortController | null = null;
    let sawAuthEvent = false;

    async function load(eventSession?: Session | null) {
      const requestEpoch = ++epoch;
      controller?.abort();
      const requestController = new AbortController();
      controller = requestController;
      const current = () => active && requestEpoch === epoch && !requestController.signal.aborted;
      setStatus("loading");
      try {
        const siteOrigin = resolveMobileSiteOrigin(
          process.env.EXPO_PUBLIC_SITE_URL,
          { isDevelopment: __DEV__ },
        );
        // 목적지 설정 불일치와 일시적인 연결 실패는 기존처럼 구분한다.
        const runtime = await verifyMobileWebRuntime({
          siteOrigin,
          supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL,
        });
        if (!current()) return;
        if (!runtime.ok && runtime.reason === "mismatch") {
          setStatus("mismatch");
          return;
        }

        const {
          data: { session },
          error: sessionError,
        } = eventSession === undefined
          ? await supabase.auth.getSession()
          : { data: { session: eventSession }, error: null };
        if (!current()) return;
        if (sessionError) throw sessionError;

        // 동의가 확인된 현재 주체만 프로필을 읽고 목적지를 확정한다.
        const consentAccess = session
          ? await readMobileSignupConsentAccess(session.user.id, requestController.signal)
          : undefined;
        if (!current()) return;
        if (!rootGateNeedsProfile(session, consentAccess)) {
          setDest(resolveRootDestination({ session, consentAccess, profile: null }));
          setStatus("ready");
          return;
        }

        const { data: profile, error: profileError } = await supabase
          .from("profiles")
          .select("name, couple_id, onboarding_completed")
          .eq("id", session.user.id)
          .maybeSingle();
        if (!current()) return;
        if (profileError) throw profileError;
        setDest(resolveRootDestination({ session, consentAccess, profile }));
        setStatus("ready");
      } catch {
        if (current()) setStatus("error");
      }
    }

    // 계정 교체·로그아웃은 이전 조회를 즉시 무효화한다. 늦은 초기 getSession도 덮지 못한다.
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      sawAuthEvent = true;
      void load(session);
    });
    if (!sawAuthEvent) void load();
    return () => {
      active = false;
      epoch += 1;
      controller?.abort();
      subscription.unsubscribe();
    };
  }, [loadAttempt]);

  if (status === "loading") {
    return (
      <View style={styles.loading}>
        <ActivityIndicator color={colors.rose[500]} size="large" />
        <Text style={styles.loadingText}>오늘의 웨딩 플랜을 준비하고 있어요</Text>
      </View>
    );
  }

  // 목적지가 어긋난 것은 재시도로 풀리지 않는다. 앱을 업데이트해야 한다.
  if (status === "mismatch") {
    return (
      <View style={styles.loading}>
        <Text style={styles.errorTitle}>안전하게 연결할 수 없어요</Text>
        <Text style={styles.loadingText}>
          앱과 서버의 설정이 서로 달라요. 계정을 잘못 건드리지 않도록 여기서 멈췄어요.
          앱을 최신 버전으로 업데이트한 뒤 다시 열어주세요.
        </Text>
      </View>
    );
  }

  if (status === "error") {
    return (
      <View style={styles.loading}>
        <Text style={styles.errorTitle}>로그인 상태를 확인하지 못했어요</Text>
        <Text style={styles.loadingText}>
          연결을 확인한 뒤 다시 시도해주세요. 로그인 정보는 그대로 안전하게 유지돼요.
        </Text>
        <PrimaryButton
          tone="rose"
          style={styles.retryButton}
          onPress={() => setLoadAttempt((attempt) => attempt + 1)}
        >
          다시 시도
        </PrimaryButton>
      </View>
    );
  }

  switch (dest) {
    case "login":
      // 2026-11-17 파운더 디자인 아티팩트(원문: 이 디자인 완전 같아야해): 로그아웃 상태의 첫 화면은
      // 로그인 화면이 아니라 '시작' 화면이다. 예시 커플은 로그인 없이 예시 스택을 연다.
      // 2026-11-20 파운더 결정 7("권하는 대로"): 시작하기는 로그인 화면을 이 화면 위에 쌓아 연다. 안드로이드
      // 뒤로 가기(iOS 는 왼쪽 가장자리 밀기)로 이 시작 화면에 돌아온다. 로그인을 마치면 로그인 화면이
      // dismissTo("/") 로 이 자리까지 내려오고, 위의 판정이 홈으로 갈아 끼운다(startLoginBackNavigation.test.mjs).
      return (
        <InvitationStart
          onStart={() => router.push("/(auth)/login")}
          onExample={() => router.push("/example")}
          onBeginAnswers={() => queueFirstMeetingWrite(() => clearFirstMeetingAnswers(AsyncStorage))}
          onAnswered={(stage, timing) => queueFirstMeetingWrite(() => rememberFirstMeetingAnswers(AsyncStorage, stage, timing))}
        />
      );
    case "consent":
      return <Redirect href="/(auth)/consent" />;
    case "onboarding":
      return <Redirect href="/onboarding" />;
    case "dashboard":
      return <Redirect href="/(tabs)/lounge" />;
  }
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.bg,
    gap: 14,
    paddingHorizontal: 32,
  },
  loadingText: {
    fontSize: 14,
    lineHeight: 22,
    fontFamily: "NotoSansKR_400Regular",
    color: colors.textSecondary,
    textAlign: "center",
  },
  errorTitle: {
    fontSize: 20,
    fontFamily: "NotoSerifKR_500Medium",
    color: colors.noir[800],
    textAlign: "center",
  },
  retryButton: {
    width: "100%",
    maxWidth: 320,
    marginTop: 8,
  },
});
