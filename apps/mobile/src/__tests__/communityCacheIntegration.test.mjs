import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const testDir = dirname(fileURLToPath(import.meta.url));
const tabsLayoutSource = readFileSync(resolve(testDir, "../../app/(tabs)/_layout.tsx"), "utf8");
const communitySource = readFileSync(resolve(testDir, "../../app/community/index.tsx"), "utf8");
const postDetailSource = readFileSync(resolve(testDir, "../../app/community/post/[id].tsx"), "utf8");

// 2026-11-13: 커뮤니티는 탭 밖 화면이 됐다. 커뮤니티 화면은 스스로 보는 사람을 정해 다시 그린다
// (`twoSurfaceTabs.test.mjs`). 2026-11-21 커뮤니티를 닫으며 탭 틀이 로그인 확인 뒤 피드를 미리 데워 캐시에
// 넣던 일을 뺐다. 계정이 바뀌면 캐시 주인을 바꾸고 탭을 다시 그리는 계정 경계는 남는다.
test("the tabs layout warms no community feed but still remounts its screens when the viewer changes", () => {
  assert.match(tabsLayoutSource, /setCommunityCacheViewer/);
  assert.match(tabsLayoutSource, /captureCommunityCacheScope/);
  assert.match(tabsLayoutSource, /key=\{communityViewerKey\}/);
  // 주석은 걷는다 — 뺀 이유를 적은 주석이 빨간불을 만들면 안 된다.
  const code = tabsLayoutSource
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/(^|[^:"'`\\])\/\/.*$/gm, "$1 ");
  assert.doesNotMatch(code, /putCachedCommunity(?:Feed|Posts)|getCachedCommunityFeed|isCommunityCacheScopeCurrent/);
});

test("the community screen uses scoped feed and cohort caches with stale-response guards", () => {
  assert.doesNotMatch(communitySource, /let cohortCache:/);
  assert.match(communitySource, /getCachedCommunityCohort/);
  assert.match(communitySource, /putCachedCommunityCohort/);
  assert.match(communitySource, /captureCommunityCacheScope/);
  assert.match(communitySource, /isCommunityCacheScopeCurrent/);
  assert.match(
    communitySource,
    /putCachedCommunityFeed\(cat, nextPosts, cacheScope\)/,
  );
});

test("a post detail deep link establishes its cache viewer before storing member data", () => {
  assert.match(postDetailSource, /setCommunityCacheViewer\(ownerId\)/);
  assert.match(
    postDetailSource,
    /onAuthStateChange[\s\S]*?setCommunityCacheViewer\(session\?\.user\.id \?\? null\)/,
  );
});
