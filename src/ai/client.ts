/**
 * Optional reference client for FreeLLMAPI or any OpenAI-compatible `/v1` gateway.
 *
 * The default target is FreeLLMAPI (https://freellmapi.co) at
 * `http://localhost:3001/v1`, or any OpenAI-compatible endpoint set via
 * `.env.local`. Nothing imports this module by default, so the starter stays
 * fully offline unless you wire it in.
 *
 * Rules for the optional AI track (see docs/AI.md):
 *   1. read the endpoint and key from env, never hardcode them;
 *   2. always keep a non-AI fallback;
 *   3. never await a model call inside the game loop.
 */

const DEFAULT_BASE_URL = '/llm/v1';
const DEFAULT_MODEL = 'auto';
const REQUEST_TIMEOUT_MS = 25_000;

export interface AiConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
}

export interface AskOptions {
  /** Extra system instructions prepended to the prompt. */
  system?: string;
  temperature?: number;
}

interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

interface ChatCompletion {
  choices?: Array<{ message?: { content?: string } }>;
}

function env(key: string): string | undefined {
  const value: unknown = import.meta.env?.[key];
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

export function aiConfig(): AiConfig {
  return {
    baseUrl: env('VITE_AI_BASE_URL') ?? DEFAULT_BASE_URL,
    apiKey: env('VITE_AI_API_KEY') ?? '',
    model: env('VITE_AI_MODEL') ?? DEFAULT_MODEL,
  };
}

/**
 * Ask the gateway for plain text. Returns `null` for every failure (offline,
 * CORS, timeout, bad status, empty reply) so callers can fall back silently.
 */
export async function ask(prompt: string, options: AskOptions = {}): Promise<string | null> {
  const { baseUrl, apiKey, model } = aiConfig();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  const messages: ChatMessage[] = [];
  if (options.system) messages.push({ role: 'system', content: options.system });
  messages.push({ role: 'user', content: prompt });

  try {
    const response = await fetch(`${baseUrl.replace(/\/+$/, '')}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
      },
      body: JSON.stringify({
        model,
        messages,
        temperature: options.temperature ?? 0.7,
      }),
      signal: controller.signal,
    });

    if (!response.ok) return null;

    const data = (await response.json()) as ChatCompletion;
    const text = data.choices?.[0]?.message?.content;
    return typeof text === 'string' && text.trim() !== '' ? text.trim() : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Ask for JSON and validate it before returning. A bad or unexpected shape
 * yields `null`, never a crash and never an unvalidated object.
 */
export async function askJson<T>(
  prompt: string,
  guard: (value: unknown) => value is T,
  options: AskOptions = {},
): Promise<T | null> {
  const system = [options.system, 'Reply with valid JSON only. No markdown fences, no commentary.']
    .filter(Boolean)
    .join('\n');

  const text = await ask(prompt, { ...options, system });
  if (!text) return null;

  const cleaned = text
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try {
    const value: unknown = JSON.parse(cleaned);
    return guard(value) ? value : null;
  } catch {
    return null;
  }
}

/** Dialogue helper: turn a plain-text reply into short, non-empty lines. */
export async function askLines(prompt: string, options: AskOptions = {}): Promise<string[] | null> {
  const text = await ask(prompt, options);
  if (!text) return null;

  const lines = text
    .split(/\r?\n/)
    .map((line) => line.replace(/^[-*\d.\s]+/, '').trim())
    .filter(Boolean);

  return lines.length > 0 ? lines : null;
}

/* -------------------------------------------------------------- status */

let statusPromise: Promise<boolean> | null = null;

async function fetchWithTimeout(url: string, ms: number, init?: RequestInit): Promise<Response | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Is an AI gateway reachable? Checked once per session and cached.
 *
 * 1. `/__ai_status` says whether a gateway is configured at all. In dev
 *    vite.config.ts serves it; on Vercel api/ai_status.js does. If not
 *    configured, we never touch the network again.
 * 2. Then `GET {base}/models` must answer 2xx.
 *
 * A production build only tries AI when `VITE_AI_ENABLED=1` was set at build
 * time (Vercel). Static hosts like GitHub Pages leave it unset and stay
 * offline with no requests at all.
 */
export function aiAvailable(): Promise<boolean> {
  if (statusPromise) return statusPromise;
  statusPromise = (async () => {
    if (typeof window === 'undefined' || typeof fetch === 'undefined') return false;
    const dev = Boolean(import.meta.env?.DEV);
    if (!dev && env('VITE_AI_ENABLED') !== '1') return false;
    {
      const status = await fetchWithTimeout('/__ai_status', 3000);
      if (!status || !status.ok) return false;
      try {
        const body = (await status.json()) as { configured?: boolean };
        if (!body.configured) return false;
      } catch {
        return false;
      }
    }
    const { baseUrl, apiKey } = aiConfig();
    const models = await fetchWithTimeout(`${baseUrl.replace(/\/+$/, '')}/models`, 8000, {
      headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : {},
    });
    return Boolean(models?.ok);
  })();
  return statusPromise;
}

/** For tests and the "retry AI" button. */
export function resetAiStatus(): void {
  statusPromise = null;
}
