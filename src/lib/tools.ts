import { db } from "@/db";
import { ensureDb } from "@/db/ensure";
import { documents, memories, notes, reminders } from "@/db/schema";
import { newId } from "@/lib/crypto";
import { buildPdf } from "@/lib/pdf";
import type { GroqToolDef } from "@/lib/groq";
import { desc, ilike, or } from "drizzle-orm";

const UA =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36 JARVIS/2.0";

export type ToolResult = { ok: boolean; output: string };

export type ToolContext = { city: string };

/* ---------------------------------- utils --------------------------------- */

function stripHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

async function fetchText(url: string, timeoutMs = 15_000): Promise<string> {
  const res = await fetch(url, {
    headers: { "User-Agent": UA, Accept: "text/html,application/xhtml+xml,*/*" },
    signal: AbortSignal.timeout(timeoutMs),
    redirect: "follow",
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} fetching ${url}`);
  return res.text();
}

/* ------------------------------ tool: web_search --------------------------- */

type SearchHit = { title: string; url: string; snippet: string };

/** Tier 1: DuckDuckGo HTML endpoint. */
async function searchDuckDuckGoHtml(query: string): Promise<SearchHit[]> {
  const html = await fetchText(
    `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`
  );
  const links: { url: string; title: string }[] = [];
  const linkRe =
    /<a[^>]*class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g;
  let m: RegExpExecArray | null;
  while ((m = linkRe.exec(html)) && links.length < 8) {
    let url = m[1];
    const uddg = url.match(/uddg=([^&]+)/);
    if (uddg) url = decodeURIComponent(uddg[1]);
    links.push({ url, title: stripHtml(m[2]) });
  }
  const snippets: string[] = [];
  const snippetRe =
    /<a[^>]*class="result__snippet"[^>]*>([\s\S]*?)<\/a>/g;
  while ((m = snippetRe.exec(html)) && snippets.length < 8) {
    snippets.push(stripHtml(m[1]));
  }
  return links.map((l, i) => ({ ...l, snippet: snippets[i] || "" }));
}

/** Tier 2: DuckDuckGo Lite endpoint (different markup, separate limits). */
async function searchDuckDuckGoLite(query: string): Promise<SearchHit[]> {
  const html = await fetchText(
    `https://lite.duckduckgo.com/lite/?q=${encodeURIComponent(query)}`
  );
  const hits: SearchHit[] = [];
  const linkRe =
    /<a[^>]*class="result-link"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g;
  const snippetRe = /<td[^>]*class="result-snippet"[^>]*>([\s\S]*?)<\/td>/g;
  let m: RegExpExecArray | null;
  const links: { url: string; title: string }[] = [];
  while ((m = linkRe.exec(html)) && links.length < 8) {
    let url = m[1];
    const uddg = url.match(/uddg=([^&]+)/);
    if (uddg) url = decodeURIComponent(uddg[1]);
    links.push({ url, title: stripHtml(m[2]) });
  }
  const snippets: string[] = [];
  while ((m = snippetRe.exec(html)) && snippets.length < 8) {
    snippets.push(stripHtml(m[1]));
  }
  for (let i = 0; i < links.length; i++) {
    hits.push({ ...links[i], snippet: snippets[i] || "" });
  }
  return hits;
}

/** Tier 3: Wikipedia full-text search (very reliable, JSON). */
async function searchWikipedia(query: string): Promise<SearchHit[]> {
  const res = await fetch(
    `https://en.wikipedia.org/w/rest.php/v1/search/page?q=${encodeURIComponent(
      query
    )}&limit=6`,
    { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(12_000), cache: "no-store" }
  );
  if (!res.ok) return [];
  const json = (await res.json()) as any;
  return (json.pages || []).map((p: any) => ({
    title: p.title,
    url: `https://en.wikipedia.org/wiki/${encodeURIComponent(p.key || p.title.replace(/ /g, "_"))}`,
    snippet: stripHtml(p.excerpt || ""),
  }));
}

async function webSearch(query: string): Promise<ToolResult> {
  const tiers: [string, (q: string) => Promise<SearchHit[]>][] = [
    ["DuckDuckGo", searchDuckDuckGoHtml],
    ["DuckDuckGo Lite", searchDuckDuckGoLite],
    ["Wikipedia", searchWikipedia],
  ];
  const errors: string[] = [];
  for (const [name, fn] of tiers) {
    try {
      const results = await fn(query);
      if (results.length) {
        return {
          ok: true,
          output:
            `Search provider: ${name}\n\n` +
            results
              .map((r, i) => `${i + 1}. ${r.title}\n   ${r.url}\n   ${r.snippet}`)
              .join("\n\n"),
        };
      }
      errors.push(`${name}: no parseable results (possibly rate-limited)`);
    } catch (e) {
      errors.push(`${name}: ${(e as Error).message}`);
    }
  }
  return {
    ok: false,
    output:
      `All search providers failed for "${query}". ${errors.join(" | ")}. ` +
      `Fallback: use read_webpage on a known URL directly.`,
  };
}

