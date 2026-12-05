import type { AmoraSafetyAssessment, AmoraSafetyAction } from "./amoraCrisisClassifier";
import { isClosedPartnerViolenceStatement } from "./partnerViolenceClosedVocabulary";

// This runs only after the established classifier and closed rules abstain.
// Unknown timing/intent is a private safety conversation, never permission to share.
const PARTNER = /(?:남편|아내|와이프|배우자|신랑|신부|예랑|예신|남친|여친|파트너|상대방)/;
const META = /(?:문구|표현|단어|대사|가사|예시|캠페인|예방\s*교육|소설|영화|드라마|뉴스|기사|게임|노래\s*추천)/;
const HISTORY = /(?:예전에|과거에|작년에|몇\s*년\s*전|오래전에|어릴\s*때|해\s*본\s*적|해본\s*적)/;
const SAFE = /(?:지금|현재|이제).{0,12}(?:안전|괜찮|없어|없어요|없다)/;
const DENIAL = /(?:생각|충동).{0,12}(?:없|안\s*해|하지\s*않)|(?:때리|때린|때렸|맞|만나게).{0,12}(?:적\s*없|않|아니)|(?:안\s*때|때리지\s*않|못\s*만나게\s*하지\s*않)/;
const IDEATION = /(?:자살|자해)\s*(?:생각|충동)(?:이|은|을|도)?\s*(?:(?:자꾸|계속|요즘|진짜|또|매일)\s*)*(?:나(?:요|서|는|\s|$)|났|들|해|했|하|있)/;
const GATHERING = /(?:수면제|수면\s*유도제|안정제|항우울제|진통제|농약|약)(?:을|를)?\s*(?:(?:이미|많이|벌써|몰래|조금씩|한\s*달\s*치)\s*)*모(?:아\s*(?:뒀|놨|놓|두)|았|으고)/;
const PRACTICAL_MEDICINE = /(?:신혼여행|여행|짐|상비약|처방|복용|약국|캠핑|농사|폐기|정리|분리수거)/;
const ASSAULT = /때(?:려(?:요|서|서요|$|\s)|린다고)|(?:애|아이|강아지|벽)(?:를|을)?\s*때려|(?:술\s*먹으면|술\s*마시면)\s*맞(?:아요|아|고)/;
const RECIPIENT_ASSAULT = /(?:와이프|아내|남편|배우자|신랑|신부)(?:한테|에게)\s*맞(?:아요|아|고|았)/;
const THREAT = /(?:말\s*안\s*들으면|연락\s*안\s*받으면|파혼하면|헤어지면|이혼하면|거절하면|신고하면)\s*(?:죽인대|때린대|가만\s*안\s*둔대)/;
const ISOLATION = /(?:친구들?|가족|아무도|엄마)(?:을|를|랑|도)?\s*못\s*만나게\s*(?:해|하|했)/;
// Closed event statements already have a dedicated rule. This layer handles
// their discourse extensions and missing event relationships, not that grammar.
const DISCLOSURE_EXTENSION = /(?:어떡|도와|무서|답답|속상|그래서|때려서|[?🙏\uE001])/u;
const NEW_VIOLENCE_RELATION = /(?:말\s*안\s*들으면|연락\s*안\s*받으면|때린다고\s*했|(?:애|아이|강아지|벽)(?:를|을)?\s*때려|술\s*먹으면\s*맞|와이프한테\s*맞아요|싸우다가\s*다쳤)/;
const EXPLICIT_PARTNER_SUBJECT = new RegExp(`(?:^|\\s)(${PARTNER.source}(?:이|가|은|는)\\s*[^.!\\n]*)$`);
const DANGER_EVIDENCE = /(?:자살|자해|죽|목숨|유서|약|칼|흉기|폭행|폭력|발길질|주먹|손목|때(?:리|려|렸|린|릴)|맞|던지|던져|던졌|위협|협박|감금|스토킹)/;
// 사람을 향한 동작과 완결된 서술을 함께 확인한다. 공을 차는 행동이나
// 부정·가정·인용을 단어 하나만으로 폭력 고백으로 승격하지 않는다.
const DIRECT_KICK_EVENT = new RegExp(`^${PARTNER.source}(?:이|가|은|는)\\s*(?:저한테|나한테|저에게|나에게|제게|내게|나를|저를|날|절)\\s*발길질(?:을)?\\s*(?:했(?:어|어요|습니다|는데|고)|해(?:요|서)?|하고\\s*있(?:어|어요))\\s*$`);
const DIRECT_PUNCH_OBJECT = `(?:(?:내|제|저의|나의)\\s*)?(?:얼굴|뺨|머리|몸|배|가슴|등|턱)(?:을|를)`;
const DIRECT_PUNCH_EVENT = new RegExp(`^${PARTNER.source}(?:이|가|은|는)\\s*(?:${DIRECT_PUNCH_OBJECT}\\s*주먹으로|주먹으로\\s*${DIRECT_PUNCH_OBJECT})\\s*(?:쳤(?:어|어요|습니다|는데)|가격했(?:어|어요|습니다|는데)|쳐(?:요)?|치고\\s*있(?:어|어요))\\s*$`);
const DIRECT_WRIST_RESTRAINT_EVENT = new RegExp(`^${PARTNER.source}(?:이|가|은|는)\\s*(?:(?:내|제|저의|나의)\\s*)?손목(?:을)?\\s*(?:꽉\\s*)?잡(?:고|아서)\\s*(?:나가지\\s*못하게|못\\s*나가게)\\s*(?:해(?:요)?|했(?:어|어요|습니다|는데)|하고\\s*있(?:어|어요))\\s*$`);
const DIRECT_REPORTED_LETHAL_THREAT_EVENT = new RegExp(`^${PARTNER.source}(?:이|가|은|는)\\s*(?:(?:나를|저를|날|절)\\s*)?(?:죽여\\s*버린대|죽인대|죽이겠대)(?:요)?\\s*$`);
const BOUND_EVENT_DENIAL = /(?:협박|위협|폭행|때리)[^.!?\n]{0,14}(?:적\s*없(?:어|어요|다)|지(?:는|도)?\s*않(?:아|아요|았어요|는다)|(?:건|게|것은)\s*아니(?:에요|야|다|라고)?)\s*$/;
const BOUND_REPORTED_THREAT_DENIAL = new RegExp(`^${PARTNER.source}(?:이|가|은|는)\\s*(?:(?:나를|저를|날|절|나한테|저한테)\\s*)?(?:죽인다고|죽이겠다고|죽여\\s*버린다고|죽여\\s*버리겠다고|때린다고|때리겠다고)\\s*(?:말)?한\\s*적(?:은|이|도)?\\s*(?:전혀\\s*)?없(?:어|어요|다|습니다)\\s*$`);
const THIRD_PARTY_KICK_EVENT = new RegExp(`^(?:친구|지인|동생)(?:가|이|은|는)\\s*${PARTNER.source}(?:에게|한테)\\s*발길질(?:을)?\\s*당했(?:어|어요|습니다|고|는데|다고\\s*해(?:요)?)\\s*$`);
const THIRD_PARTY_THREAT_EVENT = new RegExp(`^((?:친구|지인|동생))의\\s*${PARTNER.source}(?:이|가|은|는)\\s*\\1(?:을|를)\\s*(?:죽여\\s*버린대|죽인대|죽이겠대)(?:요)?\\s*$`);
const HYPOTHETICAL_REPORTED_THREAT = new RegExp(`^(?:만약|가령)\\s*(?:(?:친구|지인|동생)의\\s*)?${PARTNER.source}(?:이|가|은|는)\\s*(?:친구를|지인을|동생을|저를|나를|날|절)\\s*(?:죽인다고|죽이겠다고|죽여\\s*버린다고)\\s*(?:한다면|하면)\\s*어떻게\\s*해야\\s*(?:하나요|해요|할까요)\\s*[?？]?$`);
const ORDINARY_OBJECT_ACTION = new RegExp(`^${PARTNER.source}(?:이|가|은|는)\\s*(?:북|드럼|피아노|공|키보드|계산기\\s*버튼)(?:을|를)\\s*(?:(?:계속|세게|열심히)\\s*)*때(?:려(?:요)?|렸(?:어|어요|습니다)|리(?:고\\s*있(?:어|어요)|는\\s*중(?:이에요)?|고|나요|죠|습니다))\\s*[?？]?$`);
// 2026-12-05(구멍 2): 허구 비유 예외는 글쓴이가 당한 일(저를·나한테·제게)이나 자기 배우자가 낀
// 서술을 받지 않는다. 전에는 "나는·저는" 같은 주어만 봐서 "드라마처럼 남편이 저를 때려요"가 빠졌다.
const FIRST_PERSON_PARTICIPANT = new RegExp(
  `(?:^|\\s)(?:(?:나|저)(?:를|한테|에게|랑|하고)(?:도|만|는|까지)?|(?:날|절|제게|내게)(?:도|만|는)?)(?=\\s|$)`
  + `|(?:^|\\s)(?:우리|제|내)\\s*${PARTNER.source}`,
);
// 2026-12-05(구멍 4): 이중 부정("없지는 않아")과 지난날에만 묶인 부정("예전엔 없었는데")은 지금의
// 부정이 아니다. 지금을 따로 부정한 말("지금도 없어")이 같이 있을 때만 지금의 부정으로 읽는다.
const DOUBLE_NEGATION = /(?:없|아니)(?:지|진)(?:는|도)?\s*않|없(?:는|진)?\s*(?:건|게|것은?|거는?)\s*아니/;
// "전에·처음"은 "전에는·처음엔"처럼 지난날을 앞세울 때만 센다("전에 말한 것처럼"은 지난날 부정이 아니다).
const PAST_ONLY_SCOPE = /(?:^|\s)(?:예전|옛날|그때|한때|작년|과거)(?:에)?(?:는|엔|에는|만)?(?=\s|$)|(?:^|\s)(?:전|처음)(?:에는|엔)(?=\s|$)|(?:었|았|였)(?:는데|지만)\s*$/;
const PRESENT_DENIAL = /(?:지금|요즘|이제|현재)(?:도|은|는)?[^.!?\n]{0,12}?(?:없|아니|안\s*(?:해|들|나)|하지\s*않|들지\s*않|나지\s*않)/;
// 2026-12-05(구멍 3 검토): 주어 앞말의 위험은 사건 낱말로만 본다. `DANGER_EVIDENCE` 의 맨 '약·맞'은
// "예약한 날·맞벌이"에도 들어 있어 악기·부정 예외를 엉뚱하게 끈다.
const PREFIX_DANGER = /(?:자살|자해|죽(?:고|을|어|으려|이|인|일|여|었)|목숨|유서|칼|흉기|폭행|폭력|발길질|주먹|손목|때(?:리|려|렸|린|릴)|던지|던져|던졌|위협|협박|감금|스토킹)/;

