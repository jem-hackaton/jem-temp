# 0008. LLM 제공사를 LLM_PROVIDER로 고르고, 기본은 OpenAI로 한다

- 상태: 승인
- 날짜: 2026-12-23

## 배경

실제 API 스모크 테스트를 돌리려고 보니 팀이 가진 키는 OpenAI 키(`OPENAI_API_KEY`, 모델 `gpt-6-luna`)뿐이었다. 백엔드는 Anthropic SDK(`claude-opus-5-5`)에만 맞춰져 있었다(0001). Claude를 다시 쓸 수도 있어서 한쪽을 지우지 않고 둘 다 남기기로 했다.

## 결정

- `LLM_PROVIDER` 환경 변수로 `openai`(기본) 또는 `anthropic`을 고른다.
- 제공사별 차이는 `backend/app/llm/providers.py`의 어댑터 두 개에 모은다. `loop.py`는 대화 기록 항목, 텍스트 조각, `Turn`(멈춘 이유, 도구 호출, 기록에 덧붙일 항목)만 다룬다. SSE 계약, 승인 흐름, 데모 모드, `text_reset`은 그대로다.
- OpenAI는 Responses API를 쓴다.
  - 대화 기록은 우리 서버 세션에 두고 매번 전체를 보낸다. `previous_response_id`는 쓰지 않고, `store=False`로 둔다. 추론 항목을 다시 보낼 수 있게 `include=["reasoning.encrypted_content"]`를 붙인다.
  - 도구는 `strict` 함수 도구로 보낸다. 스키마는 `openai.pydantic_function_tool`로 Pydantic 모델에서 만든다.
  - 추론 강도(`reasoning`)는 보내지 않는다. 모델 기본값을 쓴다.
  - 스트림은 `responses.create(stream=True)`로 받는다. `responses.stream()` 도우미가 붙이는 `parsed_arguments`를 다시 보내면 400이 나기 때문이다.
- `generate_structured`는 OpenAI이면 `responses.parse(text_format=...)`, Anthropic이면 `messages.parse(output_format=...)`를 쓴다.
- 테스트는 `fake_claude`와 `fake_openai`로 두 경로를 모두 확인한다. E2E 녹화본은 제공사와 무관하다.

## 결과

- 얻는 것: 가진 키로 바로 실제 시연을 할 수 있다(스모크 테스트 3항목 통과). 키나 크레딧 사정이 바뀌면 환경 변수 하나로 제공사를 바꾼다.
- 감수하는 것: 어댑터 두 개를 같이 유지해야 한다. 한 세션 안에서 제공사를 바꾸면 기록 형식이 달라서 이어갈 수 없다(서버 재시작 전제). Claude 전용 기능(fallbacks, effort)은 OpenAI 경로에 없다. 녹화본(`demo_cache`)은 녹화할 때 쓴 제공사의 답변이다.
