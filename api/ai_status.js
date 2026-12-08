// Tells the game whether AI is configured on this deployment, so it stays
// silent (no failed requests) when GEMINI_API_KEY is not set.
export const config = { runtime: 'edge' };

export default function handler() {
  const configured = Boolean(process.env.GEMINI_API_KEY || process.env.AI_API_KEY);
  return new Response(JSON.stringify({ configured }), {
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}
