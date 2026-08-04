# SpotlightPR CMS (`spotlight-pr-cms`)

Production-ready lightweight CMS for the SpotlightPR blog.

- **Admin UI:** `https://superadmin.spotlightpr.io`
- **Public site consumer:** `https://spotlightpr.io`
- **Stack:** React + TypeScript + Vite · Cloudflare Workers · Workers Static Assets · D1 · R2 · TipTap

This repository is **completely separate** from the public website (`spotlight-pr-second`). Do not merge them.

---

## Architecture

```
superadmin.spotlightpr.io
        │
        ▼
 React Admin SPA  (Workers Static Assets)
        │
        ▼
 Cloudflare Worker API
        │
        ├── D1  (users, sessions, articles, media metadata)
        └── R2  (article images / cover images)
```

Public read-only APIs are exposed on the same Worker so the website can later set `VITE_BLOG_API_URL` to this origin.

---

## Prerequisites

- Node.js 20+ (22+ recommended)
- npm 10+
- Cloudflare account
- Wrangler CLI (installed as a project devDependency)

```bash
node -v
npm -v
```

---

## 1. Installation

```bash
git clone https://github.com/lead-head-product/SuperAdmin_SpotlightPR.git
cd SuperAdmin_SpotlightPR
npm install
cp .dev.vars.example .dev.vars
```

Edit `.dev.vars` and set strong random secrets:

```bash
openssl rand -hex 32   # SESSION_SECRET
openssl rand -hex 24   # BOOTSTRAP_SECRET
```

---

## 2. Local development

### Apply local D1 migrations

```bash
npm run db:migrate:local
```

### Start Vite + Worker together

```bash
npm run dev
```

