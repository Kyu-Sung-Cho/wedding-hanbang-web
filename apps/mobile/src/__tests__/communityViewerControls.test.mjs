import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const appRoot = resolve(import.meta.dirname, "../..");
const detail = readFileSync(
  resolve(appRoot, "app/community/post/[id].tsx"),
  "utf8",
);
// 답변·답글 한 줄은 이 컴포넌트가 그린다(신고 메뉴의 kind: "comment" 도 여기 있다).
const commentItem = readFileSync(
  resolve(appRoot, "src/components/community/CommunityCommentItem.tsx"),
  "utf8",
);
const sheet = readFileSync(
  resolve(appRoot, "src/components/community/CommunitySafetySheet.tsx"),
  "utf8",
);
const blockedUsers = readFileSync(
  resolve(appRoot, "app/community/blocked-users.tsx"),
  "utf8",
);
const profile = readFileSync(
  resolve(appRoot, "app/profile.tsx"),
  "utf8",
);

test("post and answer safety menus keep block and report as separate actions", () => {
  assert.match(detail, /kind: "post"/);
  assert.match(commentItem, /kind: "comment"/);
  assert.match(detail, /onOpenSafetyMenu=\{openSafetyMenu\}/);
  assert.match(detail, /\/api\/community\/posts\/\$\{target\.contentId\}\/report/);
  assert.match(detail, /\/api\/community\/comments\/\$\{target\.contentId\}\/report/);
  assert.match(detail, /"\/api\/community\/blocks"/);
  assert.match(detail, /body\.blocked_user_id\?\.toLowerCase\(\) !== target\.userId\.toLowerCase\(\)/);
  assert.match(detail, /body\.blocked !== true/);
  assert.match(detail, /typeof body\.changed !== "boolean"/);
  assert.match(detail, /clearCommunityCaches\(\)/);
  // 답글이 화면에 나오면서 차단도 답글까지 숨긴다(communityCommentReplies.test.mjs).
  assert.match(detail, /setComments\(\(current\) => hideCommunityCommentsByAuthor\(current, target\.userId\)\.comments\)/);

  assert.match(sheet, /차단은 내 보기·연락 설정이고, 신고는 운영 검토 요청이에요/);
  assert.match(sheet, /로그아웃한 공개 주소에서 계속 보일 수 있어요/);
  assert.match(sheet, /차단과 별도로 신고/);
  assert.match(sheet, /상대에게 차단[\s\S]*알림/);
});

// 2026-11-21 커뮤니티를 닫으며 내 정보의 「차단 관리」 입구를 뺐다. 화면 파일은 남아 있고, 열리면 여전히
// 분명한 뜻으로만 차단을 푼다.
test("내 정보 no longer links to the block list, which still unblocks only through explicit intent", () => {
  assert.doesNotMatch(profile, /차단 관리/);
  assert.doesNotMatch(profile, /\/community\/blocked-users/);
  assert.match(blockedUsers, /apiFetchForExpectedUser\([\s\S]*"\/api\/community\/blocks"/);
  assert.match(blockedUsers, /blocked_user_id: blockedUserId/);
  assert.match(blockedUsers, /blocked: false/);
  assert.match(blockedUsers, /body\.blocked !== false/);
  assert.match(blockedUsers, /차단 중 숨겨진 과거 알림은 다시 뜨지 않아요/);
  assert.match(blockedUsers, /연결된 파트너에게도 공유하지 않아요/);
});
