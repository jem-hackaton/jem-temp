"""포트폴리오 PDF에서 글자를 뽑는다. 뽑은 글자는 스펙에 저장해 LLM의 근거로 쓴다."""

import io
import logging
import re

from pypdf import PdfReader

log = logging.getLogger(__name__)
MAX_BYTES = 10 * 1024 * 1024
MAX_CHARS = 8000  # LLM을 부를 때마다 함께 보내므로 앞부분만 쓴다
MAX_PAGES = 50
EMAIL = re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+")
PHONE = re.compile(r"(?<!\d)(?:\+82[\s.-]?\(?0?\)?|0)1\d[\s.-]?\d{3,4}[\s.-]?\d{4}(?!\d)|(?<!\d)0\d{1,2}[\s.-]\d{3,4}[\s.-]\d{4}(?!\d)")


def clean(text: str) -> str:
    """연락처를 가리고, DB에 넣을 수 없는 글자와 빈 줄을 없앤다."""
    text = re.sub(r"[\x00-\x08\x0b-\x1f\x7f\ud800-\udfff]", " ", text)
    text = PHONE.sub("(전화번호)", EMAIL.sub("(이메일)", text))
    return "\n".join(filter(None, (" ".join(line.split()) for line in text.split("\n"))))[:MAX_CHARS]


def extract_text(data: bytes) -> str:
    """그림뿐이거나 암호가 걸렸거나 깨진 PDF면 빈 글을 돌려준다."""
    text = ""
    try:
        for page in PdfReader(io.BytesIO(data)).pages[:MAX_PAGES]:
            text += page.extract_text() + "\n"
            if len(text) > MAX_CHARS * 2:
                break
    except Exception:  # 올린 파일은 무엇이든 될 수 있다
        log.warning("PDF를 끝까지 읽지 못함", exc_info=True)
    return clean(text)


def chunks(text: str, size: int = 200) -> list[str]:
    """근거로 보여 주기 좋은 길이로 줄을 묶는다."""
    out: list[str] = []
    for line in text.split("\n"):
        if out and len(out[-1]) + len(line) < size:
            out[-1] += " " + line
        elif line:
            out.append(line)
    return out
