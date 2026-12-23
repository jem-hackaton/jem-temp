"""이력서·자소서 도우미: 초안, 평가, 개선.

글은 LLM이 쓰지만, 문장마다 근거로 든 스펙 항목이 실제로 있는지는 코드가 확인한다.
평가는 글을 쓴 호출과 분리해서, 개선한 글인지 모른 채 같은 기준으로 채점한다.
"""

import json
import re
import uuid

from pydantic import BaseModel

from app.jobs.analysis import UNTRUSTED, spec_items
from app.llm.client import generate_structured
from app.schemas import (Criterion, Documents, EssayQuestion, Evaluation, Evidence, Plan, SavedPosting, Spec,
                         Version)

CRITERIA = ["직무 적합도", "구체성", "공고 키워드 반영", "문장 완성도"]
MEMO = "M"
FACTS = ("[S1] 같은 번호가 붙은 사실과 [M] 메모에 있는 내용만 쓴다. 적혀 있지 않은 경험, 역할, 기술, 숫자, 감정을 지어내지 않는다. "
         "공고에서 요구하지만 사실에 없는 기술은 가졌다고 쓰지 않는다. ")


def questions_of(docs: Documents) -> list[EssayQuestion]:
    """직접 추가한 문항. 문항을 자동으로 채우던 때 쓴 답이 있으면 그 문항도 넣는다."""
    known = {q.text for q in docs.questions}
    return docs.questions + [EssayQuestion(id=uuid.uuid5(uuid.NAMESPACE_URL, t).hex[:12], text=t)
                             for t in docs.essays if t not in known]


def similar_questions(plan: Plan, posting_id: str, question: str) -> list[tuple[str, str]]:
    """준비 일정에서 같은 카드로 묶인 다른 공고의 문항 (공고 id, 문항)."""
    for c in plan.cards:
        if c.kind == "essay" and any((s.posting_id, s.text) == (posting_id, question) for s in c.sources):
            return [(s.posting_id, s.text) for s in c.sources if s.posting_id != posting_id]
    return []


def posting_text(saved: SavedPosting) -> str:
    posting = saved.posting.model_dump(include={"type", "org", "title", "tags", "details"})
    if saved.analysis:
        posting["요건"] = [r.text for r in saved.analysis.requirements]
    return f"<자료>\n{json.dumps(posting, ensure_ascii=False)}\n{saved.source_text or ''}\n</자료>"


def _facts(spec: Spec, note: str) -> dict[str, str]:
    return spec_items(spec) | ({MEMO: f"내 메모: {note}"} if note.strip() else {})


# ---------- 쓰기 ----------

class DraftSentence(BaseModel):
    text: str
    evidence_ids: list[str]
    line_break: bool


class DraftText(BaseModel):
    sentences: list[DraftSentence]


def _numbers(text: str) -> set[str]:
    return {n.replace(",", "") for n in re.findall(r"\d[\d,]*(?:\.\d+)?", text)}


def build(draft: DraftText, facts: dict[str, str]) -> Version:
    text, evidence = "", []
    for s in draft.sentences:
        sentence = re.sub(r"\s*\[[SM]\d*\]", "", s.text).strip()
        if not sentence:
            continue
        sources = [facts[i] for i in dict.fromkeys(s.evidence_ids) if i in facts]
        # 근거에 없는 숫자가 있으면 지어냈을 수 있으므로 근거 있는 문장으로 치지 않는다
        if not _numbers(sentence) <= _numbers(" ".join(sources)):
            sources = []
        if not re.fullmatch(r"\[.+\]", sentence):  # 이력서의 부분 제목
            evidence.append(Evidence(sentence=sentence, sources=sources))
        text += sentence + ("\n" if s.line_break else " ")
    return Version(text=text.strip(), evidence=evidence)


OUTPUT = ("결과는 문장(이력서는 한 줄)마다 나눠 순서대로 쓴다. evidence_ids에는 그 문장의 사실이 나온 번호를 모두 넣는다. "
          "회사에 대한 말이나 다짐처럼 내 사실이 아닌 문장은 비워 둔다. 본문에 번호를 쓰지 않는다. "
          "line_break는 그 문장 뒤에서 줄을 바꿀 때 true다. ")
ESSAY = ("자기소개서 문항의 답을 쓴다. 첫 문장에 결론을 쓰고, 상황, 내가 한 행동, 결과 순서로 한 가지 경험에 집중한다. "
         "문체는 '~했습니다'로 통일하고 뻔한 표현(어릴 때부터, 열정적인, 귀사)을 피한다. 최대 글자 수(없으면 문항에 적힌 글자 수)가 있으면 "
         "공백을 포함해 그 70~95%를 목표로 하고 절대 넘기지 않는다. 없으면 400~600자로 쓴다. 사실을 나열하지 말고 왜 그렇게 했는지, 그 경험이 공고의 어떤 업무로 "
         "이어지는지, 입사 후 무엇을 하고 싶은지로 살을 붙인다. 이런 생각과 다짐 문장은 사실이 아니므로 evidence_ids를 비우고, "
         "하지 않은 행동이나 결과를 넣지 않는다. 같은 말을 반복해 늘리지 않는다. ")
