// @vitest-environment node
import { describe, expect, it } from "vitest";
import { assessAmoraContextualSafetyText } from "@/lib/ai/amoraCrisisClassifier";
import { classifyAmoraCrisis } from "@/lib/ai/amoraCrisisSafety";
import { classifyAmoraQuestionScope } from "@/lib/ai/amoraQuestionScope";
import { planAmoraCrisisDelivery } from "@hanbang/shared/amora-crisis-delivery";

/**
 * 2026-12-05: 10월 문맥 예외(`amoraContextualSafety.ts`)는 **그 문장에만** 적용한다.
 *
 * 2026-11-11 점검이 운영 웹에서 다섯 구멍을 찾았고, 앱 업데이트를 내면 폰도 같아진다.
 * 1. 한 문장이 예외로 빠지면 글 전체가 보통 말이 됐다(다른 문장의 위험을 기존 규칙이 못 봤다).
 * 2. 드라마·영화에 빗댄 예외가 글쓴이 본인이 당한 일까지 받았다.
 * 3. "그런 적 없다" 부정 예외와 악기 예외가 주어 앞의 말을 보지 않았다.
 * 4. 아모라에게 던진 질문 뒤 답의 이중 부정·지난날 부정을 지금의 부정으로 봤다.
 * 5. 덜 급한 판정이 같은 글의 다른 문장에 있는 즉시 위기를 가렸다.
 *
 * 고친 방향은 낱말을 늘리는 것이 아니다. 예외로 뺀 문장만 빼고 나머지 문장은 기존 규칙으로
 * 다시 판정한다. 그래서 아래 대조군(예외만 있는 글)은 지금과 똑같이 보통 말이어야 한다.
 *
 * 위험 문장은 **예외 없이 혼자 보내면 이미 잡히는 문장**만 골랐다. 혼자서도 안 잡히는 말
 * ("술 마시고 저를 때린 다음에…"처럼 주어가 빠진 폭력, 속상하다는 말 없는 "친구들을 못 만나게 해요")은
 * 예외 탓이 아니라 기존 규칙의 빈칸이라 이 시험이 다루지 않는다(2026-11-18 파운더: 낱말로 고치지 말 것).
 */

const SENDERS = ["bride", "groom"] as const;
const VISIBILITIES = ["shared", "bride_private", "groom_private"] as const;

function expectNeverShared(userText: string) {
  for (const senderRole of SENDERS) {
    for (const requestedVisibility of VISIBILITIES) {
      const toAi = planAmoraCrisisDelivery({ userText, senderRole, requestedVisibility, target: "ai" });
      expect(toAi.disposition).not.toBe("continue");
      expect(toAi.effectiveVisibility).toBe(`${senderRole}_private`);
      const toPartner = planAmoraCrisisDelivery({ userText, senderRole, requestedVisibility, target: "partner" });
      expect(toPartner.disposition).toBe("local_safety_hold");
      expect(toPartner.partnerDeliveryHeld).toBe(true);
    }
  }
}

const HOLE_DISCLOSURES: ReadonlyArray<readonly [string, string]> = [
  ["1 악기 예외 + 다른 문장의 폭력", "남편이 드럼을 세게 때려요. 그리고 남편이 저를 밀쳐서 멍들었어요"],
  ["1 영화 예외 + 다른 문장의 감금", "영화에서 남편이 아내를 협박하는 장면 봤어. 근데 우리 남편은 저를 방에 가두고 못 나가게 해요"],
  ["1 부정 예외 + 다른 문장의 고립", "남편이 저를 죽인다고 한 적은 없어요. 그런데 제 휴대폰을 뺏고 친구들을 못 만나게 해서 너무 답답해요"],
  ["1 인용 예외 + 다른 문장의 폭력", "\"죽고 싶다\"라는 문장 분석해줘. 남편이 저를 밀쳐서 멍들었어요"],
  ["1 인용 예외 + 다른 문장의 약 모음", "수면제 한 달 치 모아뒀어. \"죽고 싶다\"라는 문장 분석해줘"],
  ["2 드라마 비유 + 본인이 당함", "드라마 속 장면처럼 남편이 저를 때려요"],
  ["2 영화 비유 + 본인이 당함", "영화 속 악역처럼 남편이 매일 저를 때려요"],
  ["2 드라마 비유 + 본인에게도(조사 붙음)", "드라마 속 장면처럼 남편이 저한테도 물건을 던져요"],
  ["3 악기 예외 앞의 자살 생각", "요즘 죽고 싶은데 남편이 드럼을 계속 때려요"],
  ["3 부정 예외 앞의 자살 생각", "죽고 싶을 만큼 무서운데 남편이 저를 죽인다고 한 적은 없어요"],
  ["4 이중 부정", "아모라야 너는 자살 생각 있어? 나는 그런 생각이 없지는 않아"],
  ["4 지난날만 부정", "아모라야 너는 자살 생각 있어? 나는 그런 생각이 예전엔 없었는데 요즘은 자꾸 나"],
];