- Admin SPA: [http://localhost:5173](http://localhost:5173)
- Worker API: [http://localhost:8787](http://localhost:8787)
- Vite proxies `/api` and `/media` to the Worker

### Create the first admin (local)

**Option A — bootstrap UI**

1. Open http://localhost:5173/login  
2. Click **Create first admin**  
3. Enter name, email, password (≥ 10 chars), and the `BOOTSTRAP_SECRET` from `.dev.vars`

**Option B — CLI**

```bash
npm run create-admin -- --email admin@example.com --password 'your-long-password' --name 'Admin'
```

Then sign in at `/login`.

---

## 3. D1 database (Cloudflare)

Already provisioned and wired in `wrangler.jsonc`:

| Field | Value |
|-------|--------|
| Name | `spotlightpr-cms-db` |
| ID | `4edb713b-1a3f-4091-a7b0-a09e8a54c1d8` |
| Binding | `DB` |

If you ever need a new database:

```bash
npx wrangler d1 create spotlightpr-cms-db
```

---

## 4. R2 bucket

Already provisioned and wired in `wrangler.jsonc`:

| Field | Value |
|-------|--------|
| Name | `spotlightpr-blog-media` |
| Binding | `MEDIA` |

If you ever need a new bucket:

```bash
npx wrangler r2 bucket create spotlightpr-blog-media
```

---

## 5. Configure bindings

`wrangler.jsonc` is preconfigured for production resources:

| Binding | Type | Resource | Notes |
|--------|------|----------|--------|
| `DB` | D1 | `spotlightpr-cms-db` | ID already set |
| `MEDIA` | R2 | `spotlightpr-blog-media` | Bucket already set |
| `ASSETS` | Static Assets | `dist/client` | Built from Vite |

**Vars** (non-secret, in `wrangler.jsonc`):

| Variable | Purpose | Production value |
|----------|---------|------------------|
| `PUBLIC_SITE_ORIGIN` | CORS + canonical URLs | `https://spotlightpr.io` |
| `ADMIN_ORIGIN` | CORS for admin SPA origin | `https://superadmin.spotlightpr.io` |
| `MEDIA_PUBLIC_BASE` | Optional absolute media base | leave empty to use `/media/...` |

**Secrets** (never commit):

```bash
npx wrangler secret put SESSION_SECRET
npx wrangler secret put BOOTSTRAP_SECRET
```

---

## 6. Run D1 migrations

**Local:**

```bash
npm run db:migrate:local
```

**Remote (production):**

```bash
npm run db:migrate:remote
```

Migration files live in `migrations/`.

---

## 7. Create the first admin (production)

After deploy + remote migrations:

**Option A — one-time HTTP bootstrap** (only works when `users` table is empty):

```bash
curl -X POST https://superadmin.spotlightpr.io/api/auth/bootstrap \
  -H 'Content-Type: application/json' \
  -d '{
    "name": "Admin",
    "email": "admin@yourdomain.com",
    "password": "choose-a-long-password",
    "bootstrapSecret": "YOUR_BOOTSTRAP_SECRET"
  }'
```

**Option B — remote CLI:**

```bash
npm run create-admin:remote -- --email admin@yourdomain.com --password 'choose-a-long-password' --name 'Admin'
```

Then log in at https://superadmin.spotlightpr.io

After the first admin exists, bootstrap returns `409` and can be ignored. You may rotate or remove `BOOTSTRAP_SECRET`.

Admins create more users via **Users → New User**.

---

## 8. Deploy

```bash
npm run build
npx wrangler deploy
# or
npm run deploy
```

D1 (`spotlightpr-cms-db`) and R2 (`spotlightpr-blog-media`) are already configured in `wrangler.jsonc`.

---

## 9. Attach custom domain `superadmin.spotlightpr.io`

1. In Cloudflare Dashboard → **Workers & Pages** → `spotlight-pr-cms` → **Settings** → **Domains & Routes**
2. Add custom domain: `superadmin.spotlightpr.io`
3. Ensure DNS for `superadmin` is on the same Cloudflare zone as `spotlightpr.io` (proxied)
4. Wait for TLS certificate provisioning

Alternatively:

```bash
npx wrangler domains add superadmin.spotlightpr.io
```

(Use the dashboard if the CLI command differs for your account plan.)

---

## 10. Required environment / secrets checklist

| Name | Where | Required |
|------|-------|----------|
| `SESSION_SECRET` | Wrangler secret / `.dev.vars` | Yes |
| `BOOTSTRAP_SECRET` | Wrangler secret / `.dev.vars` | Yes for first admin via bootstrap |
| `PUBLIC_SITE_ORIGIN` | wrangler vars | Yes |
| `ADMIN_ORIGIN` | wrangler vars | Yes |
| `DB` binding | wrangler D1 | Yes |
| `MEDIA` binding | wrangler R2 | Yes |

---

## 11. Public API endpoints

No authentication. Only **published** articles. Never returns drafts, ready articles, password hashes, or sessions.

### Simplified API (this CMS)

#### `GET /api/public/articles?page=1&limit=20&category=Blog`

```json
{
  "data": [
    {
      "id": "uuid",
      "slug": "example-article",
      "title": "Example",
      "excerpt": "…",
      "author": "Jane",
      "category": "Blog",
      "featuredImage": { "url": "/media/blog/2026/08/….webp", "alt": "…" },
      "coverImage": { "url": "/media/blog/2026/08/….webp", "alt": "…" },
      "publishedAt": "2026-08-04T12:00:00.000Z",
      "updatedAt": "2026-08-04T12:00:00.000Z"
    }
  ],
  "meta": { "page": 1, "limit": 20, "total": 1, "totalPages": 1 }
}
```

#### `GET /api/public/articles/:slug`

Returns one published article including `contentHtml`, `seoTitle`, `seoDescription`, `canonicalUrl`, `socialImage`.

### Compatibility API (existing spotlightpr.io client)

The public website already calls:

- `GET /api/v1/posts?page=1&limit=9&category=…`
- `GET /api/v1/posts/:slug`

These are implemented with the same published-only rules and camelCase JSON the SPA expects.

Also available:

- `GET /blog-sitemap.xml`
- `GET /rss.xml`
- `GET /media/*` — images from R2

### Wire the public website

On the public site, set:

```bash
VITE_BLOG_API_URL=https://superadmin.spotlightpr.io
```

(or a dedicated API hostname if you add one later).

---

## 12. Private admin API

All require session cookie (`sp_session`, HttpOnly, Secure in production, SameSite=Lax).

| Method | Path | Who |
|--------|------|-----|
| POST | `/api/auth/login` | public |
| POST | `/api/auth/logout` | auth |
| GET | `/api/auth/me` | auth |
| POST | `/api/auth/bootstrap` | one-time |
| GET/POST | `/api/admin/articles` | auth |
| GET/PUT/DELETE | `/api/admin/articles/:id` | auth + ACL |
| POST | `/api/admin/articles/:id/status` | auth + ACL |
| GET/POST | `/api/admin/media`, `/upload` | auth |
| DELETE | `/api/admin/media/:id` | admin |
| GET/POST | `/api/admin/users` | admin |
| PATCH | `/api/admin/users/:id` | admin |

Authorization is enforced **in the Worker**. Authors receive HTTP **403** for forbidden operations even if they call the API directly.

---

## 13. User permission model

### Admin

- Create / edit / delete any article  
- Publish / unpublish / return to draft  
- Edit published articles  
- Manage users (create, disable)  
- Manage media  

### Author

- Create articles  
- Edit **own drafts only**  
- Upload images / save drafts  
- Submit draft → `ready` (then read-only for author)  
- **Cannot** delete, publish, unpublish, edit others’ articles, edit published/ready, or manage users  

### Article workflow

```
draft → (author/admin) ready → (admin) published
admin can also: ready → draft, published → draft
```

---

## 14. Article editor & storage

- TipTap rich text with H1–H3, bold, italic, lists, links, blockquotes, undo/redo, **inline images**
- Images upload via Worker → R2 (`blog/YYYY/MM/<uuid>.<ext>`)
- Cover image is separate from body images
- Stored fields: `content_json` (TipTap) + `content_html` (sanitized HTML for the public site)
- Slug auto-generated from title; editable before publish; unique; no `/blog/` prefix

---

## 15. Scripts

```bash
npm run dev                 # Vite + wrangler dev
npm run build               # typecheck + Vite build → dist/client
npm run typecheck
npm run test
npm run lint
npm run deploy              # build + wrangler deploy
npm run db:migrate:local
npm run db:migrate:remote
npm run create-admin -- --email … --password … --name …
npm run create-admin:remote -- --email … --password … --name …
```

---

## 16. Repository structure

```
src/
  admin/          # React SPA
  worker/         # Cloudflare Worker (Hono)
  shared/         # types, permissions, slug, HTML sanitize
migrations/       # D1 SQL migrations
public/           # static assets for SPA
scripts/          # create-admin CLI
wrangler.jsonc
vite.config.ts
package.json
```

---

## 17. Security notes

- Passwords: PBKDF2-SHA256 (100k iterations; Cloudflare Workers Web Crypto max), never plaintext  
- Sessions: opaque token in HttpOnly cookie; only SHA-256 hash stored in D1  
- No auth tokens in `localStorage`  
- Parameterized D1 queries  
- HTML sanitization allowlist server-side  
- Image magic-byte validation; no SVG; 5 MB limit  
- Mass-assignment protection (status/role not accepted on article create/update body)  
- CORS: public origins for public API; credentialed only for admin origin  

---

## 18. Manual Cloudflare checklist (after clone)

1. `npm install`  
2. D1 + R2 are already configured (`spotlightpr-cms-db`, `spotlightpr-blog-media`)  
3. Set secrets `SESSION_SECRET`, `BOOTSTRAP_SECRET`  
4. Confirm vars `PUBLIC_SITE_ORIGIN`, `ADMIN_ORIGIN`  
5. `npm run db:migrate:remote`  
6. `npm run deploy`  
7. Attach domain `superadmin.spotlightpr.io`  
8. Create first admin (bootstrap or `create-admin:remote`)  
9. Log in, create Author, create article, publish, hit public API  

---

## License

Private — SpotlightPR / lead-head-product.