RESUME = ("공고에 맞춘 한국어 이력서를 쓴다. 순서는 한 줄 소개, 기술, 프로젝트, 활동과 수상, 자격증과 어학이고, 사실이 없는 부분은 뺀다. "
          "부분 제목은 '[기술]'처럼 대괄호로 한 줄을 쓴다. 프로젝트는 공고와 관련이 큰 것부터 쓰고, 성과는 '- '로 시작하는 한 줄에 "
          "'한 일, 방법, 숫자로 된 결과' 순서로 쓴다. 공고 키워드 중 사실에 있는 것은 공고의 표현을 쓴다. 모든 줄의 line_break는 true다. ")


async def write(saved: SavedPosting, spec: Spec, question: str | None, note: str, limit: int | None = None,
                reuse: str | None = None, current: Version | None = None) -> Version:
    """초안을 쓴다. reuse가 있으면 그 답을 이 공고에 맞게 바꾸고, current가 있으면 평가를 반영해 고친다."""
    facts = _facts(spec, note)
    prompt = "내 사실:\n" + "\n".join(f"[{k}] {v}" for k, v in facts.items()) + "\n\n" + posting_text(saved)
    if question:
        prompt += f"\n\n문항: {question}" + (f"\n최대 글자 수: {limit}자" if limit else "")
    task = ""
    if current:
        prompt += f"\n\n지금 글:\n{current.text}"
        if current.evaluation:
            prompt += "\n\n고칠 점:\n" + "\n".join(f"- {c.name}: {c.suggestion}" for c in current.evaluation.criteria)
        task = ("지금 글을 고칠 점에 맞게 고친다. 지금 글은 지원자가 직접 고친 것이므로 그 안의 사실은 유지한다. "
                "메모에 아직 글에 없는 사실이 있으면 반드시 넣는다. 고칠 점이 새 사실을 요구하는데 사실이 없으면 그 부분은 건너뛴다. ")
    elif reuse:
        prompt += f"\n\n비슷한 문항에 이미 쓴 답:\n{reuse}"
        task = "이미 쓴 답의 경험을 그대로 살리고, 이 문항과 이 공고에 맞게 강조점과 표현만 바꾼다. 다른 회사 이름은 남기지 않는다. "
    system = (ESSAY if question else RESUME) + task + FACTS + OUTPUT + UNTRUSTED
    version = build(await generate_structured(prompt, DraftText, system=system), facts)
    if limit and len(version.text) > limit:
        prompt += (f"\n\n방금 쓴 글({len(version.text)}자):\n{version.text}\n\n최대 {limit}자를 넘었다. "
                   f"핵심 경험과 결과는 남기고 덜 중요한 문장을 빼서 {limit * 9 // 10}자 안팎으로 줄인다.")
        shorter = build(await generate_structured(prompt, DraftText, system=system), facts)
        version = min(version, shorter, key=lambda v: len(v.text))
    return version


# ---------- 평가 ----------

class DraftCriterion(BaseModel):
    score: int
    reason: str
    suggestion: str


class DraftEvaluation(BaseModel):
    job_fit: DraftCriterion
    specificity: DraftCriterion
    keywords: DraftCriterion
    writing: DraftCriterion
    questions: list[str]


async def evaluate(saved: SavedPosting, question: str | None, text: str) -> Evaluation:
    kind = "자기소개서 답" if question else "이력서(자기소개서 문항에 답하는지는 보지 않는다)"
    draft = await generate_structured(
        posting_text(saved) + (f"\n\n문항: {question}" if question else "") + f"\n\n<자료>\n{text}\n</자료>", DraftEvaluation,
        system=f"채용 담당자로서 {kind}을 채점한다. 네 항목을 각각 0~25점으로 매긴다. "
               "job_fit: 공고의 직무와 맞는 경험인가. specificity: 상황, 행동, 결과가 숫자나 고유명사로 구체적인가. "
               "keywords: 공고의 핵심 기술과 요구 역량이 자연스럽게 드러나는가. writing: 구조, 문장, 맞춤법, 문항에 답했는지. "
               "기준은 22점 이상 바로 제출해도 됨, 16~21 조금 고치면 됨, 10~15 크게 고쳐야 함, 9 이하 거의 없음이다. "
               "후하게 주지 않는다. reason은 글의 표현을 짚은 한 문장, suggestion은 바로 고칠 수 있는 구체적인 한 문장이다(둘 다 해요체). "
               "지원자에게 없는 경험을 있는 것처럼 쓰라고 하지 않는다. "
               "questions에는 지원자가 답하면 이 글이 가장 좋아질 질문 2~3개를 쓴다. 글에 나온 경험에서 빠진 사실(이유, 방법, 결과 수치)을 "
               "'메뉴 조회가 느렸던 원인은 무엇이었나요?'처럼 짧고 구체적으로 묻는다. " + UNTRUSTED)
    criteria = [Criterion(name=name, score=min(max(c.score, 0), 25), reason=c.reason, suggestion=c.suggestion)
                for name, c in zip(CRITERIA, (draft.job_fit, draft.specificity, draft.keywords, draft.writing))]
    return Evaluation(score=sum(c.score for c in criteria), criteria=criteria, questions=draft.questions[:3])