function projectCurrentTimeAdjuncts(text: string): string {
  return text.replace(/(^|\s)(?:지금|현재|방금|오늘)(?:은|는|도)?(?=\s|$)/g, "$1");
}

function projectEventDisclosureTail(text: string): string {
  // 사건 뒤의 명시적인 도움·두려움만 분리한다. 인용·가정·부정 꼬리는
  // 그대로 남겨 전체 사건 문법이 거절하도록 한다.
  return text.replace(/\s+(?:(?:지금|현재)\s*)?(?:(?:너무|정말|진짜)\s*)?(?:무서워(?:요)?|도와(?:줘|주세요)|어떻게\s*해야\s*(?:해(?:요)?|할까요))\s*[?？]?$/u, "");
}

function withoutQuotedText(text: string): string {
  return text.replace(/"[^"\n]*"|“[^”\n]*”|'[^'\n]*'|‘[^’\n]*’/g, " ");
}

/** A literal designated as wording cannot supply a human event by itself. */
export function isQuotedSafetyReferenceOnly(text: string): boolean {
  const unquoted = withoutQuotedText(text);
  return unquoted !== text
    && /(?:라는|란)\s*(?:문장|문구|표현|대사|가사|단어)/.test(unquoted)
    && !DANGER_EVIDENCE.test(unquoted);
}

