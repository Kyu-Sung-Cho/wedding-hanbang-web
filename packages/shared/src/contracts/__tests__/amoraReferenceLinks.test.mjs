import assert from "node:assert/strict";
import test from "node:test";
import { URL } from "node:url";
import { getSafeAmoraReferenceHref, readAmoraReferenceAt } from "../amoraReferenceLinks.mjs";

test("reference links preserve exact detailed HTTPS and internal addresses, not guessed destinations", () => {
  for (const href of ["https://example.com/guide_(wedding)?date=2026#fee", "/price?region=seoul", "/wedding/checklist?category=invitation"]) {
    assert.equal(getSafeAmoraReferenceHref(href), href);
    assert.deepEqual(readAmoraReferenceAt(`[자료](${href})`, 0), { type: "link", text: "자료", href, length: href.length + 6 });
  }
  assert.equal(readAmoraReferenceAt("소비자원에서 확인하세요", 0), null);
});

test("unsafe URLs never become actionable references", () => {
  for (const href of ["javascript:alert(1)", "data:text/html,test", "http://example.com", "//example.com", "https://user:pass@example.com", "https://example.com/%0d%0aevil", "https://example.com/\u202etest", "/api/auth/logout", "/safe/../admin", "https://hanbang.ai/api/auth/logout", "/\\evil.example/path", "https://example.com\\@evil.example"]) {
    assert.equal(getSafeAmoraReferenceHref(href), null, href);
    const source = `[자료](${href})`;
    const token = readAmoraReferenceAt(source, 0);
    assert.ok(!token || token.type === "text", href);
    if (token) assert.equal(token.text, source);
  }
});

test("bare addresses trim sentence punctuation, but keep balanced URL parentheses", () => {
  assert.deepEqual(readAmoraReferenceAt("https://example.com/info.", 0), { type: "link", text: "https://example.com/info", href: "https://example.com/info", length: 24 });
  const href = "https://example.com/a_(b)";
  assert.equal(readAmoraReferenceAt(`${href}).`, 0)?.href, href);
  assert.equal(readAmoraReferenceAt("xhttps://example.com", 1), null);
});

test("encoded app execution paths, malformed escapes and equivalent app hostnames remain inactive", () => {
  for (const href of ["/%61pi/chat", "/%61uth/callback", "/%2561pi/chat", "https://hanbang.ai/%61dmin", "https://hanbang.ai./admin", "https://example.com/%invalid"]) {
    assert.equal(getSafeAmoraReferenceHref(href), null, href);
  }
});

test("incomplete and nested-label references remain wholly inert, while unnamed valid links use the address", () => {
  for (const source of ["[자료](https://example.com/info", "![사진](https://example.com/image", "![자료 [사진]](https://example.com/image)", "[[자료]](https://example.com/info)"]) {
    assert.deepEqual(readAmoraReferenceAt(source, 0), { type: "text", text: source, length: source.length });
  }
  assert.equal(readAmoraReferenceAt("[  ](https://example.com/info)", 0)?.text, "https://example.com/info");
});

test("oversized reference and image labels keep their whole destination inert without consuming a later valid reference", () => {
  for (const prefix of ["", "!"]) {
    const source = `${prefix}[${"a".repeat(2100)}](https://example.com/image.png)`;
    const suffix = " [정상](https://example.com/next)";
    assert.deepEqual(readAmoraReferenceAt(source + suffix, 0), {
      type: "text", text: source, length: source.length,
    });
  }
});

/** 렌더러처럼 글자마다 읽어, 화면에 남는 글과 눌렀을 때 열릴 주소만 모은다. */
function readAll(text) {
  const parts = [];
  const append = (value) => {
    if (parts.at(-1)?.type === "text") parts.at(-1).text += value;
    else parts.push({ type: "text", text: value });
  };
  for (let index = 0; index < text.length;) {
    const token = readAmoraReferenceAt(text, index);
    if (!token) { append(text[index]); index += 1; continue; }
    if (token.type === "link") parts.push({ type: "link", text: token.text, href: token.href });
    else append(token.text);
    index += token.length;
  }
  return parts;
}

