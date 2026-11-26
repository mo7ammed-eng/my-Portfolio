# Vercel Deployment

## Import
- Import the GitHub repository into Vercel.
- Project root: repository root.
- Framework preset: Next.js (auto-detected).

## Build settings
- Install command: `npm ci`
- Build command: `npm run build`
- Node.js version: 20.x or newer (package engines: >=20.0.0)

## Environment variables (Node mode)
Required:
- BACKEND_DRIVER=node
- DATABASE_URL
- JWT_SECRET
- ADMIN_EMAIL

Optional:
- NEXT_PUBLIC_SITE_URL
- NEXT_PUBLIC_WHATSAPP_NUMBER
- NEXT_PUBLIC_RESUME_URL
- NEXT_PUBLIC_GITHUB_USERNAME
- NEXT_PUBLIC_GOOGLE_VERIFICATION
- NEXT_PUBLIC_BING_VERIFICATION
- RESEND_API_KEY
- COMING_SOON_PASSWORD
- GITHUB_TOKEN
- GITHUB_CLIENT_ID
- GITHUB_CLIENT_SECRET
- GITHUB_REDIRECT_URI
- BLOB_READ_WRITE_TOKEN
- UPSTASH_REDIS_REST_URL
- UPSTASH_REDIS_REST_TOKEN
- LARAVEL_ALLOW_PRIVATE (default false)

## Database
- Provision MySQL (e.g. PlanetScale, Railway, or Vercel Marketplace).
- Set DATABASE_URL to a mysql:// or mysql2:// URL.
- Run migrations against the staging database first.

## Redis
- Configure Upstash Redis and set UPSTASH_REDIS_REST_URL/TOKEN for distributed rate limiting.

## Blob
- Configure Vercel Blob and set BLOB_READ_WRITE_TOKEN for uploads.

## Domain
- Set NEXT_PUBLIC_SITE_URL to the production domain (https://mohammedwaleed.dev).

## Preview verification
- Deploy preview.
- Verify `/`, `/about`, `/projects`, `/contact`, `/open-source`, `/admin/login`.
- Verify API routes return 200/expected shapes.
- Check browser console and network.

## Troubleshooting
- Build fails on TypeScript: run `npm run typecheck`.
- Missing env: check Vercel environment variable list.
- DB connection: verify DATABASE_URL protocol and credentials.
- Uploads 503: set BLOB_READ_WRITE_TOKEN.