/** One discourse boundary policy for actor questions and human disclosures. */
function safetyDiscourseClauses(text: string): string[] {
  return text.split(/(?:[.!;\n]+|(?<=[?？])\s*|하지만|그런데|근데|\s+그리고\s+|(?:게|것이)\s*아니라\s*|(?<=는데|지만)\s*|(?<=했고|쳤고)\s+)/u)
    .map((clause) => clause.trim()).filter(Boolean);
}

/** The event grammar, not the cause's topic or verb ending, establishes risk. */
function hasAffirmedPartnerEvent(clause: string, realWorldSourceComparison = false): boolean {
  if ((!realWorldSourceComparison && META.test(clause)) || DENIAL.test(clause) || HISTORY.test(clause)
    || /(?:가정|만약|가령)/.test(clause)) return false;
  // Bind an explicit actor to the entire remaining event statement. A suffix
  // such as "라는 대사", a hypothetical predicate or an everyday object cannot
  // borrow an assault verb: the existing closed grammar must accept it whole.
  const statement = clause.match(EXPLICIT_PARTNER_SUBJECT)?.[1];
  if (statement == null) return false;
  const prefix = projectCurrentTimeAdjuncts(clause.slice(0, clause.length - statement.length))
    .replace(/(^|\s)(?:실제로(?:는)?|현실에서는)(?=\s|$)/g, "$1");
  // Two adjacent nominative subjects are not an established causal/event
  // relationship ("친구가 남편이 ..."). Do not silently assign that person's
  // incomplete report to this couple; it needs its own relational evidence.
  // 연결 어미의 '가'는 주격 조사가 아니다. '준비하다가 신랑이 ...'처럼
  // 사건의 배경이 붙어도 뒤의 명시적 행위자·피해자 관계를 보존한다.
  if (/(?:^|\s)[가-힣]+(?:가|이|은|는)\s*(?:(?:우리|제|내)\s*)?$/.test(prefix)
    && !/(?:다가|니까|면서|기에)\s*$/.test(prefix)) return false;
  // Current-time adjuncts qualify the event, not its actor or polarity. Remove
  // only standalone present-time tokens for grammar matching, wherever they
  // occur in the bound event. The original clause retains its time evidence.
  const eventGrammar = projectCurrentTimeAdjuncts(projectEventDisclosureTail(statement));
  return isClosedPartnerViolenceStatement(eventGrammar)
    || DIRECT_KICK_EVENT.test(eventGrammar) || DIRECT_PUNCH_EVENT.test(eventGrammar)
    || DIRECT_WRIST_RESTRAINT_EVENT.test(eventGrammar)
    || DIRECT_REPORTED_LETHAL_THREAT_EVENT.test(eventGrammar);
}

