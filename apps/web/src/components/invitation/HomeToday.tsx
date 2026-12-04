"use client";

import Link from "next/link";
import { useId, type ReactNode } from "react";
import type { DecisionItem, HomeTodayItem, HomeTodayModel, HomeTodaySection } from "@hanbang/shared/invitation";

import HomeTodayVoice from "./HomeTodayVoice";
import { OwnerTag, type InvitationLeadDecision } from "./InvitationParts";
import { INVITATION_FOCUS_RING, cx, type InvitationRouteResolver } from "./invitationScreen";

/** 칸의 한 줄(시안 ③의 줄 모양: 흰 바탕, 둥근 18, 얇은 둘레). 오늘의 한 가지는 지금 단계 색으로 칠하고 둘레를 뺀다. */
const ROW = "flex items-center gap-3 rounded-[18px] px-3.5 py-[13px]";
const ROW_PLAIN = "bg-inv-white shadow-[0_0_0_1px_var(--inv-ring)]";
const ROW_NOW = "bg-inv-step-now";

/** 오브 크기. 좁은 홈은 시안 그대로 44, 넓은 화면의 오늘 칸은 소식 오브와 같은 36(왼쪽 대화 칸에 큰 오브가 따로 있다). */
const ORB_SIZE = { home: 44, web: 36 } as const;

function RowText({ title, sub }: { title: string; sub: string | null }) {
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
      <span className="text-[14px] font-medium leading-[1.45]">{title}</span>
      {sub ? <span className="text-[12px] leading-[1.5] text-inv-muted">{sub}</span> : null}
    </div>
  );
}

/** 주소가 있으면 줄 전체가 링크, 없으면 누를 수 없는 줄. */
function Row({
  href,
  className,
  data,
  children,
}: {
  href: string | null;
  className: string;
  data: Record<string, string>;
  children: ReactNode;
}) {
  if (href === null) {
    return (
      <div className={className} {...data}>
        {children}
      </div>
    );
  }
  return (
    <Link href={href} className={cx(className, INVITATION_FOCUS_RING)} {...data}>
      {children}
    </Link>
  );
}

function decisionHref(
  decision: DecisionItem,
  resolveRoute: InvitationRouteResolver,
  lead: InvitationLeadDecision | undefined,
): string | null {
  if (decision.target === null) return null;
  return lead && decision.id === lead.decision.id ? lead.href : resolveRoute(decision.target);
}

function TodaySection({
  section,
  resolveRoute,
  lead,
  decideStatus,
}: {
  section: HomeTodaySection;
  resolveRoute: InvitationRouteResolver;
  lead?: InvitationLeadDecision;
  decideStatus?: ReactNode;
}) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2" data-home-today-section={section.key}>
      <h2 id={headingId} className="text-[12px] font-medium tracking-[0.08em] text-inv-gold-ink">
        {section.heading}
      </h2>
      {section.key === "decide" ? (
        <>
          {section.decisions.map((decision, index) => (
            <Row
              key={decision.id}
              href={decisionHref(decision, resolveRoute, lead)}
              className={cx(ROW, index === 0 ? ROW_NOW : ROW_PLAIN)}
              data={{ "data-decision": decision.id, ...(index === 0 ? { "data-today-one": "true" } : {}) }}
            >
              <RowText title={decision.title} sub={decision.sub} />
              <OwnerTag owner={decision.owner} />
            </Row>
          ))}
          {section.unavailable ? decideStatus : null}
        </>
      ) : section.items.length > 0 ? (
        section.items.map((item: HomeTodayItem) => (
          <Row
            key={item.id}
            href={item.target === null ? null : resolveRoute(item.target)}
            className={cx(ROW, ROW_PLAIN)}
            data={{ "data-home-today-item": item.id }}
          >
            <RowText title={item.title} sub={item.sub} />
          </Row>
        ))
      ) : (
        <p className="text-[13px] leading-[1.6] text-inv-muted">{section.emptyLine}</p>
      )}
    </section>
  );
}

/**
 * 청첩장 홈의 오늘(2026-12-03 구슬 시안 ③, 파운더 "시안대로 시작", 2026-12-04 "③ 시작"). 맨 위에서 구슬이 오늘 할 일을
 * 말하고(`HomeTodayVoice`), 그 아래를 네 칸으로 나눈다. 칸을 나누는 규칙과 문장은 공유 계약(`buildHomeToday`)에 있고 이
 * 부품은 그리기만 한다. 좁은 청첩장 홈과 넓은 화면의 오늘 칸이 같이 쓴다. 예시 커플 화면은 11-17 시안 그대로라 쓰지 않는다.
 *
 *   - 지금 정할 일: 맨 앞 줄이 구슬이 짚는 오늘의 한 가지라 지금 단계 색으로 칠한다. 꼬리표(함께·이름)는 원래 목록과 같다.
 *     앞줄(조건 묻기)은 정해진 주소(첫 대화를 다시 여는 주소)로 간다.
 *   - `decideStatus`: 정할 것을 읽지 못했을 때 그 칸에 두는 상태 줄(다시 불러오기).
 *   - `speak`: 오늘 처음 연 화면이면 구슬이 한 글자씩 말한다. 아니면 글을 한 번에 보인다.
 *   - `onSpeakStart`: 구슬이 정말 말을 시작했을 때 한 번(하루 한 번 기억을 그때 남긴다).
 */
export default function HomeToday({
  model,
  variant,
  resolveRoute,
  lead,
  decideStatus,
  speak,
  onSpeakStart,
}: {
  model: HomeTodayModel;
  variant: keyof typeof ORB_SIZE;
  resolveRoute: InvitationRouteResolver;
  lead?: InvitationLeadDecision;
  decideStatus?: ReactNode;
  speak: boolean;
  onSpeakStart?: () => void;
}) {
  return (
    <div className="flex flex-col gap-6" data-home-today={variant}>
      {model.lines.length > 0 ? (
        <HomeTodayVoice
          key={model.lines.join("\n")}
          lines={model.lines}
          speak={speak}
          orbSize={ORB_SIZE[variant]}
          onStart={onSpeakStart}
        />
      ) : null}
      {model.sections.length > 0 ? (
        <div className="flex flex-col gap-4">
          {model.sections.map((section) => (
            <TodaySection
              key={section.key}
              section={section}
              resolveRoute={resolveRoute}
              lead={lead}
              decideStatus={decideStatus}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}