/* ----------------------------- tool: read_webpage -------------------------- */

async function readWebpage(url: string): Promise<ToolResult> {
  try {
    if (!/^https?:\/\//i.test(url)) url = "https://" + url;
    const html = await fetchText(url);
    const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const title = titleMatch ? stripHtml(titleMatch[1]) : url;
    const text = stripHtml(html).slice(0, 6000);
    return {
      ok: true,
      output: `PAGE: ${title}\nURL: ${url}\n\n${text}`,
    };
  } catch (e) {
    return { ok: false, output: `Could not read page: ${(e as Error).message}` };
  }
}

/* ------------------------------ tool: calculate ---------------------------- */

function calculate(expression: string): ToolResult {
  try {
    const allowed = /^[0-9+\-*/().,%\s^a-zA-Z]*$/.test(expression);
    if (!allowed) throw new Error("Expression contains disallowed characters");
    let expr = expression.replace(/\^/g, "**");
    const fns = [
      "sqrt", "pow", "abs", "round", "floor", "ceil", "min", "max",
      "log", "log2", "log10", "exp", "sin", "cos", "tan",
    ];
    for (const fn of fns) {
      expr = expr.replace(new RegExp(`\\b${fn}\\s*\\(`, "g"), `Math.${fn}(`);
    }
    expr = expr.replace(/\bpi\b/gi, "Math.PI").replace(/\be\b/g, "Math.E");
    const words = expr.match(/[a-zA-Z]+(?:\.[a-zA-Z]+)?/g) || [];
    for (const w of words) {
      if (!/^Math\.[a-zA-Z0-9]+$/.test(w)) {
        throw new Error(`Disallowed token: ${w}`);
      }
    }
    // eslint-disable-next-line no-new-func
    const value = Function(`"use strict"; return (${expr});`)() as number;
    if (typeof value !== "number" || !isFinite(value)) {
      throw new Error("Result is not a finite number");
    }
    return { ok: true, output: `${expression} = ${value}` };
  } catch (e) {
    return { ok: false, output: `Calculation error: ${(e as Error).message}` };
  }
}

/* ------------------------------ tool: get_weather -------------------------- */

const WEATHER_CODES: Record<number, string> = {
  0: "Clear sky", 1: "Mainly clear", 2: "Partly cloudy", 3: "Overcast",
  45: "Fog", 48: "Rime fog", 51: "Light drizzle", 53: "Drizzle",
  55: "Dense drizzle", 61: "Light rain", 63: "Rain", 65: "Heavy rain",
  71: "Light snow", 73: "Snow", 75: "Heavy snow", 80: "Rain showers",
  81: "Rain showers", 82: "Violent rain showers", 95: "Thunderstorm",
  96: "Thunderstorm with hail", 99: "Thunderstorm with hail",
};

async function getWeather(location: string): Promise<ToolResult> {
  try {
    const geo = (await (
      await fetch(
        `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
          location
        )}&count=1&language=en&format=json`,
        { signal: AbortSignal.timeout(12_000), cache: "no-store" }
      )
    ).json()) as any;
    const place = geo?.results?.[0];
    if (!place) return { ok: false, output: `Location "${location}" not found.` };
    const wx = (await (
      await fetch(
        `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}` +
          `&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m` +
          `&daily=temperature_2m_max,temperature_2m_min&forecast_days=1&timezone=auto`,
        { signal: AbortSignal.timeout(12_000), cache: "no-store" }
      )
    ).json()) as any;
    const c = wx.current;
    const d = wx.daily;
    return {
      ok: true,
      output:
        `Weather in ${place.name}, ${place.country || ""}:\n` +
        `Condition: ${WEATHER_CODES[c.weather_code] || "Unknown"}\n` +
        `Temperature: ${c.temperature_2m}°C (feels like ${c.apparent_temperature}°C)\n` +
        `Humidity: ${c.relative_humidity_2m}%  Wind: ${c.wind_speed_10m} km/h\n` +
        `Today: ${d.temperature_2m_min[0]}°C – ${d.temperature_2m_max[0]}°C`,
    };
  } catch (e) {
    return { ok: false, output: `Weather lookup failed: ${(e as Error).message}` };
  }
}

/* -------------------------------- tool: get_news --------------------------- */

async function getNews(topic: string): Promise<ToolResult> {
  try {
    const xml = await fetchText(
      `https://news.google.com/rss/search?q=${encodeURIComponent(
        topic || "top stories"
      )}&hl=en-IN&gl=IN&ceid=IN:en`
    );
    const items: string[] = [];
    const itemRe = /<item>([\s\S]*?)<\/item>/g;
    let m: RegExpExecArray | null;
    while ((m = itemRe.exec(xml)) && items.length < 8) {
      const title = m[1].match(/<title>([\s\S]*?)<\/title>/)?.[1] || "";
      const pub = m[1].match(/<pubDate>([\s\S]*?)<\/pubDate>/)?.[1] || "";
      items.push(
        `• ${stripHtml(title).replace(/&gt;/g, ">")}${pub ? `  (${pub})` : ""}`
      );
    }
    if (!items.length) return { ok: false, output: "No news items found." };
    return { ok: true, output: `Latest news (${topic || "top stories"}):\n` + items.join("\n") };
  } catch (e) {
    return { ok: false, output: `News fetch failed: ${(e as Error).message}` };
  }
}

/* ------------------------------- tool registry ----------------------------- */

type Executor = (
  args: Record<string, any>,
  ctx: ToolContext
) => Promise<ToolResult>;

export const TOOL_DEFS: GroqToolDef[] = [
  {
    type: "function",
    function: {
      name: "web_search",
      description:
        "Search the live internet (DuckDuckGo) for current information: products, prices, comparisons, facts, news. Returns titles, URLs and snippets.",
      parameters: {
        type: "object",
        properties: { query: { type: "string", description: "Search query" } },
        required: ["query"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "read_webpage",
      description:
        "Open a URL and extract its readable text content. Use after web_search to read specific pages in depth.",
      parameters: {
        type: "object",
        properties: { url: { type: "string" } },
        required: ["url"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "calculate",
      description:
        "Evaluate a math expression. Supports + - * / % ^ parentheses and sqrt/pow/abs/round/floor/ceil/min/max/log/exp/sin/cos/tan/pi.",
      parameters: {
        type: "object",
        properties: { expression: { type: "string" } },
        required: ["expression"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_weather",
      description: "Get live weather for a city (Open-Meteo, no key needed).",
      parameters: {
        type: "object",
        properties: { location: { type: "string", description: "City name" } },
        required: ["location"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_news",
      description: "Fetch latest news headlines, optionally for a topic.",
      parameters: {
        type: "object",
        properties: { topic: { type: "string" } },
        required: [],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "remember",
      description:
        "Save an important fact about the user to long-term memory (preferences, projects, instructions). NEVER store passwords, OTPs, API keys or payment data.",
      parameters: {
        type: "object",
        properties: {
          fact: { type: "string" },
          category: {
            type: "string",
            description: "preference | project | person | instruction | general",
          },
        },
        required: ["fact"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "search_memory",
      description: "Search long-term memory for previously saved facts.",
      parameters: {
        type: "object",
        properties: { query: { type: "string" } },
        required: ["query"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "create_note",
      description: "Create a note for the user.",
      parameters: {
        type: "object",
        properties: { title: { type: "string" }, content: { type: "string" } },
        required: ["title", "content"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "list_notes",
      description: "List the user's saved notes.",
      parameters: { type: "object", properties: {}, required: [] },
    },
  },
  {
    type: "function",
    function: {
      name: "create_reminder",
      description: "Create a reminder with optional ISO datetime.",
      parameters: {
        type: "object",
        properties: {
          text: { type: "string" },
          remind_at: { type: "string", description: "ISO datetime, optional" },
        },
        required: ["text"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "list_reminders",
      description: "List pending reminders.",
      parameters: { type: "object", properties: {}, required: [] },
    },
  },
  {
    type: "function",
    function: {
      name: "create_document",
      description:
        "Create a downloadable file for the user (report, code, website, PDF). Returns a download URL.",
      parameters: {
        type: "object",
        properties: {
          title: { type: "string", description: "File name without extension" },
          format: {
            type: "string",
            enum: ["txt", "md", "html", "css", "js", "py", "json", "csv", "pdf"],
          },
          content: { type: "string", description: "Full file content" },
        },
        required: ["title", "format", "content"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_datetime",
      description: "Get the current date, time and timezone.",
      parameters: { type: "object", properties: {}, required: [] },
    },
  },
];

export const TOOL_EXECUTORS: Record<string, Executor> = {
  web_search: async (a) => webSearch(String(a.query || "")),
  read_webpage: async (a) => readWebpage(String(a.url || "")),
  calculate: async (a) => calculate(String(a.expression || "")),
  get_weather: async (a, ctx) => getWeather(String(a.location || ctx.city)),
  get_news: async (a) => getNews(String(a.topic || "")),
  remember: async (a) => {
    await ensureDb();
    const fact = String(a.fact || "").slice(0, 1000);
    if (!fact) return { ok: false, output: "Empty fact." };
    if (/password|otp|api[_\s]?key|secret|cvv|pin\b/i.test(fact)) {
      return {
        ok: false,
        output:
          "Refused: this looks like sensitive credential data. JARVIS never stores passwords, OTPs or API secrets in ordinary memory.",
      };
    }
    await db.insert(memories).values({
      id: newId(),
      category: String(a.category || "general").slice(0, 40),
      content: fact,
    });
    return { ok: true, output: `Saved to memory: "${fact}"` };
  },
  search_memory: async (a) => {
    await ensureDb();
    const q = `%${String(a.query || "").slice(0, 100)}%`;
    const rows = await db
      .select()
      .from(memories)
      .where(or(ilike(memories.content, q), ilike(memories.category, q)))
      .orderBy(desc(memories.updatedAt))
      .limit(10);
    if (!rows.length) return { ok: true, output: "No matching memories found." };
    return {
      ok: true,
      output: rows.map((r) => `• [${r.category}] ${r.content}`).join("\n"),
    };
  },
  create_note: async (a) => {
    await ensureDb();
    await db.insert(notes).values({
      id: newId(),
      title: String(a.title || "Untitled").slice(0, 200),
      content: String(a.content || "").slice(0, 20000),
    });
    return { ok: true, output: `Note "${a.title}" saved.` };
  },
  list_notes: async () => {
    await ensureDb();
    const rows = await db
      .select()
      .from(notes)
      .orderBy(desc(notes.createdAt))
      .limit(20);
    if (!rows.length) return { ok: true, output: "No notes saved yet." };
    return {
      ok: true,
      output: rows
        .map((n) => `• ${n.title}: ${n.content.slice(0, 140)}`)
        .join("\n"),
    };
  },
  create_reminder: async (a) => {
    await ensureDb();
    await db.insert(reminders).values({
      id: newId(),
      text: String(a.text || "").slice(0, 500),
      remindAt: a.remind_at ? String(a.remind_at).slice(0, 60) : null,
    });
    return {
      ok: true,
      output: `Reminder set: "${a.text}"${a.remind_at ? ` at ${a.remind_at}` : ""}`,
    };
  },
  list_reminders: async () => {
    await ensureDb();
    const rows = await db
      .select()
      .from(reminders)
      .orderBy(desc(reminders.createdAt))
      .limit(20);
    const pending = rows.filter((r) => !r.done);
    if (!pending.length) return { ok: true, output: "No pending reminders." };
    return {
      ok: true,
      output: pending
        .map((r) => `• ${r.text}${r.remindAt ? ` (at ${r.remindAt})` : ""}`)
        .join("\n"),
    };
  },
  create_document: async (a) => {
    await ensureDb();
    const format = String(a.format || "txt").toLowerCase();
    const title = String(a.title || "document")
      .replace(/[^\w\- ]/g, "")
      .trim()
      .slice(0, 80) || "document";
    const content = String(a.content || "");
    const mimes: Record<string, string> = {
      txt: "text/plain", md: "text/markdown", html: "text/html",
      css: "text/css", js: "text/javascript", py: "text/x-python",
      json: "application/json", csv: "text/csv", pdf: "application/pdf",
    };
    const id = newId();
    let stored: string;
    let encoding: string;
    let size: number;
    if (format === "pdf") {
      const buf = buildPdf(title, content);
      stored = buf.toString("base64");
      encoding = "base64";
      size = buf.length;
    } else {
      stored = content;
      encoding = "utf8";
      size = Buffer.byteLength(content, "utf8");
    }
    await db.insert(documents).values({
      id,
      title: `${title}.${format === "pdf" ? "pdf" : format}`,
      mime: mimes[format] || "text/plain",
      encoding,
      content: stored,
      size,
    });
    return {
      ok: true,
      output: `Document created: "${title}.${format}" (${size} bytes). Download URL: /api/documents/${id}`,
    };
  },
  get_datetime: async () => ({
    ok: true,
    output: `Current date/time: ${new Date().toString()}`,
  }),
};

export async function executeTool(
  name: string,
  argsJson: string,
  ctx: ToolContext
): Promise<ToolResult> {
  const executor = TOOL_EXECUTORS[name];
  if (!executor) {
    return { ok: false, output: `Unknown or non-allowlisted tool: ${name}` };
  }
  let args: Record<string, any> = {};
  try {
    args = JSON.parse(argsJson || "{}");
  } catch {
    return { ok: false, output: `Invalid tool arguments JSON for ${name}` };
  }
  try {
    const result = await executor(args, ctx);
    return {
      ok: result.ok,
      output: result.output.slice(0, 4000),
    };
  } catch (e) {
    return { ok: false, output: `Tool ${name} crashed: ${(e as Error).message}` };
  }
}
