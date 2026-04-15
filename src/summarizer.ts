import { Message, UserContext } from "./storage";

// --- Config ---

const MAX_MESSAGES: number = parseInt(process.env.MAX_MESSAGES ?? "20", 10);
const RECENT_MESSAGES: number = parseInt(process.env.RECENT_MESSAGES ?? "5", 10);
const ENABLE_SUMMARIZATION: boolean =
  (process.env.ENABLE_SUMMARIZATION ?? "true").toLowerCase() !== "false";

const OLLAMA_URL = process.env.OLLAMA_URL ?? "http://localhost:11434";
const MODEL_NAME = process.env.MODEL_NAME ?? "qwen3:0.6b";

const SUMMARIZATION_PROMPT =
  "Суммируй диалог кратко, сохрани ключевой контекст и намерения пользователя:";

// --- Ollama chat response type ---

interface OllamaChatResponse {
  message: { role: string; content: string };
  done: boolean;
}

// --- LLM call for summarization ---

export async function callLlmForSummary(messages: Message[]): Promise<string> {
  const dialogText = messages
    .map((m) => `${m.role.toUpperCase()}: ${m.content}`)
    .join("\n");

  const prompt = `${SUMMARIZATION_PROMPT}\n\n<dialog>\n${dialogText}\n</dialog>`;

  const res = await fetch(`${OLLAMA_URL}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: MODEL_NAME,
      messages: [{ role: "user", content: prompt }],
      stream: false,
    }),
  });

  if (!res.ok) {
    throw new Error(
      `Ollama summarization failed: HTTP ${res.status} ${res.statusText}`
    );
  }

  const data = (await res.json()) as OllamaChatResponse;
  return data.message.content.trim();
}

// --- Summarization pipeline ---

export async function summarizeIfNeeded(
  context: UserContext
): Promise<UserContext> {
  if (!ENABLE_SUMMARIZATION) return context;

  const messages = context.messages;

  if (messages.length <= MAX_MESSAGES) return context;

  const oldPart = messages.slice(0, messages.length - RECENT_MESSAGES);
  const recentPart = messages.slice(messages.length - RECENT_MESSAGES);

  const summary = await callLlmForSummary(oldPart);

  return {
    ...context,
    summary,
    messages: recentPart,
  };
}

// --- Sliding window trim ---

export function trimMessages(messages: Message[]): Message[] {
  if (messages.length <= MAX_MESSAGES) return messages;
  return messages.slice(messages.length - MAX_MESSAGES);
}

// --- Token estimation (heuristic: 4 chars ≈ 1 token) ---

export function estimateTokens(messages: Message[]): number {
  const totalChars = messages.reduce((sum, m) => sum + m.content.length, 0);
  return Math.ceil(totalChars / 4);
}
