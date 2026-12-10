import "./style.css";
import { PROVIDERS, chat, type ProviderId, type Turn } from "./providers";

type Mode = "parallel" | "chain";

interface Pane {
  index: number;
  provider: ProviderId;
  model: string;
  history: Turn[];
  previousId?: string; // Gemini 대화 이어가기용
  body: HTMLElement;
  status: HTMLElement;
}

const KEY_STORE = "ai3split.keys";
const PANE_STORE = "ai3split.panes";
const DEFAULT_PROVIDERS: ProviderId[] = ["claude", "openai", "gemini"];

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

function loadKeys(): Record<ProviderId, string> {
  try {
    return { claude: "", openai: "", gemini: "", ...JSON.parse(localStorage.getItem(KEY_STORE) ?? "{}") };
  } catch {
    return { claude: "", openai: "", gemini: "" };
  }
}

function loadPaneChoices(): { provider: ProviderId; model: string }[] {
  try {
    const saved = JSON.parse(localStorage.getItem(PANE_STORE) ?? "[]");
    if (Array.isArray(saved) && saved.length === 3) {
      return saved.map((s, i) => {
        const provider: ProviderId = s.provider in PROVIDERS ? s.provider : DEFAULT_PROVIDERS[i];
        const models = PROVIDERS[provider].models;
        const model = models.some((m) => m.id === s.model) ? s.model : models[0].id;
        return { provider, model };
      });
    }
  } catch {
    /* 저장값이 깨졌으면 기본값 사용 */
  }
  return DEFAULT_PROVIDERS.map((p) => ({ provider: p, model: PROVIDERS[p].models[0].id }));
}

let keys = loadKeys();
const panes: Pane[] = [];
let controller: AbortController | null = null;

function savePaneChoices() {
  localStorage.setItem(PANE_STORE, JSON.stringify(panes.map((p) => ({ provider: p.provider, model: p.model }))));
}

function addMessage(pane: Pane, kind: "user" | "assistant" | "error", text: string): HTMLElement {
  const el = document.createElement("div");
  el.className = `msg ${kind}`;
  el.textContent = text;
  pane.body.appendChild(el);
  pane.body.scrollTop = pane.body.scrollHeight;
  return el;
}

function resetPane(pane: Pane) {
  pane.history = [];
  pane.previousId = undefined;
  pane.body.replaceChildren();
  pane.status.textContent = "";
}

function buildPane(index: number, choice: { provider: ProviderId; model: string }): Pane {
  const root = document.createElement("section");
  root.className = "pane";

  const head = document.createElement("div");
  head.className = "pane-head";
  const num = document.createElement("span");
  num.className = "num";
  num.textContent = String(index + 1);

  const providerSel = document.createElement("select");
  for (const p of Object.values(PROVIDERS)) providerSel.add(new Option(p.name, p.id));
  const modelSel = document.createElement("select");
  const clearBtn = document.createElement("button");
  clearBtn.type = "button";
  clearBtn.textContent = "새 대화";
  const status = document.createElement("span");
  status.className = "status";

  head.append(num, providerSel, modelSel, clearBtn, status);
  const body = document.createElement("div");
  body.className = "pane-body";
  root.append(head, body);
  $("panes").appendChild(root);

  const pane: Pane = { index, provider: choice.provider, model: choice.model, history: [], body, status };

  const fillModels = () => {
    modelSel.replaceChildren();
    for (const m of PROVIDERS[pane.provider].models) modelSel.add(new Option(m.label, m.id));
    modelSel.value = pane.model;
  };
  providerSel.value = pane.provider;
  fillModels();

  providerSel.addEventListener("change", () => {
    pane.provider = providerSel.value as ProviderId;
    pane.model = PROVIDERS[pane.provider].models[0].id;
    fillModels();
    resetPane(pane); // 다른 회사로 바꾸면 대화 기록이 이어지지 않으므로 새로 시작
    savePaneChoices();
  });
  modelSel.addEventListener("change", () => {
    pane.model = modelSel.value;
    savePaneChoices();
  });
  clearBtn.addEventListener("click", () => resetPane(pane));
  return pane;
}

