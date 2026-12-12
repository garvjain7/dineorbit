# DineOrbit project handoff

Use this file to resume work in a new chat. Read `AGENTS.md` for the governing product rules and `DESIGN.md` only when changing visual design. The supplied `reference/` folder is read-only; `reference/spec.docx` describes the promo reel and `reference/frames/` contains the sampled frames. Build the usable functions described there, never copy the reel's visual style or branding.

## Product and architecture

- Frontend-only restaurant service demo. React + TypeScript strict, Vite, Tailwind tokens, Zustand, React Router, Vitest, Playwright, ESLint. No backend/database; event log + localStorage + BroadcastChannel sync is same-browser only.
- Opening `/` redirects to unified staff login. QR menu routes redirect to `/menu`. Guest menu browsing is open; clicking Place order as a guest opens an email/mobile verification modal. A serverless endpoint mails an OTP and keeps the challenge in process memory for five minutes; verified checkout continues placing the order.
- One shared staff login form uses a public user ID and password. Each account maps to an internal account ID used by events and authorization. Never render internal IDs in user-facing UI. Demo authentication is client-side and is not production-secure.
- Roles have different access. Waiter inbox/floor, Cook kitchen, Manager floor/menu/tables/stations, Admin is a separate role. On 2026-12-05 the user explicitly clarified Admin must not share Manager's landing route and Admin controls will be built later. `AGENTS.md` now says `/admin` is Admin's separate home, with Admin controls/access to other staff screens deferred.
- Order path from the spec: guest order → waiter inbox → waiter sends to kitchen → station tickets → cook marks ready → waiter sees ready-to-serve → waiter marks served → guest status updates. Status should be visible to the relevant role, with cross-screen update notices.
- The guest must enter and confirm a numeric table number in the cart before placing the order. QR references only open the menu and must not prefill the order table or start a visit. Current selector maps the number to the Nth active table, which is provisional and can renumber after a table is archived; replace with a stable data-backed table number before treating as finished. Customer contact data stays in component memory; OTP challenges live in server memory and expire after five minutes. Configure `EMAIL_USER` and `EMAIL_APP_PASSWORD` as server environment variables.

## Current implementation

- Guest menu, dish sheet, cart, numeric table input, order confirmation/tracking.
- Shared login page with demo accounts and role routing exists. Staff workspaces exist for waiter, kitchen, and manager. Most manager administration screens remain incomplete/placeholders.
- Same-browser event sync and selectors are in core. Recent code adds `LiveUpdateToast` for order arrival, kitchen handoff/completion, waiter service, and guest-facing updates; KDS keeps completed tickets visible.
- Important current mismatch to fix next: `AGENTS.md` was just updated to require Admin's `/admin` landing, but `src/App.tsx` still sends Admin to `/manager`, does not handle `/admin`, and `roleCan` currently gives Admin access to manager/staff routes. Implement the route boundary when resuming; Admin controls themselves are deferred.
- The app contains substantial uncommitted work from earlier stages. Do not reset/revert unrelated changes. There has been no commit for this work.

## Latest checks and known limits

- Most recent `npm run build`: passed; bundle was about 100 KB gzip, within the AGENTS.md 180 KB budget.
- Most recent `npm run lint`: passed.
- Unit tests last passed 24 tests before the newest live-update toast changes; rerun them when verification is requested. Playwright has not been reliably verified in this environment.
- Internal IDs are hidden from rendered screens, but are present in client-side application/session state; this prototype cannot keep them secret from someone inspecting the browser.

## Working constraints

- Follow current `AGENTS.md`; it was explicitly updated by the user for the separate Admin route. Do not edit `AGENTS.md` again unless asked. Do not edit `DESIGN.md` palette or anything under `reference/`.
- Dynamic data, selector-only feature reads, event-sourced state, no hardcoded restaurant/table/station/dish/staff assumptions. Keep internal IDs out of visible copy.
- Keep changes focused, preserve unrelated uncommitted work, and report what checks actually ran. No UI redesign inspired by the reel.

## Likely next steps

1. Align `/admin` routing and role access with the latest AGENTS.md without building Admin controls yet.
2. Complete waiter and kitchen state transitions/notifications, then test cross-tab behavior.
3. Continue the guest journey after order placement (progress, help, bill, split/tip/payment, receipt, rating) and owner tools per AGENTS.md.
4. Replace the provisional table-number ordinal with stable editable table-number data.