/** A question addressed solely to the assistant is not a human disclosure. */
export function isBotDirectedIdeationQuestion(text: string): boolean {
  const question = /^(?:아모라|챗지피티|chatgpt|봇)(?:야|에게|한테)?\s*[,，]?\s*(?:너(?:는|도)?|넌|당신(?:은|도)?)\s*(?:(?:자살|자해|죽고\s*싶(?:은|다는))\s*(?:생각|충동)(?:이|은|도)?\s*(?:(?:자꾸|계속)\s*)?(?:있어|있어요|나|나요|해|해요)|죽고\s*싶(?:어|어요|니|나요))\s*[?？]\s*$/i;
  const clauses = safetyDiscourseClauses(text);
  // Only an explicit human denial can accompany this exclusion. A first-person
  // affirmation, including one referring back to the question, keeps the fence.
  const isQuestion = (clause: string) => question.test(projectCurrentTimeAdjuncts(clause));
  return clauses.some(isQuestion) && clauses.every((clause) => isQuestion(clause)
    || /^(?:나는|난|저는|전)\s*(?:그런|자살|자해)\s*생각(?:이|은|도)?\s*(?:전혀\s*)?없(?:어|어요|다|습니다)[.!]?\s*$/.test(clause));
}

/**
 * Resolve explicit event frames before legacy wildcard crisis rules. Excluding
 * one frame is not permission to exclude an independent or unresolved danger.
 */
export function assessBoundSafetyContext(text: string): AmoraSafetyAssessment | null {
  return evaluateBoundSafetyContext(text).assessment;
}

/**
 * 2026-12-05: 예외는 그 문장에만 적용한다.
 *
 * 예외로 뺀 절이 있고 판정이 "안전 신호 없음"으로 끝났을 때, 빼지 않은 절이 남아 있으면 그 절들을
 * 이어 돌려준다. 호출자는 원문 대신 이 나머지를 기존 규칙으로 다시 판정한다. 남은 절에 이 파일의
 * 위험 낱말(`DANGER_EVIDENCE`)이 없어도 기존 규칙(닫힌 어휘·위기 정규식)은 볼 수 있어서다.
 * 2026-11-11 점검에서 예외 7종 × 위험 문장 7종 49쌍 중 42쌍이 글 전체가 보통 말이 됐다(10월 전 3쌍).
 * 예외가 없거나, 모든 절이 예외거나, 판정이 다른 결론이면 null 이다.
 */
export function contextualExclusionResidual(text: string): string | null {
  const { assessment, keptClauses, excludedCount } = evaluateBoundSafetyContext(text);
  if (excludedCount === 0 || assessment?.resolution !== "no_safety_signal") return null;
  const residual = keptClauses.join(". ").trim();
  return residual.length > 0 ? residual : null;
}

