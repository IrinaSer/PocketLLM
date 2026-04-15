import "dotenv/config";
import TelegramBot from "node-telegram-bot-api";
import { ContextManager } from "./context_manager";
import { Message } from "./storage";

// --- Configuration ---

const BOT_TOKEN = process.env.BOT_TOKEN;
const OLLAMA_URL = process.env.OLLAMA_URL || "http://localhost:11434";
const MODEL_NAME = process.env.MODEL_NAME || "qwen3:0.6b";

if (!BOT_TOKEN) {
  console.error("❌ BOT_TOKEN is not set in .env");
  process.exit(1);
}

// --- Ollama chat API ---

interface OllamaChatResponse {
  message: { role: string; content: string };
  done: boolean;
}

async function askOllama(messages: Message[]): Promise<string> {
  const res = await fetch(`${OLLAMA_URL}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: MODEL_NAME,
      messages,
      stream: false,
    }),
  });

  if (!res.ok) {
    throw new Error(`Ollama returned HTTP ${res.status}: ${res.statusText}`);
  }

  const data = (await res.json()) as OllamaChatResponse;
  return data.message.content;
}

// --- Telegram Bot ---

const bot = new TelegramBot(BOT_TOKEN, { polling: true });
const contextManager = new ContextManager();

console.log("🤖 Bot started. Waiting for messages...");

bot.on("message", async (msg) => {
  const chatId = msg.chat.id;
  const userId = String(msg.from?.id ?? chatId);
  const text = msg.text;

  if (!text) return;

  console.log(`📩 [${msg.from?.username ?? userId}]: ${text}`);

  let thinkingMsgId: number | undefined;

  try {
    const thinkingMsg = await bot.sendMessage(chatId, "⏳ Думаю...");
    thinkingMsgId = thinkingMsg.message_id;

    const prompt = await contextManager.handleUserMessage(userId, text);

    const answer = await askOllama(prompt);

    await contextManager.handleModelResponse(userId, text, answer);

    await bot.deleteMessage(chatId, thinkingMsgId);
    await bot.sendMessage(chatId, answer || "🤷 Пустой ответ от модели.");
  } catch (err) {
    console.error("❌ Error:", err);

    if (thinkingMsgId) {
      await bot.deleteMessage(chatId, thinkingMsgId).catch(() => undefined);
    }

    const errorMessage =
      err instanceof Error ? err.message : "Неизвестная ошибка";

    await bot.sendMessage(
      chatId,
      `⚠️ Не удалось получить ответ от LLM.\n\n<code>${errorMessage}</code>`,
      { parse_mode: "HTML" }
    );
  }
});

bot.on("polling_error", (err) => {
  console.error("❌ Polling error:", err.message);
});
