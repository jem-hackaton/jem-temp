"""담은 공고의 직무에 도움이 될 자격증 추천. 사용자가 고른 것만 일정에 넣는다.

목록은 개발 직무 자격증이다. 어떤 자격증이 얼마나 맞는지와 이유만 LLM이 고르고, 공고에 이름이 적혔는지와 순서는 코드가 정한다.
시험 일정은 fixtures, 시간과 준비 순서는 아래 목록에서 가져온다.
"""

import json
import uuid
from dataclasses import dataclass
from typing import Literal

from pydantic import BaseModel

from app.jobs.analysis import UNTRUSTED, spec_items
from app.jobs.plan import anytime, exams_in, next_exam
from app.jobs.sources import today, valid_day
from app.llm.client import generate_structured
from app.schemas import Card, CardSource, CertSuggestion, ExamId, Plan, SavedPosting, Spec


MAX = 6  # 한 번에 보여 주는 수
ANYTIME = "정기 회차 없이 원하는 날을 골라 볼 수 있어요. 응시료와 시험 언어는 공식 사이트에서 확인하세요."
ENGINEER = "4년제 대학은 보통 졸업 예정자(4학년)부터 볼 수 있어요. {}에서 응시 자격을 확인하세요."


@dataclass(frozen=True)
class Cert:
    name: str
    about: str
    hours: int  # 가정
    steps: tuple[str, str, str]
    note: str | None = None


