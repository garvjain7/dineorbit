# DineOrbit

A frontend-only restaurant ordering and operations demo. It uses a local append-only event log, browser storage, and same-browser tab sync. It does not connect to a server or process real payments. Staff sign-in is a fixed demo credential check in the client, not production authentication.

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

These credentials are seeded in `src/data/staff.ts` for local demo use. Every waiter sees the full floor and order inbox; Cook accounts are scoped to assigned stations. Guest ordering needs no sign-in and opens from a table QR URL.

## Five-minute walkthrough

1. Open the guest URL and browse the menu and dish sheet. In the cart, enter and confirm the numeric table number before placing the order.
2. Open **Staff login** and sign in as a Waiter to see and serve every table and order.
3. Sign out, then sign in as a Cook to see the assigned station tickets.
4. Sign in as Admin or Manager to inspect the floor and menu controls.
5. Open a second tab to see same-browser changes sync.

## Current limits

This is still a prototype. Data is local to this browser; it is not production authentication or authorization. Cross-device sync, real payments, email delivery, and backend storage are not implemented. Billing, help, staff administration, restaurant settings, and parts of the floor/table management flow are still incomplete.