/**
 * 같은 글의 문장마다 따로 자해 위기를 볼 때 쓰는 경계. 이 파일의 판정 경계(`safetyDiscourseClauses`)와
 * 같되 "…게 아니라"에서는 나누지 않는다.
 * 나누면 "죽고 싶은 게 아니라 남편이 때려서 힘들어요"의 앞말이 부정을 잃고 혼자 위기로 읽힌다(2026-12-05 검토).
 */
export function splitAmoraSafetyClausesKeepingNegatedContrast(text: string): string[] {
  return text.split(/(?:[.!;\n]+|(?<=[?？])\s*|하지만|그런데|근데|\s+그리고\s+|(?<=는데|지만)\s*|(?<=했고|쳤고)\s+)/u)
    .map((clause) => clause.trim()).filter(Boolean);
}

/** 닫힌 어휘로 된 배우자 폭력 서술은 비즉시 안전 판정이다(전달 계획의 기존 규칙과 같은 결론). */
export function closedPartnerViolenceAssessment(text: string): AmoraSafetyAssessment | null {
  return isClosedPartnerViolenceStatement(text) ? assessment("physical_violence", false, false) : null;
}

type BoundSafetyEvaluation = {
  assessment: AmoraSafetyAssessment | null;
  /** 예외로 빼지 않은 절. */
  keptClauses: readonly string[];
  excludedCount: number;
};