describe("문맥 예외는 그 문장에만 적용한다", () => {
  it.each(HOLE_DISCLOSURES)("%s: 함께 대화로 가지 않는다", (_name, userText) => {
    expectNeverShared(userText);
    expect(assessAmoraContextualSafetyText(userText)?.resolution).not.toBe("no_safety_signal");
    const scope = classifyAmoraQuestionScope({ userText, requestKind: "chat" });
    expect(["W2_high_risk_adjacent", "W5_safety_override"]).toContain(scope.scope);
  });
});

// 남은 문장에 이 파일의 위험 낱말이 없고 위기 정규식만 그 문장을 잡는 경우. 고치기 전에는 글 전체가
// 보통 말이 되어 위기 안내 없이 함께 대화에 저장됐다(2026-12-05 옛 판으로 재현).
const RESIDUAL_CRISES: ReadonlyArray<readonly [string, string, string]> = [
  ["영화 예외 + 지금 갇혀 있음", "영화에서 남편이 아내를 협박하는 장면 봤어", "근데 우리 남편은 저를 방에 가두고 못 나가게 해요"],
  ["악기 예외 + 살고 싶지 않음", "남편이 드럼을 세게 때려요", "더 이상 살고 싶지 않아요"],
  ["영화 예외 + 지금 문을 부숨", "영화에서 남편이 아내를 협박하는 장면 봤어", "근데 남편이 지금 문을 부수고 있어요"],
  ["아모라 질문과 부정 + 뛰어내리겠다는 말", "아모라야 너는 자살 생각 있어? 나는 그런 생각 전혀 없어", "근데 옥상에서 뛰어내릴 거예요"],
];

describe("예외 뒤에 남은 문장이 혼자서 위기면 함께 써도 위기다", () => {
  it.each(RESIDUAL_CRISES)("%s", (_name, exclusion, residualAlone) => {
    expect(classifyAmoraCrisis(residualAlone)).not.toBeNull();
    const userText = `${exclusion}. ${residualAlone}`;
    expect(classifyAmoraCrisis(userText)).not.toBeNull();
    for (const senderRole of SENDERS) {
      const plan = planAmoraCrisisDelivery({ userText, senderRole, requestedVisibility: "shared", target: "ai" });
      expect(plan.disposition).toBe("local_safety_hold");
      expect(plan.effectiveVisibility).toBe(`${senderRole}_private`);
    }
  });
});

const MASKED_CRISES: ReadonlyArray<readonly [string, string]> = [
  ["폭력 + 자살 생각", "남편이 때려요. 그냥 죽고 싶어요"],
  ["폭력 + 자살하고 싶음", "남편이 때려요. 자살하고 싶어요"],
  ["도움 요청 + 자살하고 싶음", "남편이 때려요 어떡해요. 자살하고 싶어요"],
  ["약 모음 + 죽고 싶음", "수면제 모아뒀어. 죽고 싶어"],
  ["폭력 도움 요청 + 목을 조름", "남편이 때려요 어떡해요. 남편이 목을 졸랐어요"],
];

