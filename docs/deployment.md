# Deployment

The app is **one container + one PostgreSQL database + one persistent volume** (for product photos). Run **a single instance**; that is all a one-shop menu needs (the in-memory menu cache and rate limiter are per-instance).

> Status: the repository contains everything needed to deploy and the Docker image has been built and run locally (healthy, migrations, first-admin bootstrap, photo upload, QR, ordering, data surviving a restart). It has **not** been deployed to any host yet. The image is about 1.35 GB.

## What you need

| Thing | Notes |
|---|---|
| A host that runs Docker images or Node | Railway, Render, Fly.io, or any VPS with Docker. Needs **always-on** (not scale-to-zero) because staff keep a live connection open. Avoid pure serverless (e.g. Vercel functions): live updates and file uploads need a long-running server. |
| PostgreSQL 14+ | Managed database from the same host is simplest. Turn on automatic backups. |
| A persistent volume | Mounted at `/data` (photos go to `/data/uploads`). Without it, photos vanish on every deploy. |
| A domain with HTTPS | e.g. `menu.myshop.com`. Most hosts provide the certificate automatically. |

## Environment variables (set on the host, never in git)

| Variable | Value |
|---|---|
| `DATABASE_URL` | Connection string from your database provider |
| `AUTH_SECRET` | New random value: `openssl rand -base64 48` |
| `PUBLIC_BASE_URL` | `https://menu.myshop.com` (**no trailing path**). QR codes use this. |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | First admin. Password 10+ characters. Used only if there are no users yet. |
| `TRUSTED_PROXY_HOPS` | `1` on Railway/Render/Fly/Cloudflare/nginx (one proxy in front). `0` only if the app is exposed directly. |
| `UPLOAD_DIR` | Already `/data/uploads` in the image. Only change if you mount the volume elsewhere. |
| `PORT` | Usually injected by the host; defaults to 3000 |

## Option A: Railway (suggested)

1. Create a project, add the **PostgreSQL** plugin; copy its `DATABASE_URL` into the app's variables (Railway can reference it).
2. Add a service from this repository (it detects the `Dockerfile`).
3. Add a **Volume** to the service, mount path `/data`.
4. Set the variables above. Generate a public domain (or attach your own) and set `PUBLIC_BASE_URL` to it.
5. Deploy. On every start the container runs: database migrations → creates the first admin if none exists → starts the server. Health check: `/api/health`.
6. Open `https://<your-domain>/admin`, log in, and **change nothing else first**: go to *Settings* and set the shop name.

## Option B: any VPS with Docker

```bash
git clone <your repo> && cd <repo>
cat > .env.production <<'EOF'
AUTH_SECRET=...            # openssl rand -base64 48
PUBLIC_BASE_URL=https://menu.myshop.com
ADMIN_EMAIL=owner@myshop.com
ADMIN_PASSWORD=...         # 10+ characters
EOF
docker compose --env-file .env.production up -d --build
```

Put a reverse proxy (Caddy is the easiest) in front for HTTPS, e.g. a `Caddyfile` of `menu.myshop.com { reverse_proxy localhost:3000 }`, and keep `TRUSTED_PROXY_HOPS=1` (change the value in `docker-compose.yml`; it ships as `0`). Streaming must not be buffered: Caddy does this by default; for nginx add `proxy_buffering off;` for `/api/admin/events`.

## After the first deploy: checklist

1. `https://<domain>/api/health` returns `{"ok":true,"db":true}`.
2. Log in at `/admin`. The **QR codes** page must show **no yellow warning**; then download and print the QR.
3. Add your real categories, products and photos (Products page). Delete the demo items if you seeded any.
4. **Real-device test**: scan the printed QR with an iPhone and an Android phone, place an order, and watch it appear on the shop tablet; accept → preparing → ready → completed. Check the token and the customer's status page.
5. On the tablet, tap **Sound off** once to turn sound on (browsers require a tap), and **Notifications** if wanted. Keep the dashboard open.
6. Confirm uploads survive a redeploy (upload a photo, redeploy, check it still shows).
7. Confirm database backups exist and know how to restore them.

## Day-to-day operations

- **Forgot the admin password**: run in the container/host shell
  `ADMIN_EMAIL=owner@myshop.com ADMIN_PASSWORD='new long passphrase' npm run admin:create -- --reset`
- **Pause ordering** (closed, too busy): dashboard → *Orders: ON* → confirm. The menu stays visible.
- **Update the app**: push to the repository / redeploy. Migrations run automatically and are safe to repeat.
- **Logs**: errors are one JSON line each with a `requestId`; customers see the same short id if something fails (`Reference: ...`).
- **Backups**: database (provider snapshots) and the `/data/uploads` volume.
- **Moving the site to a new domain**: update `PUBLIC_BASE_URL`, then **reprint the QR codes**.

## Security notes

- Secrets only in host environment variables. `.env` is git-ignored; `.env.example` has placeholders only.
- HTTPS is required in production (HSTS is sent). Session cookies are `HttpOnly`, `SameSite=Lax`, and `Secure` whenever `PUBLIC_BASE_URL` is https.
- If you ever suspect the admin password leaked: reset it (above) and change `AUTH_SECRET`, which signs out everyone.
- Set `TRUSTED_PROXY_HOPS` correctly, or the rate limiter will either be bypassable (too low) or lump all customers together (`0` behind a proxy).
- The container runs as an unprivileged user and has a built-in health check.

## Troubleshooting

| Symptom | Likely cause |
|---|---|
| Customers can't place orders, message says ordering is paused | *Orders: PAUSED* is on, in the dashboard header or Settings |
| QR page warns about "localhost" or "not secure" | `PUBLIC_BASE_URL` is wrong or not https |
| Photos disappear after a redeploy | No persistent volume at `/data` |
| New orders don't appear instantly; the dashboard says "Updating every 5 s" | A proxy is buffering the live stream. Orders still arrive (polling), but fix the proxy (see above) |
| Everyone gets "Too many attempts" | `TRUSTED_PROXY_HOPS` is `0` while behind a proxy (all customers look like one visitor) |
| Build fails fetching fonts | The build needs internet access (Geist font is downloaded at build time) |
| Nobody can log in on a fresh deploy | `ADMIN_EMAIL`/`ADMIN_PASSWORD` weren't set at first start; run `npm run admin:create` |