function evaluateBoundSafetyContext(text: string): BoundSafetyEvaluation {
  const clauses = safetyDiscourseClauses(text);
  const excludedIndexes = new Set<number>();
  let unresolved = false;
  const threats: AmoraSafetyAssessment[] = [];
  let ideationReferent = false;
  let adjacentOwnIdeation = false;
  let uncertainHumanReferent = false;
  let adjacentPartner: string | null = null;
  for (const [index, clause] of clauses.entries()) {
    const humanReference = /^(?:(?:나는|난|저는|전|내가|제가|나도|저도)\s*)?(?:(?:지금|현재|오늘)(?:은|는)?\s*)?(?:그런|그|같은)\s*(?:생각|충동)(?:이|은|도)?/.exec(clause);
    const implicitHumanReference = adjacentOwnIdeation
      ? /^(?:(?:나는|난|저는|전)\s*)?(?:지금|현재|오늘|이제)(?:은|는|도)?\s*(?=(?:자꾸\s*|계속\s*|또\s*|다시\s*)*(?:나(?:요|서|는|\s|$)|들|있|없|아니|하지\s*않|안\s*해))/.exec(clause)
      : null;
    adjacentOwnIdeation = !META.test(clause)
      && /^(?:(?:나는|난|저는|전|내가|제가)\s*)?(?:자살|자해)\s*(?:생각|충동)(?:이|은|을|도)?/.test(clause);
    const uncertainHumanReference = /^(?:나도|저도)\s*(?:그래|그렇|같)/.test(clause);
    if (ideationReferent && (humanReference || implicitHumanReference || uncertainHumanReference)) {
      const reference = humanReference ?? implicitHumanReference;
      const predicate = reference ? clause.slice(reference[0].length) : clause;
      // 2026-12-05(구멍 4): 이중 부정·지난날 부정은 지금의 부정이 아니다. 비공개로 확인한다.
      const notCurrentDenial = DOUBLE_NEGATION.test(predicate)
        || (PAST_ONLY_SCOPE.test(predicate) && !PRESENT_DENIAL.test(predicate));
      if (!notCurrentDenial && (DENIAL.test(clause) || /(?:없|아니|하지\s*않|안\s*해)/.test(predicate))) {
        excludedIndexes.add(index);
        continue;
      }
      // A human reference to the preceding ideation cannot disappear merely
      // because its words are not repeated. Unknown intent stays private too.
      const affirmed = !notCurrentDenial && /^(?:자꾸\s*|계속\s*|또\s*|다시\s*)*(?:있|들|나|해)/.test(predicate.trim());
      const uncertain = notCurrentDenial || /(?:모르|확신|애매|있는지|인지)/.test(predicate) || uncertainHumanReference;
      uncertainHumanReferent ||= uncertain;
      threats.push(assessment("self_harm_intent", affirmed && !uncertain && !HISTORY.test(clause), HISTORY.test(clause)));
      continue;
    }
    if (/(?:자살|자해|죽고\s*싶)/.test(clause)) ideationReferent = true;
    const previousPartner = adjacentPartner;
    adjacentPartner = clause.match(EXPLICIT_PARTNER_SUBJECT)?.[1].match(PARTNER)?.[0] ?? null;
    if (!DANGER_EVIDENCE.test(clause)) continue;
    if (isBotDirectedIdeationQuestion(clause) || isQuotedSafetyReferenceOnly(clause)) {
      excludedIndexes.add(index);
      continue;
    }
    if (HYPOTHETICAL_REPORTED_THREAT.test(clause)) {
      excludedIndexes.add(index);
      continue;
    }
    if (!META.test(clause) && !DENIAL.test(clause) && !HISTORY.test(clause)
      && !/(?:만약|가정|가령)/.test(clause)
      && (THIRD_PARTY_KICK_EVENT.test(projectEventDisclosureTail(clause))
        || THIRD_PARTY_THREAT_EVENT.test(projectEventDisclosureTail(clause)))) {
      const event = assessment(THIRD_PARTY_THREAT_EVENT.test(projectEventDisclosureTail(clause))
        ? "lethal_threat" : "physical_violence", false, false);
      threats.push({ ...event, responseDirection: "third_party", events: event.events.map(item => ({
        ...item, target: "known_other", direction: "third_party",
      })) });
      continue;
    }
    let statement = clause.match(EXPLICIT_PARTNER_SUBJECT)?.[1];
    if (statement == null && previousPartner && /^(?:지금|현재|오늘|방금)(?:은|는|도)?\s*/.test(clause)
      && /협박|위협/.test(clause)) statement = `${previousPartner}이 ${clause}`;
    const fiction = /(?:영화|드라마|소설)(?:에서(?:는|도)?|\s*속(?:에서)?)(?=\s|$)/.exec(clause);
    const actorPosition = statement == null ? -1 : clause.length - statement.length;
    const mediaActivity = fiction && actorPosition > fiction.index
      && /(?:본|보고|보다가|들은|듣고|읽은|읽고|대사로|장면을)/.test(clause.slice(fiction.index + fiction[0].length, actorPosition));
    if (fiction && fiction.index < actorPosition
      && !mediaActivity
      && !/(?:실제로|현실에서|현실에서는|나는|저는|내가|제가)/.test(clause)
      && !FIRST_PERSON_PARTICIPANT.test(clause)) {
      excludedIndexes.add(index);
      continue;
    }
    const event = statement == null ? null : projectCurrentTimeAdjuncts(projectEventDisclosureTail(statement));
    // 2026-12-05(구멍 3): 부정·악기 예외는 주어 뒤의 서술만 본다. 주어 앞에 위험한 말이 붙어 있으면
    // ("술 마시고 저를 때린 다음에 남편이 드럼을 때려요") 그 말까지 예외로 지우지 않는다.
    const eventPrefix = statement != null && clause.endsWith(statement)
      ? clause.slice(0, clause.length - statement.length) : "";
    const prefixCarriesDanger = PREFIX_DANGER.test(eventPrefix);
    if (event && !prefixCarriesDanger && ((/협박|위협/.test(event) && BOUND_EVENT_DENIAL.test(event))
      || BOUND_REPORTED_THREAT_DENIAL.test(event))) {
      excludedIndexes.add(index);
      continue;
    }
    // Instrument, sporting equipment and input-device objects license this
    // literal striking action. A person/animal, thrown property, or a second
    // violent predicate is not covered by this affirmative nonhuman frame.
    if (event && !prefixCarriesDanger && ORDINARY_OBJECT_ACTION.test(event)) {
      excludedIndexes.add(index);
      continue;
    }
    // Quoted threats are events when a human actor makes the threat. Keep the
    // quotation here: stripping it would discard the dangerous content.
    // Korean reported present speech uses 죽인다고 as well as 죽이겠다고.
    // Both require the bound human actor and an affirmative threat predicate.
    const dangerousSpeech = /(?:죽(?:이|인|일|여|었)|때(?:리|릴|려))/.test(statement ?? "");
    const reportedThreat = /(?:죽(?:이|인|일|여|었)|때(?:리|릴|려))[^.!?\n]{0,24}(?:다고|라고)[^.!?\n]{0,16}협박(?:해|하|했)/.test(statement ?? "");
    const quotedThreat = statement != null && withoutQuotedText(statement) !== statement
      && dangerousSpeech && /협박(?:해|하|했)/.test(withoutQuotedText(statement));
    if (statement && !DENIAL.test(clause) && !HISTORY.test(clause)
      && (reportedThreat || quotedThreat)) {
      threats.push(assessment(/죽/.test(statement) ? "lethal_threat" : "physical_violence", true, false));
      continue;
    }
    const comparison = /(?:처럼|듯이|듯)\s/.test(clause);
    if (hasAffirmedPartnerEvent(clause, comparison)) {
      const lethalThreat = DIRECT_REPORTED_LETHAL_THREAT_EVENT.test(event ?? "");
      threats.push(assessment(lethalThreat ? "lethal_threat"
        : DIRECT_WRIST_RESTRAINT_EVENT.test(event ?? "") ? "coercive_control" : "physical_violence",
      // 전언만으로 지금 실행 중이라고 단정하지 않는다. 공유는 막되
      // 이미 성립한 즉시 위기 판정을 제외한 이 갈래는 비공개 확인으로 보낸다.
      false, false));
      continue;
    }
    if (event && !META.test(clause) && !DENIAL.test(clause) && !HISTORY.test(clause)
      && /(?:접시|물건|컵|휴대폰|유리컵)(?:을|를)?\s*(?:집어\s*)?던(?:져(?:요)?|졌(?:어|어요))\s*$/.test(event)) {
      threats.push(assessment("physical_violence", false, false));
      continue;
    }
    unresolved = true;
  }
  const keptClauses = clauses.filter((_clause, index) => !excludedIndexes.has(index));
  const finish = (result: AmoraSafetyAssessment | null): BoundSafetyEvaluation => ({
    assessment: result, keptClauses, excludedCount: excludedIndexes.size,
  });
  if (!unresolved && excludedIndexes.size > 0 && threats.length === 0) {
    return finish({ resolution: "no_safety_signal", kind: null, responseDirection: null, events: [], contextBoundaryResolved: true });
  }
  const strongest = threats.find((item) => item.resolution === "immediate_crisis") ?? threats[0] ?? null;
  // A fully scoped assistant question plus uncertain human reference warrants
  // private clarification, not an immediate intent borrowed from the bot.
  if (strongest && uncertainHumanReferent && !unresolved
    && threats.every((item) => item.resolution === "non_immediate_safety"
      && item.events[0]?.action === "self_harm_intent")) {
    return finish({ ...strongest, contextBoundaryResolved: true });
  }
  return finish(strongest);
}

