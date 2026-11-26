# Architecture

This is a single Next.js 15 (App Router) application. Public pages, admin UI, and all backend endpoints are served by Next.js Route Handlers under `src/app/api`. Data is stored in MySQL via `mysql2`. Authentication uses JWT cookies (`admin_token`) signed with `JWT_SECRET`. External integrations: Resend (email), GitHub REST API, Vercel Blob (uploads, optional).

Server modules live in `src/lib/server`. Database access is centralized through `DbClient` and helpers in `src/lib/server/sql-utils.ts`. Environment validation is in `src/lib/server/env.ts`.
