# DineOrbit project handoff

Use this file to resume work in a new chat. Read `AGENTS.md` for governing product and engineering rules and `DESIGN.md` before changing visual design. `reference/` is read-only; its screenshots guide function and flow, not branding or visual copying. Keep Admin work at the end of the planned build sequence, as the user directed.

## Product and architecture

- DineOrbit is a restaurant operations and guest ordering demo. The restaurant name is editable demo data; the product is DineOrbit. No third-party branding is used.
- Stack: React, TypeScript strict, Vite, Tailwind design tokens, Zustand, React Router, Vitest, Playwright, and ESLint.
- Restaurant state uses the append-only client-side event log, localStorage, and BroadcastChannel. Staff/order synchronization is same-browser only; do not imply cross-device restaurant sync.
- The user explicitly requested limited serverless email routes despite the frontend-only prototype scope in `AGENTS.md`: `/api/guest-otp` sends and verifies checkout OTPs, and `/api/guest-bill` sends an itemized bill email. These routes use server-only `EMAIL_USER` and `EMAIL_APP_PASSWORD`; credentials are ignored by Git. No restaurant/customer database or customer account store was added.
- The user explicitly requested Supabase Realtime for the mini-games only. Public Broadcast channels and Presence provide temporary six-character rooms. Restaurant orders and staff state do not go to Supabase. Frontend uses only the publishable key; no Supabase Auth or SQL schema is used.
- Payments are simulated. The game host validates moves in the browser; this is demo-level validation, not server-enforced security.

## Routes and roles

- `/` opens unified staff login at `/login`.
- QR routes open `/menu` directly; QR references do not set the ordering table or create a visit. The guest enters and confirms the numeric table in the cart before placing an order.
- `/login` uses one shared demo staff login and routes Waiter to `/staff`, Cook to `/kitchen`, Manager to `/manager`, and Admin to `/admin`.
- Waiters can see the full floor and order inbox; table responsibility does not limit visibility. Cooks see their station tickets. Manager access is limited by the role table in `AGENTS.md`.
- `/admin` is a separate Admin landing page. It currently explains that Admin controls are deferred; do not substitute the Manager route or start Admin controls until earlier role work is complete.
- Guest checkout has no customer account. The guest provides mobile and email, verifies the email OTP, and customer details stay in component memory rather than the event log or browser storage.

## Current implementation

### Guest flow

- Menu, dish sheet, cart, table confirmation, email OTP checkout, order confirmation, live order status, help requests, bill review/split/tip, demo payment, receipt, and optional rating are implemented.
- Table service phases follow explicit events: confirmed visit with no order → ORDERING; order placed → WAITING; sent to kitchen → COOKING; all tickets done → READY; waiter marks served → EATING; staff marks meal finished → SITTING; bill request or first payment → BILL; all shares paid → PAID. Only `TABLE_CLEARED` returns the table to FREE. Help is an independent overlay. Durations are indicators, never evidence of departure or completion.
- During the wait, the guest can open Wi-Fi details in a bottom sheet, view rewards, play the spice quiz or mini-games, rate, or request the bill. The persistent order status and “Need something?” control remain visible while the visit is active.
- The bill page supports full or split payment and demo payment methods. A successful demo payment sends an itemized bill copy to the guest's verified email. Cash requests are labeled pending until waiter confirmation. Email delivery failure can be retried without paying again.
- The bill email is rendered from a React component to email-safe static HTML on the server. It includes a DineOrbit-branded receipt card, detailed totals, payment status, and the full explanatory email copy. It is not an interactive React app inside the email client.
- Email credentials are configured as server environment variables `EMAIL_USER` and `EMAIL_APP_PASSWORD`; `.env.example` contains placeholders. Do not read or commit `.env` values. For hosted deployment set both variables in the serverless environment.

### Staff and management

- Staff login and role routing are implemented. Waiter workspace includes inbox/floor actions; Kitchen screen displays station tickets; Manager has floor and management screens. Check each action against the role table before extending it.
- Manager is distinct from Admin. Admin landing exists, but Admin management controls are deferred.

### Mini-games

- Tic-Tac-Toe, 4×4 Memory Match, and Rock Paper Scissors share a pure game-rules module independent of React and Supabase transport. Single-player remains local and does not require Supabase.
- Online flow supports create/join, six-character room codes, waiting, Presence, snapshots, move validation, disconnect/reconnect, and cleanup. Memory snapshots redact unrevealed cards. RPS choices are encrypted to the host and only revealed once both players submit.
- Multiplayer is temporary public-room demo behavior. Anyone who knows a code may try to join; the host browser is authoritative but not trusted. Do not claim secure anti-cheat or durable room history.

## Known gaps and limits

- The guest table number currently maps to the Nth active table (`selectTableByNumber`); it is not stable if tables are archived or reordered. Replace it with explicit, editable table-number data before treating the flow as finished.
- OTP challenges are in server process memory for five minutes. A serverless cold start or different function instance may not share the challenge; production-grade OTP needs shared server-side state later.
- No real payment processing, persistent customer accounts, general backend, or database exists. Only OTP and bill email use serverless endpoints; Supabase is limited to mini-game room communication.
- Cross-device mini-game synchronization is demo-level. Public channels and client-authoritative validation are not access control.
- Admin controls are deferred until the final planned phase. Review manager feature completeness and role access against `AGENTS.md` before moving to Admin.
- The HTML email layout uses inline styles and should be visually checked in common email clients; clients may render transforms, shadows, and decorative edges differently.

## Latest verification and repository state

- Last known build and lint pass. Production JS bundle was about 177.5 KB gzip, under the 180 KB project budget but close to it.
- The two-browser Playwright Realtime test passed: two independent browser contexts joined one room and synchronized a Tic-Tac-Toe move. It requires real network access and configured Supabase variables.
- The last full Vitest run had 28 passing tests and one failing existing floor-priority assertion in `tests/core.test.ts` (`BILL` expected, `HELP` received). Resolve the selector/test expectation against the lifecycle rule before calling the full suite green.
- Latest pushed commit: `2737b08` on `main` (`feat: expand guest, staff, and realtime demo flows`). At the time of that push, the worktree was clean and `origin/main` matched.

## Next work, in order

1. Resolve the floor-state priority test and confirm HELP remains an overlay while bill phase is represented correctly.
2. Replace ordinal table-number mapping with stable table-number data and update QR/table behavior accordingly.
3. Continue guest and staff flow QA, including bill email rendering/delivery and the persistent Back/Need Something behavior on relevant screens.
4. Finish the remaining Manager work allowed by the role table.
5. Build Admin controls last, after the user provides their scope.

## Working constraints

- Follow current `AGENTS.md`; do not edit it unless the user explicitly asks. Do not edit the `DESIGN.md` palette or `reference/`.
- Keep features reading through selectors, totals and timers in core, and state changes event-driven. Avoid hardcoded table, dish, station, staff, and restaurant assumptions.
- Keep secrets out of frontend code and Git. Only `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` belong in browser configuration; Gmail credentials remain server-only.
- Keep changes focused, do not revert unrelated user work, and report checks that actually ran.
