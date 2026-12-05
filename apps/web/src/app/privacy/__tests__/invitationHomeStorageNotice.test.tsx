// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import PrivacyPage from "../page";

/**
 * 청첩장 홈이 계정마다 남기는 두 화면 기록(첫 대화 건너뜀, 홈의 아모라가 말을 건 날)을 처리방침 제8조가 코드와 같게
 * 말한다. 문장은 2026-12-05 파운더 승인(D-25, 원문 "시안대로")으로 앱 업데이트 전 점검 시안의 것을 넣었다. 따옴표만
 * 이 목록의 꼴(‘’)로 적었다. 앱의 첫 대화 건너뜀은 이 문장의 '넘긴 표시'에 맞춰 시각 대신 웹과 같은 "1" 만 적는다.
 */

const stripComments = (source: string) =>
  source.replace(/\/\*[\s\S]*?\*\//gu, "").replace(/^\s*\/\/.*$/gmu, "");
const code = (path: string) => stripComments(readFileSync(resolve(process.cwd(), path), "utf8"));
/** 앱 파일. vitest 는 apps/web 에서 돌아서 앱은 한 칸 위다(firstMeetingStorageNotice 와 같은 길). */
const app = (path: string) => code(`../mobile/${path}`);

const WEB_LATER = "src/components/invitation/live/firstChatLater.ts";
const WEB_VOICE = "src/components/invitation/live/homeVoiceMemory.ts";
const APP_LATER = "src/lib/firstChatSkip.mjs";
const APP_VOICE = "src/lib/homeVoiceMemory.mjs";

const APPROVED =
  "청첩장 홈의 화면 기록(2026년 12월 추가 안내): 첫 대화를 ‘나중에 할게요’로 넘긴 표시와 홈의 아모라가 오늘 말을 걸었는지(날짜)를 "
  + "계정 식별자와 함께 웹에서는 이 브라우저의 저장소(localStorage)에, 앱에서는 이 기기의 앱 저장소에 남깁니다. "
  + "같은 질문과 인사를 되풀이하지 않는 데만 쓰고 서버나 이용 통계로 보내지 않습니다. "
  + "로그아웃해도 남으며, 브라우저나 앱의 데이터를 지우면 함께 지워집니다.";

function notice(): string {
  const markup = renderToStaticMarkup(<PrivacyPage />);
  const item = markup.match(/<li>청첩장 홈의 화면 기록[\s\S]*?<\/li>/u)?.[0];
  expect(item, "청첩장 홈의 화면 기록이 처리방침에 표시돼야 한다").toBeDefined();
  return (item ?? "").replace(/<!-- -->/gu, "").replace(/<[^>]+>/gu, " ").replace(/\s+/gu, " ").trim();
}

/** 시험·빌드 결과·타입 선언을 뺀 소스 파일 전부(이 폴더 아래). */
function sourceFiles(root: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    const path = join(root, entry.name);
    if (entry.isDirectory()) {
      if (["node_modules", ".next", "__tests__", "__mocks__"].includes(entry.name)) continue;
      out.push(...sourceFiles(path));
    } else if (/\.(?:ts|tsx|mts|mjs|js)$/u.test(entry.name) && !/\.(?:test|spec)\.|\.d\.m?ts$/u.test(entry.name)) {
      out.push(path);
    }
  }
  return out;
}

