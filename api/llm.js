// Vercel Edge Function: the production twin of the Vite dev proxy.
//
// The browser calls /llm/models and /llm/chat/completions (vercel.json rewrites
// them here). This function adds the Gemini key on the server, so the key is
// never in the JavaScript bundle. Set GEMINI_API_KEY in the Vercel dashboard
// (Settings > Environment Variables), never in a VITE_* variable.
export const config = { runtime: 'edge' };

const UPSTREAM = 'https://generativelanguage.googleapis.com/v1beta/openai';
const ALLOWED = new Set(['models', 'chat/completions']);
const MAX_BODY = 16 * 1024; // the game's prompts are small
const MAX_TOKENS = 600;

function json(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

export default async function handler(request) {
  const key = process.env.GEMINI_API_KEY || process.env.AI_API_KEY;
  if (!key) return json(503, { error: 'AI is not configured on this deployment.' });

  const url = new URL(request.url);
  const path = (url.searchParams.get('path') || '').replace(/^\/+|\/+$/g, '');
  if (!ALLOWED.has(path)) return json(404, { error: 'Unknown AI endpoint.' });

  const base = (process.env.FREELLMAPI_URL || UPSTREAM).replace(/\/+$/, '');
  const headers = { Authorization: `Bearer ${key}` };

  if (path === 'models') {
    if (request.method !== 'GET') return json(405, { error: 'Use GET.' });
    const upstream = await fetch(`${base}/models`, { headers });
    return new Response(upstream.body, {
      status: upstream.status,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    });
  }

  if (request.method !== 'POST') return json(405, { error: 'Use POST.' });
  const text = await request.text();
  if (text.length > MAX_BODY) return json(413, { error: 'Request too large.' });
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    return json(400, { error: 'Invalid JSON.' });
  }
  // Only the configured model, short answers, no streaming: keeps the key
  // from being used as a general-purpose free LLM by strangers.
  body.model = process.env.AI_MODEL || body.model;
  body.max_tokens = Math.min(Number(body.max_tokens) || MAX_TOKENS, MAX_TOKENS);
  body.stream = false;

  const upstream = await fetch(`${base}/chat/completions`, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return new Response(upstream.body, {
    status: upstream.status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}
