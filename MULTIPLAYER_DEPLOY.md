# CORKED Multiplayer Deployment (Vercel + Poki)

CORKED uses a single authoritative Node.js WebSocket server (`server/index.ts`) that serves **both** your independent Vercel site and future Poki static builds (with cross-play between them).

## 1. Deploy the WebSocket Server (Render — Free Tier)
1. Go to [Render](https://render.com) → **New +** → **Blueprint** and select this GitHub repo.
2. Render auto-detects `render.yaml` and deploys `corked-mp-server` with health checks on `/api/health`.
3. Copy your Render service URL, e.g. `https://corked-mp-server.onrender.com`.
   - Your WebSocket endpoint is `wss://corked-mp-server.onrender.com/ws`.

*(Alternative: deploy the included `Dockerfile` on Railway or Fly.io — both expose port `3001` over TLS `wss://.../ws`.)*

## 2. Connect Your Vercel Deployment
1. Open your project in the **Vercel Dashboard** → **Settings** → **Environment Variables**.
2. Add:
   - **Key**: `VITE_MP_SERVER_URL`
   - **Value**: `wss://corked-mp-server.onrender.com/ws`
3. Trigger a **Redeploy** on Vercel.

## 3. Poki Static Bundle Build
When building a zip for Poki (relative asset paths, connecting to the same multiplayer server):
```bash
POKI_BUILD=1 VITE_MP_SERVER_URL=wss://corked-mp-server.onrender.com/ws npm run build
```
Upload the generated `dist/` folder to Poki.

## Quick Runtime Test Override
You can also test any WebSocket backend on an existing Vercel build without redeploying by appending `?mpServer=wss://your-server-url/ws` to the URL.