const WEB_SRC = resolve(process.cwd(), "src");
const APP_DIRS = [resolve(process.cwd(), "../mobile/app"), resolve(process.cwd(), "../mobile/src")];
const repoPath = (file: string) => file.replace(/\\/gu, "/").replace(/^.*?\/apps\//u, "apps/");

describe("청첩장 홈 화면 기록의 실제 개인정보 고지(제8조)", () => {
  it("파운더가 승인한 문장 그대로다(D-25, 2026-12-05 「시안대로」)", () => {
    expect(notice()).toBe(APPROVED);
  });

  it("웹은 계정마다 이 브라우저의 저장소에 넘긴 표시 하나와 날짜 하나만 적는다", () => {
    const later = code(WEB_LATER);
    const voice = code(WEB_VOICE);
    expect(later).toMatch(/window\.localStorage\.setItem\(`\$\{STORAGE_PREFIX\}\$\{owner\}`, "1"\);/u);
    expect(voice).toMatch(/window\.localStorage\.setItem\(homeVoiceStorageKey\(owner\), today\);/u);
    expect(voice).toMatch(/return `\$\{STORAGE_PREFIX\}\$\{owner\}`;/u);
    expect(voice).toMatch(/today: string = ymdInKst\(\)/u);
    for (const source of [later, voice]) {
      expect(source.match(/\.setItem\(/gu) ?? [], "적는 곳이 하나여야 한다").toHaveLength(1);
      expect(source).not.toContain("sessionStorage");
    }
    // 계정 식별자: 두 화면이 넘기는 owner 는 로그인한 사람의 id 다(예시 커플은 null 이라 적지 않는다).
    expect(code("src/components/invitation/live/useLiveIdentity.ts")).toMatch(/owner: isDemo \? null : userId/u);
    expect(code("src/components/invitation/live/LiveLounge.tsx")).toMatch(/rememberFirstChatLater\(identity\.owner\)/u);
    expect(code("src/components/invitation/live/LiveHomeToday.tsx")).toMatch(/const \{ owner \} = useLiveIdentity\(\);/u);
  });

  it("앱은 계정마다 이 기기의 앱 저장소에 넘긴 표시 하나와 날짜 하나만 적는다", () => {
    const later = app(APP_LATER);
    const voice = app(APP_VOICE);
    expect(later).toMatch(/await storage\.setItem\(key, "1"\);/u);
    expect(voice).toMatch(/await storage\.setItem\(key, today\);/u);
    expect(voice).toMatch(/const YMD = \/\^\\d\{4\}-\\d\{2\}-\\d\{2\}\$\/u;/u);
    for (const source of [later, voice]) {
      expect(source.match(/\.setItem\(/gu) ?? []).toHaveLength(1);
      expect(source).toMatch(/\$\{\w+_KEY_PREFIX\}\$\{ownerId\.toLowerCase\(\)\}/u);
      for (const other of ["localStorage", "sessionStorage", "SecureStore", "FileSystem", "MMKV", "SQLite"]) {
        expect(source, `앱 저장 모듈이 ${other} 를 쓴다`).not.toContain(other);
      }
    }
    // 저장소는 부르는 앱 화면이 넘긴다. 넘기는 것은 이 기기의 앱 저장소(AsyncStorage) 하나뿐이다.
    const calls = APP_DIRS.flatMap(sourceFiles).flatMap(
      (file) =>
        stripComments(readFileSync(file, "utf8")).match(
          /(?<!function\s)\b(?:hasSkippedFirstChat|rememberFirstChatSkip|hasSpokenToday|rememberSpokeToday)\(\w*/gu,
        ) ?? [],
    );
    expect(calls.length).toBeGreaterThan(0);
    expect(calls.filter((call) => !call.endsWith("(AsyncStorage")), "다른 저장소를 넘기는 자리").toEqual([]);
  });

  it("보내지 않고, 로그아웃해도 남는다는 말이 코드와 맞다", () => {
    for (const source of [code(WEB_LATER), code(WEB_VOICE), app(APP_LATER), app(APP_VOICE)]) {
      for (const sender of ["fetch(", "XMLHttpRequest", "sendBeacon", "captureEvent", "analytics", "posthog", "Sentry", "supabase", "console."]) {
        expect(source, `화면 기록 모듈이 ${sender} 를 쓴다`).not.toContain(sender);
      }
    }
    // 로그아웃해도 남는다: 네 열쇠를 아는 곳은 각자의 모듈뿐이고, 저장소를 통째로 지우는 코드도 없다.
    const owners: Record<string, string[]> = {};
    const wipes: string[] = [];
    for (const file of [WEB_SRC, ...APP_DIRS].flatMap(sourceFiles)) {
      const source = stripComments(readFileSync(file, "utf8"));
      for (const prefix of [
        "hanbang_invitation_first_chat_later:",
        "hanbang_invitation_home_voice:",
        "@hanbang/invitation_first_chat_later.v1:",
        "@hanbang/invitation_home_voice.v1:",
      ]) {
        if (source.includes(prefix)) owners[prefix] = [...(owners[prefix] ?? []), repoPath(file)];
      }
      if (/localStorage\.clear\(|AsyncStorage\.clear\(|\.getAllKeys\(|\.multiRemove\(/u.test(source)) wipes.push(repoPath(file));
    }
    expect(owners).toEqual({
      "hanbang_invitation_first_chat_later:": ["apps/web/src/components/invitation/live/firstChatLater.ts"],
      "hanbang_invitation_home_voice:": ["apps/web/src/components/invitation/live/homeVoiceMemory.ts"],
      "@hanbang/invitation_first_chat_later.v1:": ["apps/mobile/src/lib/firstChatSkip.mjs"],
      "@hanbang/invitation_home_voice.v1:": ["apps/mobile/src/lib/homeVoiceMemory.mjs"],
    });
    expect(wipes, "저장소를 통째로 지우는 코드가 생기면 '로그아웃해도 남으며'를 다시 봐야 한다").toEqual([]);
  });
});