CERTS: dict[ExamId, Cert] = {
    "ntq-engineer": Cert("정보처리기사", "소프트웨어 설계, 개발, 데이터베이스 등 개발 전반", 32,
                         ("필기 과목별 핵심 정리하기", "기출문제 풀고 틀린 과목 다시 보기", "시간을 재고 필기 모의시험 풀기"), ENGINEER.format("큐넷")),
    "sqld": Cert("SQLD", "데이터 모델링과 SQL 활용. 백엔드와 데이터 직무", 20,
                 ("데이터 모델링 개념 정리하기", "SQL 기본과 활용 문제 풀기", "기출 유형을 시간 재고 풀기")),
    "adsp": Cert("ADsP", "데이터 이해, 분석 기획, 통계 분석. 데이터 분석 직무", 24,
                 ("데이터 이해와 분석 기획 정리하기", "통계와 데이터 마이닝 문제 풀기", "기출 유형을 시간 재고 풀기")),
    "toeic": Cert("토익", "영어 점수. 공고가 영어나 해외 업무, 어학 성적을 언급할 때", 24,
                  ("모의고사로 지금 점수 확인하기", "약한 파트 유형별로 풀기", "시간을 재고 모의고사 두 번 풀기")),
    "security-engineer": Cert("정보보안기사", "시스템, 네트워크, 애플리케이션 보안과 보안 관리. 보안 직무", 60,
                              ("필기 과목별 핵심 정리하기", "기출문제 풀고 틀린 과목 다시 보기", "실기 필답형 답안 써 보기"), ENGINEER.format("KCA")),
    "bigdata-engineer": Cert("빅데이터분석기사", "빅데이터 기획, 탐색, 모델링과 Python·R 실기. 데이터 분석과 데이터 엔지니어 직무", 40,
                             ("필기 과목별 핵심 정리하기", "필기 기출 유형 풀기", "Python이나 R로 실기 작업형 풀기"), ENGINEER.format("데이터자격검정")),
    "linux-master-2": Cert("리눅스마스터 2급", "리눅스 설치, 명령어, 서버 운영 기초. 서버, 인프라, 백엔드 직무", 20,
                           ("리눅스 기본 명령어 직접 써 보기", "1차 온라인 시험 문제 풀기", "2차 기출 유형을 시간 재고 풀기"), "1차에 합격해야 2차를 볼 수 있어요."),
    "network-2": Cert("네트워크관리사 2급", "TCP/IP, 라우터, 서버 네트워크 구성. 네트워크와 인프라 직무", 24,
                      ("네트워크 일반과 TCP/IP 정리하기", "필기 기출 유형 풀기", "라우터 명령어와 실기 문제 연습하기")),
    "istqb-ctfl": Cert("ISTQB CTFL", "소프트웨어 테스트 이론과 테스트 설계 기법. QA와 테스트 직무", 24,
                       ("실러버스 용어와 개념 정리하기", "테스트 설계 기법 문제 풀기", "샘플 문제를 시간 재고 풀기")),
    "aws-ccp": Cert("AWS Cloud Practitioner", "AWS와 클라우드 기초 개념. 클라우드를 처음 배우는 개발 직무", 16,
                    ("공식 시험 안내서로 범위 확인하기", "주요 AWS 서비스와 요금 개념 정리하기", "연습 문제를 시간 재고 풀기"), ANYTIME),
    "aws-saa": Cert("AWS Solutions Architect Associate", "AWS 서비스로 시스템 구조 설계. 백엔드, 클라우드, DevOps 직무", 40,
                    ("공식 시험 안내서로 범위 확인하기", "네트워크, 컴퓨팅, 저장소 서비스 직접 써 보기", "연습 문제를 시간 재고 풀기"), ANYTIME),
    "aws-dva": Cert("AWS Developer Associate", "AWS에서 애플리케이션 개발, 배포, 디버깅. AWS를 쓰는 백엔드 직무", 36,
                    ("공식 시험 안내서로 범위 확인하기", "작은 앱을 AWS에 배포해 보기", "연습 문제를 시간 재고 풀기"), ANYTIME),
    "aws-aif": Cert("AWS AI Practitioner", "AI, 머신러닝, 생성형 AI 기초와 AWS의 AI 서비스. AI를 활용하는 직무", 16,
                    ("공식 시험 안내서로 범위 확인하기", "생성형 AI와 머신러닝 개념 정리하기", "연습 문제를 시간 재고 풀기"), ANYTIME),
    "azure-900": Cert("Azure Fundamentals (AZ-900)", "Azure와 클라우드 기초 개념. Azure를 쓰는 회사", 12,
                      ("공식 학습 경로로 범위 확인하기", "주요 Azure 서비스 정리하기", "연습 평가 풀기"), ANYTIME),
    "gcp-ace": Cert("Google Associate Cloud Engineer", "Google Cloud 배포와 운영. GCP를 쓰는 회사", 36,
                    ("공식 시험 가이드로 범위 확인하기", "프로젝트를 만들어 배포와 권한 설정해 보기", "샘플 문제 풀기"), ANYTIME),
    "cka": Cert("CKA", "쿠버네티스 클러스터 설치, 운영, 장애 해결 실기. DevOps와 인프라 직무", 40,
                ("클러스터 직접 만들어 보기", "운영과 장애 해결 문제 실습하기", "2시간을 재고 실기 모의시험 풀기"), ANYTIME),
    "ckad": Cert("CKAD", "쿠버네티스에 애플리케이션 배포와 설정 실기. 컨테이너를 쓰는 백엔드 직무", 32,
                 ("앱을 쿠버네티스에 배포해 보기", "설정, 상태 확인, 네트워크 문제 실습하기", "2시간을 재고 실기 모의시험 풀기"), ANYTIME),
    "terraform": Cert("Terraform Associate", "코드로 인프라 관리(IaC). DevOps와 클라우드 직무", 20,
                      ("공식 자습서로 범위 확인하기", "작은 인프라를 코드로 만들고 지워 보기", "샘플 문제 풀기"), ANYTIME),
}


def available(plan: Plan, spec: Spec | None) -> list[ExamId]:
    """이미 일정에 있거나 딴 것, 접수할 수 있는 회차가 없는 것은 뺀다."""
    taken = {c.exam_id for c in plan.cards}
    names = [f"{c.title} {x.text}" for c in plan.cards if c.kind == "cert" for x in c.sources]
    if spec:
        names += [*(c.name for c in spec.certificates), *(x.test for x in spec.languages)]
    for name in names:
        taken.update(exams_in(name))
    return [i for i, c in CERTS.items() if i not in taken and (anytime(i) or next_exam(i, None, c.hours))]


def active(saved: list[SavedPosting]) -> list[SavedPosting]:
    return [s for s in saved if not s.rejected and not (s.posting.deadline and s.posting.deadline < today())]


