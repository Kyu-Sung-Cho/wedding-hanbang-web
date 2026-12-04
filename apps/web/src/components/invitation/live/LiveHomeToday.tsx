"use client";

import { useEffect, useState } from "react";
import {
  buildHomeToday,
  journeyNextItem,
  journeyPreparedItem,
  type HomeTodayItem,
  type InvitationHomeResponse,
  type JourneyRow,
} from "@hanbang/shared/invitation";

import { useAuthStore } from "@/stores/authStore";

import HomeToday from "../HomeToday";
import { withLeadDecision, type InvitationLeadDecision } from "../InvitationParts";
import { hasSpokenToday, rememberSpokeToday } from "./homeVoiceMemory";
import { LiveNotice, LiveRetry } from "./LiveParts";
import { liveRoute } from "./liveRoutes";
import { DECISIONS_UNAVAILABLE } from "./liveStateCopy";
import { useLiveIdentity } from "./useLiveIdentity";

function present(item: HomeTodayItem | null): HomeTodayItem[] {
  return item ? [item] : [];
}

/** 지금 계정의 이름. 계정을 바꾸는 사이 앞 사람의 이름을 부르지 않게 같은 사람의 프로필만 읽는다. */
function useViewerName(): string | null {
  return useAuthStore((state) =>
    state.user && state.profile?.id === state.user.id ? (state.profile.name ?? null) : null,
  );
}

/**
 * 실제 커플 라운지의 홈의 오늘(2026-12-03 구슬 시안 ③, 2026-12-04 "③ 시작"). 좁은 청첩장 홈과 넓은 화면의 오늘 칸이 쓴다.
 *
 * 라운지가 이미 읽는 자료만 쓴다. AI 를 부르지 않고, 서버에 새로 남기는 것도, 새 서버 경로도 없다.
 *   - 지금 정할 일: 홈(`/api/invitation/home`)의 두 분이 정할 것에 앞줄(조건 묻기)을 더한 것.
 *   - 아모라가 준비한 것: 준비 순서(`/api/invitation/journey`, 조건을 다 알려 준 뒤에만).
 *   - 답변을 기다리는 일: 아직 비어 있다. 홈 서버가 기다리는 문의를 주지 않고, 운영에도 문의가 없다(웨딩홀 자료 0곳,
 *     보내기 스위치 꺼짐). 1단계 비서(#538)가 들어온 뒤 서버에서 채운다.
 *   - 다음 안내: 준비 순서의 지금 단계 다음 단계.
 *
 * 구슬은 하루에 한 번(사람마다, 한국 날짜로) 처음 받은 줄을 말한다(`homeVoiceMemory`). 오늘 이미 말했으면 글만 보인다.
 */
export default function LiveHomeToday({
  variant,
  home,
  journeyRows,
  leadDecision,
  onRetry,
}: {
  variant: "home" | "web";
  home: InvitationHomeResponse;
  journeyRows: readonly JourneyRow[];
  leadDecision?: InvitationLeadDecision;
  /** 정할 것을 읽지 못했을 때 그 칸의 다시 불러오기. */
  onRetry: () => void;
}) {
  const { owner } = useLiveIdentity();
  const viewerName = useViewerName();
  const unavailable = home.degraded.includes("decisions");
  const model = buildHomeToday({
    viewerName,
    decisions: withLeadDecision(home.home.decisions, leadDecision),
    decisionsUnavailable: unavailable,
    prepared: present(journeyPreparedItem(journeyRows)),
    waiting: [],
    next: present(journeyNextItem(journeyRows)),
  });
  const linesKey = model.lines.join("\n");
  // 오늘 처음 연 화면이면 처음 받은 줄을 한 번 말한다. 여기서는 읽기만 하고, 말했다고 적는 것은 아래 효과가 한다.
  const [speakKey] = useState(() =>
    owner !== null && model.lines.length > 0 && !hasSpokenToday(owner) ? linesKey : null,
  );
  useEffect(() => {
    if (owner !== null && speakKey !== null) rememberSpokeToday(owner);
  }, [owner, speakKey]);

  return (
    <HomeToday
      model={model}
      variant={variant}
      resolveRoute={liveRoute}
      lead={leadDecision}
      speak={speakKey === linesKey}
      decideStatus={
        unavailable ? (
          <div className="flex flex-col gap-2">
            <LiveNotice tone="error">{DECISIONS_UNAVAILABLE}</LiveNotice>
            <LiveRetry onRetry={onRetry} />
          </div>
        ) : null
      }
    />
  );
}
