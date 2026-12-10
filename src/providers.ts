// 각 SDK는 실제로 쓸 때만 불러와 첫 화면을 가볍게 유지합니다.
import type Anthropic from "@anthropic-ai/sdk";

export type ProviderId = "claude" | "openai" | "gemini";

export interface ModelOption {
  id: string;
  label: string;
}

export interface ProviderInfo {
  id: ProviderId;
  name: string;
  keyHint: string;
  models: ModelOption[];
}

// 2026-12-10 기준 각 서비스의 최신 모델. 첫 번째가 기본값입니다.
export const PROVIDERS: Record<ProviderId, ProviderInfo> = {
  claude: {
    id: "claude",
    name: "Claude",
    keyHint: "sk-ant-...",
    models: [
      { id: "claude-opus-5-5", label: "Claude Opus 5.5 (기본)" },
      { id: "claude-sonnet-5-5", label: "Claude Sonnet 5.5" },
      { id: "claude-haiku-5-5", label: "Claude Haiku 5.5" },
      { id: "claude-fable-5-2", label: "Claude Fable 5.2 (최고 성능)" },
    ],
  },
  openai: {
    id: "openai",
    name: "ChatGPT",
    keyHint: "sk-...",
    models: [
      { id: "gpt-6.2-astra", label: "GPT-6.2 Astra (기본)" },
      { id: "gpt-6.2-sol", label: "GPT-6.2 Sol" },
      { id: "gpt-6-luna", label: "GPT-6 Luna (저렴)" },
    ],
  },
  gemini: {
    id: "gemini",
    name: "Gemini",
    keyHint: "AIza...",
    models: [{ id: "gemini-4-argon", label: "Gemini 4 Argon (기본)" }],
  },
};

export interface Turn {
  role: "user" | "assistant";
  text: string;
}

export interface ChatRequest {
  apiKey: string;
  model: string;
  history: Turn[]; // 이번 질문까지 포함한 전체 대화
  signal: AbortSignal;
  onText: (delta: string) => void;
  // Gemini는 서버에 대화 상태를 두므로 직전 interaction id를 주고받습니다.
  previousId?: string;
}

export interface ChatResult {
  responseId?: string;
}

const SYSTEM = "You are one of several AI assistants shown side by side. Answer in the user's language, clearly and concisely.";

async function chatClaude(req: ChatRequest): Promise<ChatResult> {
  const { default: Anthropic } = await import("@anthropic-ai/sdk");
  const client = new Anthropic({ apiKey: req.apiKey, dangerouslyAllowBrowser: true });
  const messages: Anthropic.Beta.BetaMessageParam[] = req.history.map((t) => ({ role: t.role, content: t.text }));
  const usesFallback = ["claude-opus-5-5", "claude-sonnet-5-5", "claude-fable-5-2"].includes(req.model);
  const stream = client.beta.messages.stream(
    {
      model: req.model,
      max_tokens: 64000,
      system: SYSTEM,
      thinking: { type: "adaptive" },
      output_config: { effort: "medium" },
      messages,
      // 안전 분류기가 거절하면 서버가 다른 모델로 이어서 답하도록 합니다.
      ...(usesFallback ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {}),
    },
    { signal: req.signal },
  );
  stream.on("text", (delta) => req.onText(delta));
  const final = await stream.finalMessage();
  if (final.stop_reason === "refusal") {
    req.onText("\n\n[Claude가 이 요청에 답하지 않았습니다.]");
  }
  return { responseId: final.id };
}

async function chatOpenAI(req: ChatRequest): Promise<ChatResult> {
  const { default: OpenAI } = await import("openai");
  const client = new OpenAI({ apiKey: req.apiKey, dangerouslyAllowBrowser: true });
  const stream = await client.responses.create(
    {
      model: req.model,
      instructions: SYSTEM,
      input: req.history.map((t) => ({ role: t.role, content: t.text })),
      stream: true,
      store: false,
    },
    { signal: req.signal },
  );
  let id: string | undefined;
  for await (const event of stream) {
    if (event.type === "response.output_text.delta") req.onText(event.delta);
    else if (event.type === "response.completed") id = event.response.id;
    else if (event.type === "error") throw new Error(event.message);
  }
  return { responseId: id };
}

async function chatGemini(req: ChatRequest): Promise<ChatResult> {
  const { GoogleGenAI } = await import("@google/genai");
  const ai = new GoogleGenAI({ apiKey: req.apiKey });
  const last = req.history[req.history.length - 1];
  const stream = await ai.interactions.create(
    {
      model: req.model,
      system_instruction: SYSTEM,
      input: last.text,
      previous_interaction_id: req.previousId,
      stream: true,
    },
    { fetchOptions: { signal: req.signal } },
  );
  let id: string | undefined;
  for await (const event of stream) {
    if (event.event_type === "interaction.created") id = event.interaction.id;
    else if (event.event_type === "step.delta" && event.delta.type === "text") req.onText(event.delta.text);
    else if (event.event_type === "error") throw new Error(JSON.stringify(event));
  }
  return { responseId: id };
}

export function chat(provider: ProviderId, req: ChatRequest): Promise<ChatResult> {
  switch (provider) {
    case "claude":
      return chatClaude(req);
    case "openai":
      return chatOpenAI(req);
    case "gemini":
      return chatGemini(req);
  }
}
