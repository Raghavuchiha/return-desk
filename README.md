# ReturnDesk

ReturnDesk is a returns portal for a small online store. An Agent creates a product return and submits it for review. A Reviewer approves it with a resolution or rejects it with a reason. The Agent can then complete an approved return.

- [Live application](https://return-desk-omega.vercel.app/login)
- [API health check](https://return-desk-s018.onrender.com/api/health)

| Layer | Technology |
|---|---|
| Frontend | Next.js App Router, React, JavaScript, and Tailwind CSS on Vercel |
| Backend | Express 5 and `pg` on Render |
| Authentication and database | Supabase Auth and PostgreSQL |

**Time spent on the original submission** · Approximately 8–9 hours.

## Run locally

You need Git, Node.js 22.13+ on the 22.x line or a newer supported LTS release, npm, and a Supabase project. You can reuse the existing ReturnDesk database. Use two terminals.

1. Clone the repository.

   ```sh
   git clone https://github.com/Raghavuchiha/return-desk.git
   cd return-desk
   ```

2. In Supabase SQL Editor, run [db/schema.sql](db/schema.sql) first on a fresh project. Apply the [roles and activity migration](db/migrations/001_roles_and_return_activity.sql), then the [photos migration](db/migrations/002_return_photos.sql). Apply each migration once. Run [db/seed.sql](db/seed.sql) only if you want sample returns in a fresh database. For an existing deployment, apply only migrations it is missing.
3. Create `backend/.env` using [backend/.env.example](backend/.env.example). In Supabase, copy the PostgreSQL URI under **Connect → Transaction pooler**. Replace the password placeholder with your database password, URL-encoding special characters in the password. Set the completed URI as `DATABASE_URL`. Set `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` from the same project.
4. From the repository root, start Express.

   ```sh
   cd backend
   npm ci
   npm start
   ```

   Open [localhost:4000/api/health](http://localhost:4000/api/health). If you ran the optional seed on an empty database, expect `{"status":"ok","visibleReturns":30}`.

5. Copy [frontend/.env.example](frontend/.env.example) to `frontend/.env.local`, set the Supabase URL and publishable key, then start Next.js in a second terminal.

   ```sh
   cd frontend
   npm ci
   npm run dev
   ```

   Open the [local sign-in page](http://localhost:3000/login) and use one of the staff accounts configured below. If Express runs at a different URL, set `BACKEND_URL` in `frontend/.env.local` and restart Next.js.

### Staff access

Create the Agent and Reviewer in Supabase Authentication → Users, then copy their user IDs. Assign them in the SQL Editor using the actual IDs:

```sql
INSERT INTO public.staff_roles (user_id, role)
VALUES
  ('<agent-user-uuid>', 'agent'),
  ('<reviewer-user-uuid>', 'reviewer')
ON CONFLICT (user_id) DO UPDATE SET role = EXCLUDED.role;
```

Share staff sign-in credentials privately with authorized reviewers. Use the project’s publishable key for the app configuration and keep the database connection string on the backend.

### Environment variables

| Variable | Where to set it | Purpose |
|---|---|---|
| `DATABASE_URL` | `backend/.env` locally or Render | PostgreSQL connection URI. Required. |
| `PORT` | `backend/.env` locally | Express port. Defaults to `4000`. Render supplies its own port. |
| `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` | Express or Render | Verify bearer tokens against the existing Supabase Auth project. |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Next.js or Vercel | Connect the sign-in form to the same Supabase project. |
| `BACKEND_URL` | `frontend/.env.local` locally or Vercel | Express base URL, including the scheme and with no trailing slash. Defaults to `http://localhost:4000` locally. |

For deployment, use `backend/` as the Render root, with `npm ci` and `npm start`. Use `frontend/` as the Vercel root and configure the frontend variables before building. Set the Render environment variables before deploying the API. Deploy both services from matching code revisions. Keep the database connection string on the backend.

## Workflow and business rules

| Current status | Allowed next status | Edit details | Remove |
|---|---|---|---|
| Open | In Review | Yes | Yes |
| In Review | Approved or Rejected | Yes | |
| Approved | Completed | | |
| Rejected | Final | | Yes |
| Completed | Final | | |

Approval requires **Refund**, **Replacement**, or **Store Credit**. Refund requires a positive amount with up to two decimal places. Replacement and Store Credit have an empty refund amount. Completion retains the chosen resolution. Notes are append-only and available for visible requests at any status.

| Action | Agent | Reviewer |
|---|---|---|
| Browse returns and read or add notes | Yes | Yes |
| Create, edit, submit, complete, or remove eligible returns | Yes | |
| Use the dedicated Reviewer queue | | Yes |
| Approve or reject a return in review | | Yes |
| Upload or replace a product photo during review | Yes | Yes |

A new rejection requires a reason. Existing rejected returns may have a blank reason. Staff can view the saved product photo after review. Each return supports one photo in JPG, PNG, or WebP format, up to 2 MB. The timeline records creation, edits, status changes, notes, and removal.

## API

The local base URL is `http://localhost:4000`. The Next.js app forwards `/api/auth/me`, `/api/returns`, and its subpaths to Express using rewrites. Send the Supabase access token in the `Authorization: Bearer <token>` header for staff endpoints.

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/auth/me` | Return the verified staff identity and role |
| GET | `/api/health` | Confirm Express can query the database |
| GET | `/api/returns` | List visible requests and pagination totals |
| POST | `/api/returns` | Create an Open request with a generated reference |
| GET | `/api/returns/:id` | Fetch a request, chronological notes, and activity history |
| GET | `/api/returns/:id/photo` | Read the product photo as an authenticated staff user |
| PUT | `/api/returns/:id/photo` | Save or replace a JPG, PNG, or WebP product photo during review (2 MB limit) |
| PATCH | `/api/returns/:id` | Update eligible request details |
| POST | `/api/returns/:id/transitions` | Change status, with a resolution for approval or a reason for rejection |
| POST | `/api/returns/:id/notes` | Append a note using `{"body":"…"}` |
| DELETE | `/api/returns/:id` | Soft-remove an eligible request and return `204` |

The list accepts `q`, `status`, `reason`, `sort` (`newest` or `oldest`), `page`, and `pageSize`. For example:

```text
GET /api/returns?q=customer&status=Open&reason=Damaged&sort=oldest&page=1&pageSize=5
```

Missing or invalid credentials use `401`, insufficient permissions use `403`, validation errors use `400`, missing or removed returns use `404`, duplicate live requests or state conflicts use `409`, oversized photo uploads use `413`, and unsupported photo formats use `415`. Error bodies have the shape `{"error":{"code":"…","message":"…"}}`.

## Design decisions and assumptions

- **Data model.** `return_requests` stores the current state, `request_notes` stores append-only notes, `return_activity` stores staff actions, and `return_photos` stores one image per return. `staff_roles` maps Supabase Auth user IDs to Agent or Reviewer. Notes and activity are ordered by timestamp and ID.
- **Server-side authorization.** Express verifies the Supabase access token and checks the staff role before processing protected actions. Photo bytes are served only through the authenticated API.
- **Database-generated reference.** An insert trigger creates a unique reference such as `RET-31` from the row ID. A partial unique index blocks simultaneous live requests for the same order and item, including conflicts caused by edits.
- **State changes are transactional.** The API locks the request row before checking rules for edits, transitions, notes, removal, and photo changes. Activity entries for return and note actions are recorded in the same transaction.
- **Server-side dashboard queries.** PostgreSQL applies the filters, sorting, and pagination. One statement returns the current page and matching count. The dashboard waits 300 ms after input changes and cancels superseded requests.
- **Soft removal and duplicate handling.** Removal sets `removed_at` and hides the row from both list and detail endpoints. A removed Open request keeps its duplicate slot because the brief says the prior request must reach Rejected or Completed before a new one is allowed.
- **Support-agent entry.** Agents record customer contact by email and enter the order and item IDs manually. Recording a resolution tracks the support decision. Fulfillment and payment processing happen outside ReturnDesk.

## Verification

```sh
# From the repository root
(cd backend && npm ci && npm test)
(cd frontend && npm ci && npm run lint && npm run build)
```

The HTTP integration test uses PGlite and a stubbed Supabase Auth endpoint. It covers staff permissions, workflow rules, rejection reasons, activity history, and photo validation and retrieval.

| Live test | Verified result |
|---|---|
| `RET-40` | Agent submitted a return, Reviewer uploaded a PNG and approved a replacement, and Agent completed it. The photo remained visible after reload and completion. |
| `RET-41` | Reviewer rejected the return with a reason. Agent could see the reason and the rejection in the timeline. |
| Signed-out API access | The deployed app returned `401` for protected endpoints. |
| Role-specific controls | Agent had no approve or reject buttons. Reviewer had no New return link. |

A live layout pass at 375px and direct authenticated API role checks against production are pending. API role checks passed in the integration test.
