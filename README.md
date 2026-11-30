# DineOrbit

A frontend-only restaurant ordering and operations demo. It uses a local append-only event log, localStorage, and same-browser tab sync. It does not connect to a server or process real payments.

## Run locally

- Use Node `24.13.0` (see `.nvmrc`).
- Run `npm install` and `npm run dev`.
- Run `npm run build`, `npm test`, `npm run e2e`, and `npm run lint` for checks.

## Deploy

Build with `npm run build` and deploy the `dist/` directory to Vercel or Netlify. The checked-in rewrite files route SPA paths back to `index.html`.

## Demo accounts

The current prototype seed accounts are listed in `src/data/staff.ts`:

| Role | Email | Password |
| --- | --- | --- |
| Admin | admin@dineorbit.demo | admin-demo |
| Manager | manager@dineorbit.demo | manager-demo |
| Waiter | waiter@dineorbit.demo | waiter-demo |
| Cook | cook@dineorbit.demo | cook-demo |

These are demo credentials only and are not secure authentication.

## Five-minute walkthrough

1. Open the guest route and choose an available menu item.
2. Place the order and watch the live order summary.
3. Open the owner preview with `/?role=owner` to edit a price, availability, or menu item.
4. Use a second same-browser tab to see edits propagate to the guest menu.
5. Restart the demo to restore the seeded state.

## Current limits

This is still a prototype. Persistence is browser-local; cross-device sync, real authentication, payment processing, email delivery, and backend storage are not implemented. The current interface is partial and does not yet cover every staff, kitchen, floor, billing, and manager screen in `AGENTS.md`.
