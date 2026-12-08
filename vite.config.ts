import { fileURLToPath, URL } from 'node:url';
import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');

  // Server-side AI key. It is added by the dev proxy below and never reaches
  // the browser or the built bundle (unlike any VITE_* variable).
  // Put GEMINI_API_KEY (or AI_API_KEY) in `.env.local`, which git ignores.
  const serverKey = env.GEMINI_API_KEY || env.AI_API_KEY || '';

  // The game asks this endpoint whether an AI gateway is configured before it
  // makes any AI request, so an unconfigured setup stays silent (no failed
  // network calls, no console errors) and goes straight to offline content.
  const aiConfigured = Boolean(serverKey || env.FREELLMAPI_URL || env.VITE_AI_API_KEY);
  const aiStatusPlugin = {
    name: 'decodify-ai-status',
    configureServer(server: { middlewares: { use: (path: string, fn: (req: unknown, res: { setHeader: (k: string, v: string) => void; end: (body: string) => void }) => void) => void } }) {
      server.middlewares.use('/__ai_status', (_req, res) => {
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ configured: aiConfigured }));
      });
    },
  };

  return {
    plugins: [aiStatusPlugin],
    // Relative base keeps the build portable: Vercel, Netlify, GitHub Pages,
    // or even opening `dist/index.html` from disk all work.
    base: './',
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
      },
    },
    server: {
      port: 5173,
      open: false,
      proxy: {
        // Optional AI track: lets the browser reach a local OpenAI-compatible
        // gateway (FreeLLMAPI) without CORS. The base game never calls it.
        // Set FREELLMAPI_URL in `.env.local` to point at your gateway.
        '/llm': {
          target: env.FREELLMAPI_URL || 'http://localhost:3001',
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/llm/, ''),
          ...(serverKey ? { headers: { Authorization: `Bearer ${serverKey}` } } : {}),
        },
      },
    },
    build: {
      target: 'es2022',
      assetsInlineLimit: 0,
    },
  };
});
