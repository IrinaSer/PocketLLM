import { load, save, Message, UserContext } from "./storage";
import { summarizeIfNeeded, trimMessages, estimateTokens } from "./summarizer";

// --- Config ---

const SYSTEM_PROMPT =
  process.env.SYSTEM_PROMPT ??
  "Ты опытный программист. Отвечай кратко и по делу.";

// --- Logging ---

function logContext(userId: string, context: Message[]): void {
  const estimatedTokens = estimateTokens(context);

  console.log("─".repeat(60));
  console.log(`[CTX] USER       : ${userId}`);
  console.log(`[CTX] MESSAGES   : ${context.length}`);
  console.log(`[CTX] ~TOKENS    : ${estimatedTokens}`);
  console.log(`[CTX] CONTEXT    :`);

  for (const msg of context) {
    const preview =
      msg.content.length > 120 ? msg.content.slice(0, 120) + "…" : msg.content;
    console.log(`  [${msg.role.padEnd(9)}] ${preview}`);
  }

  console.log("─".repeat(60));
}

// --- Prompt assembly ---

function buildContext(
  systemPrompt: string,
  summary: string,
  messages: Message[],
  newMessage: string,
): Message[] {
  const context: Message[] = [];

  context.push({ role: "system", content: systemPrompt });

  if (summary) {
    context.push({
      role: "system",
      content: `Краткое содержание предыдущего диалога: ${summary}`,
    });
  }

  context.push(...messages);

  context.push({ role: "user", content: newMessage });

  return context;
}

// --- Context Manager ---

export class ContextManager {
  async handleUserMessage(
    userId: string,
    inputText: string,
  ): Promise<Message[]> {
    let context: UserContext = load(userId);

    context = await summarizeIfNeeded(context);

    const trimmed = trimMessages(context.messages);

    const prompt = buildContext(
      SYSTEM_PROMPT,
      context.summary,
      trimmed,
      inputText,
    );

    logContext(userId, prompt);

    // Persist trimmed + summarized state so storage stays consistent
    save(userId, { ...context, messages: trimmed });

    return prompt;
  }

  async handleModelResponse(
    userId: string,
    inputText: string,
    response: string,
  ): Promise<void> {
    const context: UserContext = load(userId);

    context.messages.push({ role: "user", content: inputText });
    context.messages.push({ role: "assistant", content: response });

    save(userId, context);
  }
}
