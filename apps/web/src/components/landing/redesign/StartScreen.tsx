import Image from "next/image";
import { START_COPY } from "@hanbang/shared/invitation";

import FirstMeeting from "./FirstMeeting";

/** 시작 화면 바탕 사진. 아티팩트의 보케 사진이다(직접 렌더링한 예시 이미지, 사람·장소 없음). */
export const START_PHOTO = "/images/amora/bokeh-blush.webp";

/**
 * 시작 화면 — 2026-12-03 아모라 구슬 시안의 ① 랜딩 첫 만남(파운더 원문 "시안대로 시작").
 *
 * 바탕과 글꼴·색은 2026-11-17 청첩장 디자인 그대로다(파운더 원문 "디자인은 지금이 좋지만"): 보케 사진을 꽉 채우고
 * (#F3E4E1 위 cover), 위에 amora(Cormorant 이탤릭 500, 40px, 흰색) 와 한 줄(12px, 자간 0.08em, 흰색 90%), 가운데
 * 오브 150px, 아래에 흰색 86% 와 24px 흐림의 반경 36px 카드.
 *
 * 달라진 것은 카드 안이다. 제목과 본문 대신 아모라가 먼저 말을 건다(`FirstMeeting`). 시안 값:
 *   - 로고 위 46px, 오브 위 128px. 대화가 길어지며 카드가 위로 자라므로 오브를 11-17 자리(210px)보다 올렸다.
 *   - 카드 안쪽 위 26·옆 22·아래 20px, 사이 14px. 카드는 오브 아래 16px 까지만 자라고(그 위로는 대화 칸만 넘긴다)
 *     넓은 화면(768px 이상)에서는 아래 40px 에 붙는다. 너비는 440px 로 막아 가운데 둔다.
 *   - 로고는 살짝 떠오르고(450ms) 오브는 피어난다(120ms 뒤 450ms). 움직임 줄이기 설정이면 둘 다 바로 있다.
 *
 * 페이지 제목(h1)은 로고 줄이다. 카드는 대화라 제목을 두지 않고 "아모라와 첫 대화"라는 이름만 단다.
 * 줄높이는 아티팩트처럼 기본값(normal)을 물려준다(웹 본문의 1.6 을 물려받으면 알약 글자가 1px 뜬다, 11-17 실측).
 * 한글 줄바꿈은 웹 전체 규칙(낱말 단위)을 따른다.
 *
 * 문구는 `START_COPY`·`FIRST_MEETING_COPY`(앱과 같은 정본)에서만 읽는다.
 */
export default function StartScreen() {
  return (
    <div className="relative h-[100svh] min-h-[649px] overflow-hidden bg-inv-blush font-inv-sans leading-[normal] text-inv-ink [word-break:normal] [overflow-wrap:normal] md:min-h-[677px]">
      <Image
        src={START_PHOTO}
        alt=""
        fill
        sizes="100vw"
        loading="eager"
        fetchPriority="high"
        className="object-cover"
      />

      <h1
        id="start-title"
        className="first-meeting-rise absolute inset-x-0 top-0 m-0 flex flex-col items-center gap-1 pt-[46px] font-normal"
      >
        <span className="font-inv-numeral text-[40px] font-medium italic leading-[normal] tracking-[0.01em] text-inv-white">
          {START_COPY.wordmark}
        </span>
        <span className="text-[12px] leading-[normal] tracking-[0.08em] text-inv-white/90">{START_COPY.tagline}</span>
      </h1>

      <FirstMeeting />
    </div>
  );
}
