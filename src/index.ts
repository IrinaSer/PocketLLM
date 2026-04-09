import dotenv from "dotenv";
import TelegramBot from "node-telegram-bot-api";

dotenv.config();

// --- Configuration ---

const BOT_TOKEN = process.env.BOT_TOKEN;
const OLLAMA_URL = process.env.OLLAMA_URL || "http://localhost:11434";
const MODEL_NAME = process.env.MODEL_NAME || "qwen3:0.6b";

if (!BOT_TOKEN) {
  console.error("❌ BOT_TOKEN is not set in .env");
  process.exit(1);
}

// --- Ollama API ---

interface OllamaResponse {
  response: string;
  done: boolean;
}

async function askOllama(prompt: string): Promise<string> {
  const url = `${OLLAMA_URL}/api/generate`;

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: MODEL_NAME,
      prompt,
      stream: false,
    }),
  });

  if (!res.ok) {
    throw new Error(`Ollama returned HTTP ${res.status}: ${res.statusText}`);
  }

  const data = (await res.json()) as OllamaResponse;
  return data.response;
}

// --- Telegram Bot ---

const bot = new TelegramBot(BOT_TOKEN, { polling: true });

console.log("🤖 Bot started. Waiting for messages...");

bot.on("message", async (msg) => {
  const chatId = msg.chat.id;
  const text = msg.text;

  if (!text) return; // ignore non-text messages

  console.log(`📩 [${msg.from?.username || msg.from?.id}]: ${text}`);

  try {
    const thinkingMsg = await bot.sendMessage(chatId, "⏳ Думаю...");

    const answer = await askOllama(text);

    // Delete the "thinking" message and send the real answer
    await bot.deleteMessage(chatId, thinkingMsg.message_id);
    await bot.sendMessage(chatId, answer || "🤷 Пустой ответ от модели.");
  } catch (err) {
    console.error("❌ Ollama error:", err);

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
