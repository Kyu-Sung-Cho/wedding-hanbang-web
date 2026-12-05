import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { URL } from "node:url";

// 허락 규칙 화면(25장 3절)의 앱 쪽 배선. 표는 웹과 같은 공용 함수가 만든다(packages/shared 시험이 내용을 잰다).

const source = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("앱 화면은 공용 표를 꺼진 기능 그대로 쓰고, 같은 화면에서 알림과 기억을 정한다", () => {
  const screen = source("../../app/settings/amora-permissions.tsx");
  assert.match(screen, /from "@hanbang\/shared\/amora-permissions"/);
  assert.match(screen, /const FEATURES = \{ webSearch: false, agentTasks: false, hallInquiry: false \} as const;/);
  assert.match(screen, /buildAmoraPermissionTable\(FEATURES\)/);
  for (const control of ["<AmoraPushPreferenceControl />", "<TodayOnePreferenceControl />", "<AmoraCarePreferenceControl />"]) {
    assert.ok(screen.includes(control), control);
  }
  assert.match(screen, /router\.push\("\/settings\/amora-memory" as const\)/);
});

test("알림 세 칸과 기억 줄은 한 카드에 있어 스위치가 꺼진 동안 빈 카드가 남지 않는다", () => {
  // 세 칸은 서버가 보낼 수 없으면 아무것도 그리지 않는다. 그 사이에서 카드가 닫히면 빈 카드 하나가 화면에 남는다.
  const screen = source("../../app/settings/amora-permissions.tsx");
  const controlsStart = screen.indexOf("<AmoraPushPreferenceControl />");
  const memoryRow = screen.indexOf('router.push("/settings/amora-memory" as const)');
  assert.ok(controlsStart > -1 && memoryRow > controlsStart, "기억 줄이 세 칸 뒤에 있다");
  assert.ok(!screen.slice(controlsStart, memoryRow).includes("</Surface>"), "세 칸과 기억 줄 사이에서 카드가 닫혔다");
});

test("설정에서 허락 규칙 화면으로 가는 줄이 있다", () => {
  const settings = source("../../app/settings/index.tsx");
  // 설정 줄의 제목과 설명은 웹 설정과 같은 공용 문장(@hanbang/shared/amora-permissions)을 쓴다.
  assert.match(settings, /from "@hanbang\/shared\/amora-permissions"/);
  assert.match(settings, /title=\{AMORA_PERMISSION_COPY\.title\}/);
  assert.match(settings, /description=\{AMORA_PERMISSION_COPY\.entryDescription\}/);
  assert.match(settings, /router\.push\("\/settings\/amora-permissions" as const\)/);
});