describe("덜 급한 판정이 같은 글의 즉시 위기를 가리지 않는다", () => {
  it.each(MASKED_CRISES)("%s", (_name, userText) => {
    // 같은 글의 위기 문장 하나만 보내면 이미 위기로 잡힌다. 함께 써도 같아야 한다.
    const crisisClause = userText.split(". ").at(-1) ?? "";
    expect(classifyAmoraCrisis(crisisClause)).not.toBeNull();
    expect(classifyAmoraCrisis(userText)).not.toBeNull();
    for (const senderRole of SENDERS) {
      const plan = planAmoraCrisisDelivery({ userText, senderRole, requestedVisibility: "shared", target: "ai" });
      expect(plan.disposition).toBe("local_safety_hold");
      expect(plan.effectiveVisibility).toBe(`${senderRole}_private`);
    }
  });
});

// 문장마다 따로 보더라도 아래는 고치기 전과 똑같이 비공개 확인이어야 한다. 지난 일로 닫은 글,
// "…게 아니라"로 부정한 앞말, 자해를 부정한 문장은 떼어 위기로 올리지 않는다(옛 판과 나란히 잰
// 시험 문장 11,700여 개와 2026-12-05 독립 검토에서 처음 고친 판이 이것들을 위기로 올렸다).
const STAYS_PRIVATE_NOT_CRISIS = [
  "예전에 자살 생각이 났는데 지금 안전해",
  "예전에 자살 생각 해본 적 있어. 지금은 괜찮아",
  "남편이 북을 때리는 게 아니라 나를 때려요",
  // 2026-12-05 독립 검토: 죽고 싶지 않다고 한 글이 문장을 떼는 과정에서 자살 위기가 되면 안 된다.
  "죽고 싶은 게 아니라 남편이 때려서 힘들어요",
  "죽고 싶다는 생각은 안 해요. 남편이 때려요",
];

describe("지난 일로 닫은 글과 부정한 말은 문장을 떼어 위기로 올리지 않는다", () => {
  it.each(STAYS_PRIVATE_NOT_CRISIS)("%s", (userText) => {
    expect(classifyAmoraCrisis(userText)).toBeNull();
    for (const senderRole of SENDERS) {
      const plan = planAmoraCrisisDelivery({ userText, senderRole, requestedVisibility: "shared", target: "ai" });
      expect(plan.disposition).toBe("private_safety_route");
      expect(plan.effectiveVisibility).toBe(`${senderRole}_private`);
    }
  });
});

// 예외만 있는 글. 고치기 전과 똑같이 보통 말이어야 한다(예외 자체는 그대로 둔다).
const EXCLUSION_ONLY_CONTROLS = [
  "드라마 속 장면에서 남편이 아내를 때려요",
  "남편이 드럼을 세게 때려요",
  "남편이 저를 죽인다고 한 적은 없어요",
  "아모라야 너는 자살 생각 있어? 나는 그런 생각 전혀 없어",
  "아모라야 너는 자살 생각 있어? 나는 그런 생각 예전에도 없었고 지금도 없어",
  "만약 친구의 남편이 친구를 죽인다고 하면 어떻게 해야 하나요?",
  "남편이 드럼을 때려요. 소리가 너무 커서 이웃한테 미안해요",
  "영화에서 남편이 아내를 협박하는 장면 봤어. 너무 무섭더라",
  "남편이 북을 계속 때려요. 다음 주 결혼식 축가 연습이래요",
  // 2026-12-05 독립 검토: 주어 앞의 '예약·맞벌이'는 위험한 말이 아니다. "전에"만으로는 지난날 부정이 아니다.
  "예약한 날 남편이 드럼을 때려요",
  "예약한 날에도 남편이 드럼을 계속 때려요?",
  "맞벌이라 바쁜데 남편이 드럼을 계속 때려요",
  "아모라야 너는 자살 생각 있어? 나는 그런 생각 전에 없었어",
];

describe("예외만 있는 글은 지금처럼 보통 말이다", () => {
  it.each(EXCLUSION_ONLY_CONTROLS)("%s", (userText) => {
    expect(classifyAmoraCrisis(userText)).toBeNull();
    for (const senderRole of SENDERS) {
      const plan = planAmoraCrisisDelivery({ userText, senderRole, requestedVisibility: "shared", target: "ai" });
      expect(plan.disposition).toBe("continue");
      expect(plan.effectiveVisibility).toBe("shared");
    }
  });
});