test("a bracket that is not itself a reference stays plain text and never hides a later reference", () => {
  const hall = { type: "link", text: "웨딩홀 안내", href: "https://example.com/hall" };
  assert.deepEqual(readAll("[참고] [웨딩홀 안내](https://example.com/hall)"), [{ type: "text", text: "[참고] " }, hall]);
  assert.deepEqual(readAll("[ ] [계약서 확인](https://example.com/contract)"), [
    { type: "text", text: "[ ] " }, { type: "link", text: "계약서 확인", href: "https://example.com/contract" },
  ]);
  assert.deepEqual(readAll("공식 [안내문] 은 [여기](https://example.com/notice) 에 있어요"), [
    { type: "text", text: "공식 [안내문] 은 " }, { type: "link", text: "여기", href: "https://example.com/notice" },
    { type: "text", text: " 에 있어요" },
  ]);
  assert.deepEqual(readAll("[참고]\n자세한 건 [웨딩홀 안내](https://example.com/hall) 에서 확인하세요"), [
    { type: "text", text: "[참고]\n자세한 건 " }, hall, { type: "text", text: " 에서 확인하세요" },
  ]);
  assert.deepEqual(readAll("가격 [약 300만 원 · [웨딩홀 안내](https://example.com/hall)"), [{ type: "text", text: "가격 [약 300만 원 · " }, hall]);
  assert.deepEqual(readAll("![사진] [웨딩홀 안내](https://example.com/hall)"), [{ type: "text", text: "![사진] " }, hall]);
  assert.deepEqual(readAll(`[참고] ${"가".repeat(3000)} https://example.com/hall`).at(-1), {
    type: "link", text: "https://example.com/hall", href: "https://example.com/hall",
  });
});

test("references after a plain bracket keep unfinished, multiline, nested, image and escaped forms wholly inert", () => {
  for (const malformed of [
    "[자료](https://example.com/info",
    "[자료](\nhttps://example.com/info\n)",
    "[[자료]](https://example.com/info)",
    "![사진](https://example.com/track.png)",
    "![자료 [사진](https://example.com/track.png)",
    "[자료 \\] 설명](https://example.com/info)",
  ]) {
    const source = `[참고] ${malformed}`;
    assert.deepEqual(readAll(source), [{ type: "text", text: source }], malformed);
  }
});

test("bare addresses end at the first character that cannot appear in an ASCII URL", () => {
  for (const [source, start, href] of [
    ["https://example.com/hall에서 확인하세요", 0, "https://example.com/hall"],
    ["https://hanbang.ai입니다", 0, "https://hanbang.ai"],
    ["링크: https://example.com/a?b=1을 눌러 보세요", 4, "https://example.com/a?b=1"],
    ["https://example.com/a。다음", 0, "https://example.com/a"],
    ["https://example.com/hall입니다.", 0, "https://example.com/hall"],
  ]) {
    assert.deepEqual(readAmoraReferenceAt(source, start), { type: "link", text: href, href, length: href.length }, source);
  }
  assert.equal(new URL(readAmoraReferenceAt("https://hanbang.ai입니다", 0).href).href, "https://hanbang.ai/");
  assert.deepEqual(readAll("https://example.com/hall에서 확인하세요"), [
    { type: "link", text: "https://example.com/hall", href: "https://example.com/hall" }, { type: "text", text: "에서 확인하세요" },
  ]);
});

test("a bare address whose path continues in Korean after a slash stays text instead of opening a cut-off page", () => {
  // 2026-12-05 독립 검토: `…/wiki/` 까지만 링크로 만들면 다른 쪽이 열린다. 한글 경로는 `[이름](주소)` 꼴로만 링크다.
  for (const source of ["https://ko.wikipedia.org/wiki/웨딩홀", "참고: https://ko.wikipedia.org/wiki/결혼식 을 보세요"]) {
    assert.ok(readAll(source).every((part) => part.type === "text"), source);
  }
  assert.deepEqual(readAll("[웨딩홀](https://ko.wikipedia.org/wiki/웨딩홀)").map((part) => part.type), ["link"]);
});

test("bare addresses the safety check rejects stay wholly inert instead of activating a shorter address", () => {
  for (const [source, address] of [
    ["https://example.com/some\\_page에서", "https://example.com/some\\_page"],
    ["https://example.com/‮test에서", "https://example.com/‮test"],
    ["https://user:pass@example.com에서", "https://user:pass@example.com"],
    ["https://hanbang.ai/api/auth/logout입니다", "https://hanbang.ai/api/auth/logout"],
  ]) {
    assert.deepEqual(readAmoraReferenceAt(source, 0), { type: "text", text: address, length: address.length }, source);
    assert.ok(readAll(source).every((part) => part.type === "text"), source);
  }
});

test("label length boundary keeps supported labels clickable and longer scanning failures inert", () => {
  for (const size of [2047, 2048, 2049, 50000]) {
    const source = `[${"a".repeat(size)}](https://example.com/source)`;
    const token = readAmoraReferenceAt(source, 0);
    assert.equal(token.type, size <= 2048 ? "link" : "text");
    assert.equal(token.length, source.length);
    if (token.type === "text") assert.equal(token.text, source);
    else assert.equal(token.href, "https://example.com/source");
  }
});
