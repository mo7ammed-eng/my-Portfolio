# Deployment

Deploy to Vercel. Required environment variables are listed in `.env.example`. Provision a MySQL database and set `DATABASE_URL`. Set `JWT_SECRET` (32+ chars), `ADMIN_EMAIL`, and optional `RESEND_API_KEY`, `GITHUB_TOKEN`, `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `GITHUB_REDIRECT_URI`, `BLOB_READ_WRITE_TOKEN`, `COMING_SOON_PASSWORD`.

Run locally:
- `npm ci`
- `npm run typecheck`
- `npm run lint`
- `npm test`
- `npm run build`
- `npm run dev`

Do not commit secrets. Rotate any previously exposed credentials.
