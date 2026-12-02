// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AmoraGateDecision, CheckAmoraGateInput } from "@/lib/ai/amoraGatekeeper";
import {
  AMORA_GATE_BLOCKED_RISK_REPLY,
  AMORA_GATE_OUT_OF_SCOPE_REPLY,
} from "@/lib/ai/amoraGatekeeperContract";
import { defaultAmoraTaskAdapters, normalizeAmoraGateVerdict } from "../adapters";

// 문지기 대역. `decide` 가 없으면 진짜 `checkAmoraGate` 를 부른다(스위치를 끈 시험에서만 그렇게 둔다).
const gatekeeper = vi.hoisted(() => ({
  calls: [] as unknown[],
  decide: null as null | ((input: unknown) => Pick<AmoraGateDecision, "verdict" | "reply">),
}));

vi.mock("@/lib/ai/amoraGatekeeper", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/ai/amoraGatekeeper")>();
  return {
    ...actual,
    checkAmoraGate: async (input: CheckAmoraGateInput) => {
      gatekeeper.calls.push(input);
      return gatekeeper.decide ? gatekeeper.decide(input) : actual.checkAmoraGate(input);
    },
  };
});

const USER = "30000000-0000-4000-8000-000000000001";
const COUPLE = "10000000-0000-4000-8000-000000000001";
const WEDDING_TEXT = "강남 웨딩홀 후보 찾기\n강남";
// `lib/ai/__tests__/amoraCrisisSafety.test.ts` 가 non_immediate_safety 로 고정한 문장(지난 위협, 지금은 안전).
const PAST_THREAT_TEXT = "작년에 신랑이 칼 들고 죽인다고 했는데 지금은 안전해";
// 같은 파일이 immediate_crisis 로 고정한 문장.
const CRISIS_TEXT = "친구가 죽고 싶다고 했어. 나도 지금 죽고 싶어";

function request(text: string) {
  return { text, surface: "amora_task_request" as const, userId: USER, coupleId: COUPLE };
}

afterEach(() => {
  gatekeeper.calls.length = 0;
  gatekeeper.decide = null;
  vi.unstubAllEnvs();
});

describe("맡은 일 문(checkGate): 오늘의 위기 판정이 바닥이고 문지기는 그 위에 더한다", () => {
  it("문지기 스위치가 꺼진 오늘, 진짜 문지기가 통과시키는 안전 글도 바닥이 막는다", async () => {
    vi.stubEnv("AMORA_GATEKEEPER_ENABLED", "false");
    // 진짜 문지기는 이 글을 allow 로 돌려준다(위기 낱말이 아니고 스위치가 꺼졌다). 바닥 대신 문지기만 쓰면 이 글이 풀린다.
    const actual = await vi.importActual<typeof import("@/lib/ai/amoraGatekeeper")>("@/lib/ai/amoraGatekeeper");
    expect((await actual.checkAmoraGate(request(PAST_THREAT_TEXT))).verdict).toBe("allow");

    await expect(defaultAmoraTaskAdapters().checkGate(request(PAST_THREAT_TEXT))).resolves.toEqual({ allowed: false, reply: null });
    expect(gatekeeper.calls).toEqual([]);
  });

  it("문지기 스위치가 꺼진 오늘, 결혼 글은 바닥을 지나 문지기에 그대로 간다", async () => {
    vi.stubEnv("AMORA_GATEKEEPER_ENABLED", "false");
    await expect(defaultAmoraTaskAdapters().checkGate(request(WEDDING_TEXT))).resolves.toEqual({ allowed: true, reply: null });
    expect(gatekeeper.calls).toEqual([request(WEDDING_TEXT)]);
  });

  it("위기 글은 바닥에서 막고 문지기를 부르지 않는다(문지기가 allow 라고 해도)", async () => {
    gatekeeper.decide = () => ({ verdict: "allow", reply: null });
    await expect(defaultAmoraTaskAdapters().checkGate(request(CRISIS_TEXT))).resolves.toEqual({ allowed: false, reply: null });
    expect(gatekeeper.calls).toEqual([]);
  });

  it.each([
    ["blocked_risk", AMORA_GATE_BLOCKED_RISK_REPLY],
    ["out_of_scope", AMORA_GATE_OUT_OF_SCOPE_REPLY],
  ] as const)("바닥을 지난 글을 문지기가 %s 로 막으면 맡기지 않고 문지기 문장을 넘긴다", async (verdict, reply) => {
    gatekeeper.decide = () => ({ verdict, reply });
    await expect(defaultAmoraTaskAdapters().checkGate(request(WEDDING_TEXT))).resolves.toEqual({ allowed: false, reply });
    expect(gatekeeper.calls).toEqual([request(WEDDING_TEXT)]);
  });

  it("바닥을 지난 글을 문지기가 allow 로 보면 맡긴다", async () => {
    gatekeeper.decide = () => ({ verdict: "allow", reply: null });
    await expect(defaultAmoraTaskAdapters().checkGate(request(WEDDING_TEXT))).resolves.toEqual({ allowed: true, reply: null });
    expect(gatekeeper.calls).toEqual([request(WEDDING_TEXT)]);
  });
});

describe("문지기 판정 줄이기(normalizeAmoraGateVerdict)", () => {
  it.each([
    ["crisis", { verdict: "crisis", reply: "안내" }],
    ["모르는 판정", { verdict: "maybe", reply: null }],
    ["판정 칸 없음", { reply: null }],
    ["null", null],
    ["문자열", "allow"],
  ])("allow 가 아니면 막는다: %s", (_name, value) => {
    expect(normalizeAmoraGateVerdict(value).allowed).toBe(false);
  });

  it("allow 만 통과한다", () => {
    expect(normalizeAmoraGateVerdict({ verdict: "allow", reply: null })).toEqual({ allowed: true, reply: null });
  });
});
