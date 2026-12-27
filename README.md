# AI 3분할 화면

여러 AI(Claude · ChatGPT · Gemini)를 한 화면에 3칸으로 나란히 띄워 쓰는 웹앱입니다.

## 기능

- **3칸 화면**: 칸마다 AI 회사와 모델을 고를 수 있습니다. 선택은 브라우저에 저장됩니다.
- **동시에 묻기**: 같은 질문을 세 AI에 한 번에 보내고 답을 나란히 비교합니다.
- **이어서 작업**: 1번 칸의 답을 2번 칸이 검토·보완하고, 그 결과를 3번 칸이 다시 다듬습니다.
- 실시간 스트리밍 답변, 멈추기 버튼, 칸별 "새 대화".
- API 키는 이 브라우저(localStorage)에만 저장되고 각 회사 API로 직접 전송됩니다. 별도 서버가 없습니다.

## 기본 모델 (2026-12-28 기준 최신)

| 칸 | 서비스 | 기본 모델 | 함께 고를 수 있는 모델 |
|---|---|---|---|
| 1 | Claude (Anthropic) | `claude-opus-5-6` | `claude-sonnet-5-6`, `claude-haiku-5-5`, `claude-fable-5-2` |
| 2 | ChatGPT (OpenAI) | `gpt-6.3-astra` | `gpt-6.2-sol`, `gpt-6-luna` |
| 3 | Gemini (Google) | `gemini-3.8-flash` | `gemini-4-argon` (결제가 연결된 키 필요) |

모델 목록은 `src/providers.ts`의 `PROVIDERS`에서 바꿀 수 있습니다.

## 실행

### 가장 쉬운 방법: 파일 하나로 열기

```bash
npm install
npm run build:file   # dist-file/ai-3split.html 생성
```

만들어진 `ai-3split.html`을 더블클릭하면 브라우저에서 바로 열립니다. 이 파일만 따로 옮겨 써도 됩니다.

> 저장소의 `index.html`을 그냥 열면 아무것도 동작하지 않습니다. 반드시 위처럼 만든 파일이나 개발 서버로 여세요.

### 개발 서버

```bash
npm install
npm run dev      # 개발 서버 (http://localhost:5173)
npm run build    # dist/ 에 정적 파일 생성 → GitHub Pages 등에 그대로 올리면 됩니다
```

처음 열면 API 키 입력 창이 뜹니다. 쓰려는 서비스의 키만 넣어도 됩니다.

- Claude: https://platform.claude.com 에서 API 키 발급
- OpenAI: https://platform.openai.com 에서 API 키 발급
- Gemini: https://aistudio.google.com 에서 API 키 발급

> 키를 브라우저에 두는 방식이라 개인용으로 쓰세요. 여러 사람에게 공개 배포하려면 키를 서버에 두는 구조로 바꾸는 것이 안전합니다.

## 사용 기술

Vite 8.4.6 · TypeScript 7.1.2 · `@anthropic-ai/sdk` 1.25.0 · `openai` 7.82.1 (Responses API) · `@google/genai` 3.12.0 (Interactions API)
