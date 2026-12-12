# DineOrbit

A restaurant ordering and operations demo. The app uses a local append-only event log, browser storage, and same-browser tab sync. Small serverless endpoints send and verify guest email OTPs and email itemized bill copies; they do not process payments or store customer accounts. Staff sign-in remains a fixed demo credential check in the client, not production authentication.

## Run locally

- Use Node `24.13.0` (see `.nvmrc`).
- Run `npm install` and `npm run dev`.
- Run `npm run build`, `npm test`, `npm run e2e`, and `npm run lint` for checks.

## Deploy

Build with `npm run build` and deploy `dist/` to Vercel or Netlify. The checked-in rewrite files route SPA paths to `index.html`.

## Demo staff credentials

| Role | User ID | Password |
| --- | --- | --- |
| Admin | `admin` | `admin-demo` |
| Manager | `manager` | `manager-demo` |
| Waiter 1 | `waiter.north` | `north-demo` |
| Waiter 2 | `waiter.south` | `south-demo` |
| Cook | `cook.hot` | `hot-demo` |
| Cook | `cook.drinks` | `drinks-demo` |

These credentials are seeded in `src/data/staff.ts` for local demo use. Every waiter sees the full floor and order inbox; Cook accounts are scoped to assigned stations. The app root opens the unified staff login. QR menu routes open `/menu`; guests verify their email and provide a mobile number at checkout. OTPs are sent using the configured Gmail app password and kept in server memory for five minutes. The OTP itself and customer details are never written to the event log or browser storage.

For local development and deployment, set `EMAIL_USER` and `EMAIL_APP_PASSWORD` in the server environment. Use a Gmail app password, not the account password. These variables power both OTP delivery and itemized bill emails. After a demo payment, the bill copy is sent to the verified email; if sending fails, the guest can retry without paying again. Bill email content is generated per request and customer contact details are not added to the demo event log or database. Never add real credentials to source control. A successful SMTP send means the provider accepted the message; only a later delivery report can establish whether a mailbox ultimately received it.

## Cross-device guest mini-games

The waiting screen includes Tic-Tac-Toe, 4 × 4 Memory Match, and Rock Paper Scissors. Single-player mode runs locally and does not need Supabase. Two-player rooms use Supabase Realtime Broadcast for game messages and Presence for online players; they do not use a database table, account, customer record, or separate game server.

### Supabase setup

1. Create a Supabase project at [supabase.com/dashboard](https://supabase.com/dashboard).
2. In **Project Settings → API**, copy the **Project URL** and the **publishable key** (`sb_publishable_…`). Do not use a secret or service-role key in the frontend.
3. Confirm **Realtime** is enabled for the project (Broadcast and Presence are enabled by default).
4. Add these values to the root `.env` for local development:

   ```dotenv
   VITE_SUPABASE_URL=https://your-project-ref.supabase.co
   VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_your-key
   ```

5. Restart `npm run dev`. For Vercel or Netlify, add the same two variables to the project’s environment settings and trigger a new deployment. Vite embeds these public values at build time.
6. Open the guest menu on two independent browsers/devices. From **While you wait → Play games → Two players**, one guest creates a room and shares the six-character code; the other guest selects a game, enters the code, and joins.

Rooms use public Realtime channels named `dineorbit-room:<SIX_CHARACTER_CODE>`. No SQL, database tables, RLS policies, or Supabase Auth setup are required. The room code is an invitation, not a security boundary. Anyone who learns it can attempt to join. Game rules are checked by the host browser and clients, not by a trusted server; tampering, impersonation, and cheating are possible. Rooms are temporary and disappear when participants leave or disconnect cleanup closes the channel. Restaurant orders and staff data remain on the existing local demo sync and are not sent to Supabase.

Rock Paper Scissors choices are encrypted to the host browser with an ephemeral public key; the host only broadcasts the revealed choices after both players have submitted. Memory Match snapshots hide values for cards that have not been flipped or matched.

## Five-minute walkthrough

1. Open `/menu` and browse the menu and dish sheet. In the cart, verify email/mobile, then enter and confirm the numeric table number before placing the order.
2. Open **Staff login** and sign in as a Waiter to see and serve every table and order.
3. Sign out, then sign in as a Cook to see the assigned station tickets.
4. Sign in as Admin or Manager to inspect the floor and menu controls.
5. Open a second tab to see same-browser changes sync.

## Current limits

This is still a prototype. Restaurant data is local to this browser; only the mini-game rooms sync across devices through Supabase Realtime. Staff sign-in is simulated and is not production authentication. Guest email OTP delivery is real when server environment variables are set, but OTP state is in process memory and may not be shared between cold or separate serverless instances. Payments are simulated; customer accounts are not stored. Several manager/admin, billing, and floor/table management capabilities remain incomplete.
