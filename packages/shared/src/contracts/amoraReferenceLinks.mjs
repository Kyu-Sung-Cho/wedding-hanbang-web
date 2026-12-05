/** 출처 URL의 존재·신뢰성을 보증하지 않는다. 클릭할 수 있는 주소 형식만 검사한다. */
const MAX_REFERENCE_LABEL_CHARS = 2048;
const MAX_REFERENCE_DESTINATION_CHARS = 8192;
const MAX_REFERENCE_SCAN_CHARS = 12000;
const MAX_REFERENCE_LABEL_NESTING = 32;

export function getSafeAmoraReferenceHref(raw) {
  if (typeof raw !== "string" || !raw || /[\s\\<>"`\u0000-\u001f\u007f\p{Cf}]/u.test(raw)
    || /%(?:0[0-9a-f]|1[0-9a-f]|7f|5c)/iu.test(raw)
    || /%(?![0-9a-f]{2})/iu.test(raw)) return null;
  const internal = raw.startsWith("/") && !raw.startsWith("//");
  if (!internal && !/^https:\/\//iu.test(raw)) return null;
  try {
    if (/[\\\u0000-\u001f\u007f\p{Cf}]/u.test(decodeURIComponent(raw))) return null;
    const url = new globalThis.URL(raw, "https://hanbang.ai");
    if (url.protocol !== "https:" || url.username || url.password) return null;
    if (internal && url.origin !== "https://hanbang.ai") return null;
    if (internal || ["hanbang.ai", "www.hanbang.ai"].includes(url.hostname.replace(/\.+$/u, ""))) {
      let path = url.pathname;
      for (let pass = 0; pass < 3 && path.includes("%"); pass += 1) path = decodeURIComponent(path);
      if (path.startsWith("//") || /[\\\u0000-\u001f\u007f\p{Cf}]/u.test(path)) return null;
      const normalizedPath = new globalThis.URL(path, url.origin).pathname;
      if (/^\/(?:api|auth|admin)(?:\/|$)/u.test(normalizedPath)) return null;
    }
    return raw;
  } catch { return null; }
}

/** 여는 `[`와 짝인 `]`의 위치. 이스케이프한 괄호는 세지 않는다. 끝까지 짝이 없으면 -1, 탐색·중첩 한도를 넘으면 null. */
function findReferenceLabelEnd(text, labelStart) {
  const scanEnd = Math.min(text.length, labelStart + MAX_REFERENCE_SCAN_CHARS + 1);
  let depth = 1;
  for (let cursor = labelStart; cursor < scanEnd; cursor += 1) {
    if (text[cursor] === "\\") cursor += 1;
    else if (text[cursor] === "[" && ++depth > MAX_REFERENCE_LABEL_NESTING) return null;
    else if (text[cursor] === "]" && --depth === 0) return cursor;
  }
  return scanEnd === text.length ? -1 : null;
}

/** 잘못된 링크와 이미지 구문은 한 덩어리의 원문으로 남겨 일부 주소만 활성화하지 않는다. */
export function readAmoraReferenceAt(text, index) {
  const first = text[index];
  if (first !== "[" && !(first === "!" && text[index + 1] === "[")) {
    if ((first !== "h" && first !== "H") || /[\p{L}\p{N}_/\\@]/u.test(text[index - 1] ?? "")) return null;
    // 주소는 ASCII URL 문자에서 끝난다. 바로 붙은 한글 조사·전각 문장부호는 주소가 아니다.
    // 역슬래시·제어·서식 문자는 끊지 않고 남겨 아래 안전 검사가 주소 전체를 예전처럼 막게 한다.
    const candidate = text.slice(index).match(/^https:\/\/[^\s<>"`\[\]*]+/iu)?.[0];
    const raw = candidate?.match(/^[A-Za-z0-9\-._~:/?#@!$&'()+,;=%\\\p{Cc}\p{Cf}]+/u)?.[0];
    if (!raw) return null;
    // `/` 바로 뒤에 한글이 이어지면 조사가 아니라 한글 경로다(`…/wiki/웨딩홀`). 앞부분만 잘라 링크로 만들면
    // 엉뚱한 쪽이 열리므로 링크로 만들지 않고 글자로 둔다(2026-12-05 독립 검토).
    if (raw.length < candidate.length && raw.endsWith("/")) return null;
    let href = raw.replace(/[.,!?;:，。！？]+$/u, "");
    let excessClosing = 0;
    for (const char of href) {
      if (char === ")") excessClosing += 1;
      else if (char === "(") excessClosing -= 1;
    }
    let end = href.length;
    while (end > 0 && excessClosing > 0 && href[end - 1] === ")") { end -= 1; excessClosing -= 1; }
    href = href.slice(0, end);
    const safe = getSafeAmoraReferenceHref(href);
    return safe ? { type: "link", text: href, href: safe, length: href.length }
      : { type: "text", text: raw, length: raw.length };
  }
  const image = first === "!";
  const labelStart = index + (image ? 2 : 1);
  const inert = () => ({ type: "text", text: text.slice(index), length: text.length - index });
  const matchedEnd = findReferenceLabelEnd(text, labelStart);
  // `[참고]`·`[ ]`처럼 짝 `]` 뒤에 `(`가 없거나 짝이 없는 괄호는 글자다. 뒤의 정상 참조를 삼키지 않는다.
  if (matchedEnd !== null && (matchedEnd < 0 ? !image : text[matchedEnd + 1] !== "(")) return null;
  let labelEnd = matchedEnd ?? -1;
  if (labelEnd < 0) {
    // 짝 없는 이미지 구문과 한도를 넘는 이름은 예전처럼 첫 `](`까지를 한 덩어리로 막는다.
    const labelOffset = text.slice(labelStart, labelStart + MAX_REFERENCE_SCAN_CHARS + 2).indexOf("](");
    if (labelOffset < 0) return image || text.length - labelStart > MAX_REFERENCE_LABEL_CHARS ? inert() : null;
    labelEnd = labelStart + labelOffset;
  }
  const unsupportedLabel = labelEnd - labelStart > MAX_REFERENCE_LABEL_CHARS
    || /[\[\]\n]/u.test(text.slice(labelStart, labelEnd));
  let depth = 1;
  let end = labelEnd + 2;
  for (; end < text.length && end - labelEnd <= MAX_REFERENCE_DESTINATION_CHARS; end += 1) {
    if (text[end] === "\n") return inert();
    if (text[end] === "(") depth += 1;
    else if (text[end] === ")" && --depth === 0) break;
  }
  if (depth !== 0) return inert();
  const source = text.slice(index, end + 1);
  const href = image || unsupportedLabel ? null : getSafeAmoraReferenceHref(text.slice(labelEnd + 2, end));
  return href
    ? { type: "link", text: text.slice(labelStart, labelEnd).trim() || href, href, length: source.length }
    : { type: "text", text: source, length: source.length };
}

/** 여러 줄의 불완전 참조를 본문 블록으로 나누기 전에 닫는 괄호까지 추적한다. */
export function getAmoraUnclosedReferenceDepth(text, initialDepth = 0) {
  let depth = initialDepth;
  for (let index = 0; index < text.length; index += 1) {
    if (depth > 0) {
      if (text[index] === "(") depth += 1;
      else if (text[index] === ")") depth -= 1;
      continue;
    }
    if (text[index] === "\\") { index += 1; continue; }
    if (text[index] === "`") {
      let marker = "`";
      while (text[index + marker.length] === "`") marker += "`";
      const end = text.indexOf(marker, index + marker.length);
      index = end >= index + marker.length ? end + marker.length - 1 : index + marker.length - 1;
      continue;
    }
    if (text[index] !== "[" && text[index] !== "!") continue;
    const reference = readAmoraReferenceAt(text, index);
    if (!reference) continue;
    if (reference.type === "text") {
      const destination = reference.text.indexOf("](");
      if (destination >= 0) {
        depth = 1;
        index += destination + 1;
        continue;
      }
    }
    index += reference.length - 1;
  }
  return depth;
}
