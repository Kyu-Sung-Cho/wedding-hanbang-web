import { describe, expect, it } from "vitest";
import { ASK_CONDITIONS_COPY, CONSULTATION_STATE_COPY, FIRST_CHAT_COPY, JOURNEY_STAGES } from "@hanbang/shared/invitation";

/**
 * 로그인한 커플의 청첩장 화면이 아직 열지 않은 웨딩홀 일을 약속하지 않는다. 앱 업데이트 전 점검(2026-12-04~05)이 찾은
 * 네 문장을 파운더가 고쳤다(2026-12-05, D-12, 원문 "시안대로"). 운영 웨딩홀 자료가 0곳이고 업체 문의 보내기와 답장은
 * 아직 열지 않았다(CLAUDE.md "정했지만 아직 열지 않은 것"). 웹과 앱이 같은 공유 문구를 읽어서 이 시험 하나가 둘을 잰다.
 */
describe("청첩장 화면은 오늘 되는 일만 약속한다(D-12, 2026-12-05 「시안대로」)", () => {
  it("파운더가 승인한 문장 그대로다", () => {
    expect(FIRST_CHAT_COPY.confirm).toBe("좋아요, 이대로 적어 주세요");
    expect(ASK_CONDITIONS_COPY.sub).toBe("알려 주시면 두 분에게 맞는 준비 순서를 세워 드릴게요.");
    expect(JOURNEY_STAGES.find((stage) => stage.key === "venue")?.hint).toBe("홀을 둘러보고 상담을 잡아요");
    expect(CONSULTATION_STATE_COPY.noneSub).toBe("두 분이 넣은 일정은 '전체 일정 보기'에서 볼 수 있어요.");
  });

  it("일정 탭 빈 화면 문장은 바로 아래 단추의 이름을 그대로 부른다", () => {
    expect(CONSULTATION_STATE_COPY.noneSub).toContain(`'${CONSULTATION_STATE_COPY.fullSchedule}'`);
  });
});