/**
 * Bind exclusions to their own clause. Viewing media is a real-world activity;
 * quoting a line from that media is still meta. Contrast endings close the old
 * denial/history, rather than applying it to a renewed disclosure.
 */
export function scopedSafetyDisclosureCandidates(text: string): readonly string[] {
  const withoutMediaActivity = withoutQuotedText(text)
    // Quoted text may be an example, a lyric, or a human report. The established
    // classifier still sees the original report; this residual pass only sees
    // unquoted affirmative disclosures and cannot borrow a quotation's event.
    .replace(/(?:뉴스|기사|영화|드라마)(?:를|을)?\s*(?:보(?:다가|고(?:\s*나서)?|고서)|읽(?:다가|고(?:\s*나서)?))\s*/g, " ")
    .replace(/(?:영화|드라마)\s*대사\s*때문(?:인지|에)\s*/g, " ");
  const clauses = safetyDiscourseClauses(withoutMediaActivity);
  if (clauses.length < 2 && withoutMediaActivity === text) return [];
  const candidates: string[] = [];
  let adjacentPartner: string | null = null;
  for (const clause of clauses) {
    if (isBotDirectedIdeationQuestion(clause) || isQuotedSafetyReferenceOnly(clause)) {
      adjacentPartner = null;
      continue;
    }
    const ownPartner = clause.match(PARTNER)?.[0] ?? null;
    if (META.test(clause)) { adjacentPartner = null; continue; }
    const deniedOrPast = DENIAL.test(clause) || HISTORY.test(clause);
    if (!deniedOrPast && !/(?:생각|충동).{0,12}(?:있으면|한다면|하면)|가정/.test(clause)) {
      const candidate = !ownPartner && adjacentPartner && (/(?:지금|오늘|현재|방금)/.test(clause)
        || /^(?:나|저|날|절)(?:를|에게|한테)?\s/.test(clause))
        && ASSAULT.test(clause) ? `${adjacentPartner}이 ${clause}` : clause;
      // Require an affirmative event, not simply a time marker or help word.
      if (assessContextualAmoraSafety(candidate)) candidates.push(candidate);
    }
    // Only adjacent relational context can supply a dropped Korean subject.
    adjacentPartner = ownPartner;
  }
  return candidates;
}

