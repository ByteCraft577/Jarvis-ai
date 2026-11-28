export type GroqModel = {
  id: string;
  owned_by?: string;
  active?: boolean;
  context_window?: number;
};

export async function groqFetchModels(apiKey: string): Promise<GroqModel[]> {
  const res = await fetch("https://api.groq.com/openai/v1/models", {
    headers: { Authorization: `Bearer ${apiKey}` },
    signal: AbortSignal.timeout(20_000),
    cache: "no-store",
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(groqErrorMessage(res.status, body));
  }
  const json = (await res.json()) as { data?: GroqModel[] };
  return (json.data || []).filter((m) => m.active !== false);
}

export function groqErrorMessage(status: number, body: string): string {
  let detail = "";
  try {
    const parsed = JSON.parse(body);
    detail = parsed?.error?.message || "";
  } catch {
    detail = body.slice(0, 300);
  }
  if (status === 401) return "Invalid Groq API key (401 Unauthorized). Check the key and try again.";
  if (status === 404) return `Not found (404). The model may be unavailable or decommissioned. ${detail}`;
  if (status === 429) return "Groq rate limit reached (429). Wait a moment and retry.";
  if (status === 400) return `Bad request (400): ${detail || "invalid parameters"}`;
  return `Groq API error ${status}: ${detail || "unknown error"}`;
}

export type ChatMessage = {
  role: "system" | "user" | "assistant" | "tool";
  content: string | null;
  tool_calls?: GroqToolCall[];
  tool_call_id?: string;
  name?: string;
};

export type GroqToolCall = {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
};

export type GroqToolDef = {
  type: "function";
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
};

export type GroqStreamChunk =
  | { kind: "delta"; text: string }
  | { kind: "tool_calls"; calls: GroqToolCall[] }
  | { kind: "done"; finishReason: string };

/**
 * Streaming chat completion against Groq's OpenAI-compatible endpoint.
 * Accumulates streamed tool_call deltas and yields them once complete.
 */
export async function* groqChatStream(opts: {
  apiKey: string;
  model: string;
  messages: ChatMessage[];
  tools?: GroqToolDef[];
  temperature: number;
  maxTokens: number;
  signal?: AbortSignal;
}): AsyncGenerator<GroqStreamChunk> {
  const body: Record<string, unknown> = {
    model: opts.model,
    messages: opts.messages,
    temperature: opts.temperature,
    max_tokens: opts.maxTokens,
    stream: true,
  };
  if (opts.tools && opts.tools.length) {
    body.tools = opts.tools;
    body.tool_choice = "auto";
  }

  const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${opts.apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
    signal: opts.signal,
    cache: "no-store",
  });

  if (!res.ok || !res.body) {
    const text = await res.text().catch(() => "");
    throw new Error(groqErrorMessage(res.status, text));
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  const toolAcc = new Map<
    number,
    { id: string; name: string; args: string }
  >();
  let finishReason = "stop";

  const handleLine = (line: string): GroqStreamChunk[] => {
    const out: GroqStreamChunk[] = [];
    if (!line.startsWith("data:")) return out;
    const data = line.slice(5).trim();
    if (data === "[DONE]") return out;
    let json: any;
    try {
      json = JSON.parse(data);
    } catch {
      return out;
    }
    const choice = json.choices?.[0];
    if (!choice) return out;
    if (choice.finish_reason) finishReason = choice.finish_reason;
    const delta = choice.delta;
    if (delta?.content) out.push({ kind: "delta", text: delta.content });
    if (Array.isArray(delta?.tool_calls)) {
      for (const tc of delta.tool_calls) {
        const idx = tc.index ?? 0;
        const acc = toolAcc.get(idx) || { id: "", name: "", args: "" };
        if (tc.id) acc.id = tc.id;
        if (tc.function?.name) acc.name += tc.function.name;
        if (tc.function?.arguments) acc.args += tc.function.arguments;
        toolAcc.set(idx, acc);
      }
    }
    return out;
  };

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let nl: number;
    while ((nl = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, nl).trim();
      buffer = buffer.slice(nl + 1);
      for (const chunk of handleLine(line)) yield chunk;
    }
  }
  if (buffer.trim()) {
    for (const chunk of handleLine(buffer.trim())) yield chunk;
  }

  if (toolAcc.size > 0) {
    const calls: GroqToolCall[] = [...toolAcc.entries()]
      .sort(([a], [b]) => a - b)
      .map(([, v]) => ({
        id: v.id || `call_${Math.random().toString(36).slice(2)}`,
        type: "function" as const,
        function: { name: v.name, arguments: v.args || "{}" },
      }));
    yield { kind: "tool_calls", calls };
  }
  yield { kind: "done", finishReason };
}
