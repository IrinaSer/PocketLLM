import fs from "fs";
import path from "path";
import yaml from "js-yaml";

// --- Types ---

export interface Message {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface UserContext {
  user_id: string;
  summary: string;
  messages: Message[];
}

// --- Storage ---

const STORAGE_DIR = path.resolve(process.cwd(), "storage");

function userFilePath(userId: string): string {
  return path.join(STORAGE_DIR, `${userId}.yaml`);
}

function ensureStorageDir(): void {
  if (!fs.existsSync(STORAGE_DIR)) {
    fs.mkdirSync(STORAGE_DIR, { recursive: true });
  }
}

export function load(userId: string): UserContext {
  ensureStorageDir();

  const filePath = userFilePath(userId);

  if (!fs.existsSync(filePath)) {
    return { user_id: userId, summary: "", messages: [] };
  }

  const raw = fs.readFileSync(filePath, "utf8");
  const parsed = yaml.load(raw) as UserContext;

  return {
    user_id: parsed.user_id ?? userId,
    summary: parsed.summary ?? "",
    messages: Array.isArray(parsed.messages) ? parsed.messages : [],
  };
}

export function save(userId: string, context: UserContext): void {
  ensureStorageDir();

  const filePath = userFilePath(userId);
  const content = yaml.dump(context, { lineWidth: 120 });

  fs.writeFileSync(filePath, content, "utf8");
}
