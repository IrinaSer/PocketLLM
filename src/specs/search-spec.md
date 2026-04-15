# Context-Aware Dialogue Support (YAML-based)

## 1. Overview

Цель: расширить текущую stateless архитектуру Telegram-бота до stateful системы с поддержкой контекста диалога.

Текущий pipeline:

```
Telegram → Bot → Ollama → Bot → Telegram
```

Целевой pipeline:

```
Telegram → Bot → ContextManager → Ollama → ContextManager → Bot → Telegram
```

---

## 2. Core Concepts

### 2.1 Message Schema

```yaml
- role: system | user | assistant
  content: string
```

### 2.2 User Context Schema (YAML)

Файл: `storage/{user_id}.yaml`

```yaml
user_id: "123"
summary: "optional short summary of previous conversation"
messages:
  - role: user
    content: "Hello"
  - role: assistant
    content: "Hi, how can I help?"
```

---

## 3. Storage Layer

### 3.1 Requirements

* отдельный файл для каждого пользователя
* формат: YAML
* директория: `/storage`
* lazy loading при каждом запросе

---

### 3.2 Storage Interface

```python
class Storage:
    def load(user_id: str) -> UserContext
    def save(user_id: str, context: UserContext) -> None
```

---

### 3.3 Pseudocode

```python
def load(user_id):
    path = f"storage/{user_id}.yaml"
    if not exists(path):
        return { "user_id": user_id, "summary": "", "messages": [] }
    return yaml.read(path)


def save(user_id, context):
    path = f"storage/{user_id}.yaml"
    yaml.write(path, context)
```

---

## 4. Context Manager

### 4.1 Responsibilities

* загрузка истории
* добавление новых сообщений
* ограничение контекста
* суммаризация
* формирование prompt
* логирование

---

### 4.2 Interface

```python
class ContextManager:
    def handle_user_message(user_id: str, input_text: str) -> list[Message]
    def handle_model_response(user_id: str, response: str) -> None
```

---

## 5. Context Construction

### 5.1 System Prompt

```text
Ты опытный программист. Отвечай кратко и по делу.
```

---

### 5.2 Prompt Assembly

```python
def build_context(system_prompt, summary, messages, new_message):
    context = []

    context.append({ "role": "system", "content": system_prompt })

    if summary:
        context.append({ "role": "system", "content": summary })

    context.extend(messages)

    context.append({ "role": "user", "content": new_message })

    return context
```

---

## 6. Context Limiting

### 6.1 Strategy: Sliding Window

Конфигурация:

```yaml
MAX_MESSAGES: 20
RECENT_MESSAGES: 5
```

---

### 6.2 Pseudocode

```python
def trim_messages(messages):
    if len(messages) <= MAX_MESSAGES:
        return messages
    return messages[-MAX_MESSAGES:]
```

---

## 7. Summarization Pipeline

### 7.1 Trigger Conditions

* количество сообщений > MAX_MESSAGES
* или messages > 5 (configurable)

---

### 7.2 Summarization Prompt

```text
Суммируй диалог кратко, сохрани ключевой контекст и намерения пользователя:

<dialog>
{messages}
</dialog>
```

---

### 7.3 Algorithm

```python
def summarize_if_needed(context):
    messages = context["messages"]

    if len(messages) <= MAX_MESSAGES:
        return context

    old_part = messages[:-RECENT_MESSAGES]
    recent_part = messages[-RECENT_MESSAGES:]

    summary = call_llm_for_summary(old_part)

    context["summary"] = summary
    context["messages"] = recent_part

    return context
```

---

### 7.4 LLM Call Contract

```python
def call_llm_for_summary(messages: list[Message]) -> str
```

---

## 8. Full Request Flow

### 8.1 Pseudocode

```python
def process_message(user_id, input_text):

    context = storage.load(user_id)

    context = summarize_if_needed(context)

    trimmed_messages = trim_messages(context["messages"])

    prompt = build_context(
        SYSTEM_PROMPT,
        context["summary"],
        trimmed_messages,
        input_text
    )

    log_context(user_id, prompt)

    response = ollama.generate(prompt)

    context["messages"].append({
        "role": "user",
        "content": input_text
    })

    context["messages"].append({
        "role": "assistant",
        "content": response
    })

    storage.save(user_id, context)

    return response
```

---

## 9. Logging

### 9.1 Requirements

Логировать перед каждым вызовом модели:

* полный контекст
* количество сообщений
* примерную длину

---

### 9.2 Interface

```python
def log_context(user_id: str, context: list[Message]) -> None
```

---

### 9.3 Pseudocode

```python
def log_context(user_id, context):
    print("USER:", user_id)
    print("MESSAGES:", len(context))
    print("CONTEXT:", context)
```

---

## 10. Token Estimation (Optional)

```python
def estimate_tokens(messages):
    total_chars = sum(len(m["content"]) for m in messages)
    return total_chars / 4  # rough heuristic
```

---

## 11. Configuration

```yaml
SYSTEM_PROMPT: "Ты опытный программист. Отвечай кратко и по делу."

MAX_MESSAGES: 20
RECENT_MESSAGES: 5

ENABLE_SUMMARIZATION: true
STORAGE_PATH: "./storage"
```

---

## 12. Expected Behavior

### 12.1 Short Dialogs

* контекст сохраняется полностью
* модель учитывает предыдущие сообщения

### 12.2 Long Dialogs

* старые сообщения сжимаются в summary
* последние сообщения остаются точными

### 12.3 System Prompt

* всегда влияет на ответы
* не теряется при суммаризации

---

## 13. Known Issues

* потеря деталей при суммаризации
* увеличение latency (дополнительный LLM вызов)
* approximate token counting
* необходимость балансировки MAX_MESSAGES / RECENT_MESSAGES

---

## 14. Future Improvements

* переход на Redis / DB
* точный tokenizer Ollama
* асинхронная суммаризация
* semantic memory (vector store)

---