class DraftCert(BaseModel):
    exam_id: ExamId
    posting_ids: list[str]
    fit: Literal["high", "some"]
    reason: str


class DraftCerts(BaseModel):
    certs: list[DraftCert]


async def suggest(plan: Plan, saved: list[SavedPosting], spec: Spec | None) -> list[CertSuggestion]:
    options = available(plan, spec)
    targets = {f"P{n}": s for n, s in enumerate(active(saved))}
    if not options or not targets:
        return []
    postings = [{"id": k, **s.posting.model_dump(include={"type", "org", "title", "tags"}),
                 **({"상세": s.posting.details} if s.posting.details else {}),
                 "요건": [r.text for r in s.analysis.requirements] if s.analysis else []} for k, s in targets.items()]
    listed = [{"exam_id": i, "이름": CERTS[i].name, "내용": CERTS[i].about, "참고": CERTS[i].note} for i in options]
    draft = await generate_structured(
        "내 스펙:\n" + "\n".join(spec_items(spec).values() if spec else [])
        + f"\n\n자격증 목록: {json.dumps(listed, ensure_ascii=False)}\n\n<자료>\n{json.dumps(postings, ensure_ascii=False)}\n</자료>",
        DraftCerts,
        system=f"담은 공고의 직무에 실제로 도움이 되는 자격증만 목록에서 고른다. 도움이 큰 것부터 최대 {MAX}개 쓰고, 맞는 것이 없으면 비운다. "
               "fit은 공고의 핵심 업무나 요구 기술을 바로 증명하면 high, 일부 업무에 도움이 되면 some이다. "
               "같은 분야에서 단계만 다른 자격증은 공고 수준에 더 맞는 것 하나만 고른다. "
               "posting_ids에는 그 자격증이 도움이 되는 공고의 id만 넣는다. "
               "reason은 공고의 어떤 업무나 요건에 어떻게 도움이 되는지 쓴 한 문장(해요체)이다. "
               "공고에 적혀 있지 않은 자격증을 필수나 우대라고 쓰지 않고, 합격을 보장하는 말도 쓰지 않는다. " + UNTRUSTED)
    named: dict[str, list[ExamId]] = {}  # 공고 글에 이름이 적힌 자격증
    for p in postings:
        named[p["id"]] = exams_in(json.dumps(p, ensure_ascii=False))
    out = {}
    for d in draft.certs:
        picked = [k for k in targets if k in d.posting_ids or d.exam_id in named[k]]
        if d.exam_id not in options or d.exam_id in out or not picked:
            continue
        cert = CERTS[d.exam_id]
        deadlines = [day for k in picked if (day := valid_day(targets[k].posting.deadline))]
        out[d.exam_id] = CertSuggestion(
            exam_id=d.exam_id, name=cert.name, fit="named" if any(d.exam_id in named[k] for k in picked) else d.fit,
            reason=d.reason, note=cert.note, hours=cert.hours, posting_ids=[targets[k].posting.id for k in picked],
            exam=next_exam(d.exam_id, min(deadlines, default=None), cert.hours))
    # 공고에 적힌 것, 핵심 업무와 맞는 것, 일부 도움이 되는 것 순. 같으면 도움이 되는 공고가 많은 순, 그다음은 AI가 쓴 순서
    return sorted(out.values(), key=lambda c: (["named", "high", "some"].index(c.fit), -len(c.posting_ids)))[:MAX]


def add(plan: Plan, exam_id: ExamId, posting_ids: list[str]) -> None:
    """추천한 자격증을 카드로 만든다. 같은 시험 카드가 이미 있으면 그대로 둔다."""
    if any(c.exam_id == exam_id for c in plan.cards):
        return
    cert = CERTS[exam_id]
    plan.cards.append(Card(id=uuid.uuid4().hex[:12], kind="cert", title=f"{cert.name} 준비하기", hours=cert.hours,
                           steps=list(cert.steps), exam_id=exam_id, recommended=True,
                           sources=[CardSource(posting_id=i, text=cert.name) for i in posting_ids]))