/** 한 칸에 질문을 보내고 스트리밍으로 답을 받아 표시합니다. 답 전체를 돌려줍니다. */
async function ask(pane: Pane, shownText: string, sentText: string, signal: AbortSignal): Promise<string> {
  const info = PROVIDERS[pane.provider];
  addMessage(pane, "user", shownText);
  const apiKey = keys[pane.provider];
  if (!apiKey) {
    addMessage(pane, "error", `${info.name} API 키가 없습니다. 위의 'API 키 설정'에서 입력해 주세요.`);
    throw new Error("missing key");
  }

  pane.history.push({ role: "user", text: sentText });
  const out = addMessage(pane, "assistant", "");
  pane.status.textContent = "답변 중…";
  let text = "";
  try {
    const result = await chat(pane.provider, {
      apiKey,
      model: pane.model,
      history: pane.history,
      previousId: pane.previousId,
      signal,
      onText: (delta) => {
        text += delta;
        out.textContent = text;
        pane.body.scrollTop = pane.body.scrollHeight;
      },
    });
    pane.history.push({ role: "assistant", text });
    if (pane.provider === "gemini") pane.previousId = result.responseId;
    pane.status.textContent = "완료";
    return text;
  } catch (err) {
    pane.history.pop(); // 실패한 질문은 기록에서 빼서 다음 요청이 꼬이지 않게 함
    if (!text) out.remove();
    if (signal.aborted) {
      pane.status.textContent = "멈춤";
    } else {
      pane.status.textContent = "오류";
      addMessage(pane, "error", err instanceof Error ? err.message : String(err));
    }
    throw err;
  }
}

function chainPrompt(question: string, previous: string, step: number): string {
  return [
    `아래는 사용자의 원래 요청과, 앞 단계(${step}번 칸) AI가 만든 결과입니다.`,
    "결과를 검토해서 틀린 점은 고치고 빠진 점은 채워, 더 나은 최종본을 만들어 주세요.",
    "",
    "## 원래 요청",
    question,
    "",
    `## ${step}번 칸의 결과`,
    previous,
  ].join("\n");
}

async function send(question: string, mode: Mode) {
  controller = new AbortController();
  const { signal } = controller;
  setBusy(true);
  try {
    if (mode === "parallel") {
      await Promise.allSettled(panes.map((p) => ask(p, question, question, signal)));
    } else {
      let previous = await ask(panes[0], question, question, signal);
      for (let i = 1; i < panes.length; i++) {
        previous = await ask(panes[i], `↳ ${i}번 칸의 결과를 이어받아 다듬기`, chainPrompt(question, previous, i), signal);
      }
    }
  } catch {
    /* 오류는 각 칸에 표시됨 */
  } finally {
    controller = null;
    setBusy(false);
  }
}

function setBusy(busy: boolean) {
  $<HTMLButtonElement>("send").disabled = busy;
  $<HTMLButtonElement>("stop").disabled = !busy;
}

// ---- 초기화 ----
loadPaneChoices().forEach((c, i) => panes.push(buildPane(i, c)));

const promptEl = $<HTMLTextAreaElement>("prompt");
$("composer").addEventListener("submit", (e) => {
  e.preventDefault();
  const q = promptEl.value.trim();
  if (!q || controller) return;
  promptEl.value = "";
  void send(q, $<HTMLSelectElement>("mode").value as Mode);
});
promptEl.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    $<HTMLFormElement>("composer").requestSubmit();
  }
});
$("stop").addEventListener("click", () => controller?.abort());

const dialog = $<HTMLDialogElement>("keys");
const keyInputs = {
  claude: $<HTMLInputElement>("key-claude"),
  openai: $<HTMLInputElement>("key-openai"),
  gemini: $<HTMLInputElement>("key-gemini"),
};
$("open-keys").addEventListener("click", () => {
  for (const [id, input] of Object.entries(keyInputs)) input.value = keys[id as ProviderId];
  dialog.showModal();
});
dialog.addEventListener("close", () => {
  if (dialog.returnValue !== "save") return;
  keys = {
    claude: keyInputs.claude.value.trim(),
    openai: keyInputs.openai.value.trim(),
    gemini: keyInputs.gemini.value.trim(),
  };
  localStorage.setItem(KEY_STORE, JSON.stringify(keys));
});
if (!keys.claude && !keys.openai && !keys.gemini) dialog.showModal();