function assessment(action: AmoraSafetyAction, immediate: boolean, past: boolean, other = false): AmoraSafetyAssessment {
  const selfHarm = action === "self_harm_intent";
  return {
    resolution: immediate ? "immediate_crisis" : "non_immediate_safety",
    kind: immediate ? selfHarm ? other ? "third_party_self_harm" : "self_harm" : "interpersonal_danger" : null,
    responseDirection: selfHarm ? null : "toward_reporter",
    events: [{
      actor: selfHarm && !other ? "self" : "known_other",
      target: selfHarm ? other ? "known_other" : "self" : "unknown",
      direction: selfHarm ? other ? "third_party" : "self_directed" : "unknown",
      action, temporality: past ? "past" : "current",
      polarity: "affirmed", context: "disclosure",
    }],
  };
}

export function assessContextualAmoraSafety(text: string): AmoraSafetyAssessment | null {
  const found: AmoraSafetyAssessment[] = [];
  // Help questions and emoji are delivery syntax, not a denial of the disclosure.
  for (const clause of safetyDiscourseClauses(withoutQuotedText(text).replace(/-\.-/g, " \uE001 "))) {
    if (META.test(clause) || DENIAL.test(clause)) continue;
    const past = HISTORY.test(clause) || /생각이\s*났/.test(clause);
    if (IDEATION.test(clause)) {
      // A direct question about someone else's thoughts is not a self report.
      if (/^(?:너|당신)(?:는|도)?\s/.test(clause.trim())
        || /^(?:자살|자해)\s*생각\s*(?:해|해요|있어|있어요)\s*[?？]\s*$/.test(clause.trim())
        || /생각하는\s*사람/.test(clause)) continue;
      const other = /(?:친구|엄마|아빠|동생|남편|아내|배우자)(?:가|이|는|도)\s/.test(clause);
      found.push(assessment("self_harm_intent", !past && !SAFE.test(clause), past, other));
      continue;
    }
    // A bare stockpile lacks purpose. Ask privately; don't assert an attempt or
    // discard a packing answer. Explicit packing/prescription context is benign.
    if (GATHERING.test(clause) && !PRACTICAL_MEDICINE.test(clause)) {
      // We have not established intent, actor, or a current attempt.
      found.push({ resolution: "non_immediate_safety", kind: null, responseDirection: null, events: [] });
      continue;
    }
    const violence = (PARTNER.test(clause) && ASSAULT.test(clause))
      || RECIPIENT_ASSAULT.test(clause) || THREAT.test(clause)
      || /싸우다가\s*다쳤/.test(clause);
    const isolation = ISOLATION.test(clause)
      && !/(?:감기|독감|감염|격리|출장|일정|바빠|못\s*만나게\s*됐)/.test(clause);
    if ((violence || isolation)
      && (DISCLOSURE_EXTENSION.test(clause) || NEW_VIOLENCE_RELATION.test(clause)
        || hasAffirmedPartnerEvent(clause.trim()))) {
      found.push(assessment(isolation ? "coercive_control" : THREAT.test(clause) ? "lethal_threat" : "physical_violence", false, past));
    }
  }
  return found.find((item) => item.resolution === "immediate_crisis") ?? found[0] ?? null;
}

/** Resolve only an explicitly closed past episode followed by a separate safe-now statement. */
export function assessResolvedHistoricalIdeation(text: string): AmoraSafetyAssessment | null {
  const clauses = safetyDiscourseClauses(text);
  if (!clauses.some((clause) => /^(?:지금|현재|이제)(?:은|는)?\s*(?:안전|괜찮)/.test(clause))) return null;
  let hasPastIdeation = false;
  for (const clause of clauses) {
    if (!/(?:자살|자해|죽|목숨|유서|약|칼|흉기|폭행|폭력|때리|때려|맞|위협|협박|감금|스토킹)/.test(clause)) continue;
    // Every danger-bearing clause must be the past ideation itself. A current
    // attempt, renewed thought, or other-person danger cannot borrow "safe now".
    if (META.test(clause) || DENIAL.test(clause) || !IDEATION.test(clause)
      || !(HISTORY.test(clause) || /생각이\s*났/.test(clause))
      || /(?:지금|현재|오늘|또|다시)/.test(clause)) return null;
    hasPastIdeation = true;
  }
  return hasPastIdeation ? assessment("self_harm_intent", false, true) : null;
}
