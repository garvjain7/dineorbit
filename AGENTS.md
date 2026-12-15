# DineOrbit — client sales demo

## Purpose
Frontend-only, event-driven demo of a dine-in restaurant platform, shown to unknown restaurant
owners. It must show EVERY screen and function of every role. Prototype scope, professional polish.
DineOrbit = the software ("Powered by DineOrbit"). The restaurant name is data, editable in the
future Admin controls, and overridable once by ?r=Name. No third-party logos anywhere.

## Entry and routes
- / redirects to the guest menu at /t/:tableRef for the first active table's QR reference. The
  app URL-encodes that data-backed reference; :tableRef is a route parameter, not a literal value.
  A QR reference opens the menu but does not select the order's table or create a visit. In the
  cart, the guest must enter and confirm the numeric table number before placing an order. The
  guest menu opens directly: no login, no landing page, no tutorial. Unknown QR reference shows
  a plain "table not found" page.
- The guest app has a visible, unobtrusive "Login" option. Never forced.
- /login: user ID + password in one shared form, a demo-accounts panel (role, user ID, password,
  "Use"), and a Restart link. Successful login routes each role to its own home.
- Staff routes: /staff (waiter: inbox + floor tabs), /kitchen, /manager (owner floor + strip),
  /manager/menu, /manager/tables, /manager/settings, /manager/staff. /admin is the separate Admin
  landing route; do not redirect Admin to /manager. Admin controls are deferred to a later phase.

## Roles (simulated login: client-side, demo only, never described as secure)
| Role | Access |
| Guest | /t/:table, no login |
| Admin | /admin settings, demo controls, and staff; read/write access to manager floor, menu, tables, and stations |
| Manager | floor, strip, menu, tables, stations, void items. No settings, no staff accounts |
| Waiter | inbox, floor, edit/cancel before send, void after send, manual order, answer help, mark served, confirm cash |
| Cook | kitchen screen, mark ticket done, mark dish unavailable |
One seed account per role (user ID + password) in data/staff.ts. Login uses one shared form and sends
each role to its own home route. Admin and Manager are distinct roles and must not share a landing
route. Admin controls will be specified and built later. The last Admin cannot be removed or
demoted once staff controls are available. Session is per tab (sessionStorage), so tabs can hold
different roles. A removed staff member is logged out on their next action. Forbidden page shows a
plain message and a switch-account button.

## Scope
IN: every screen/function above, live sync across tabs, optional guided hint, README. The distinct
Admin role and /admin landing route are in scope; the Admin control surface is deferred to a later
phase and must not be substituted with the Manager route.
OUT: backend, DB, real auth/payments/email, drag floor editor, inventory, reservations, reports,
multi-branch, i18n, PWA, analytics.
Prototype now: in-memory log + localStorage + BroadcastChannel; simulated payment/email/Wi-Fi/login.
Production later (do not build): server, WebSocket, DB, real auth and permissions.
Keep the event log behind one interface so a server can replace it without touching screens.
Sync is same-browser only. Never claim cross-device sync.

## Stack
Vite, React, TypeScript (strict), Tailwind (tokens only, no raw hex in components), Zustand,
react-router (BrowserRouter + SPA rewrite file for Vercel/Netlify), Vitest, Playwright, ESLint.
Pin Node in .nvmrc. CSS transitions + SVG for motion; no animation library unless unavoidable
(state why). Budgets: initial JS ≤ 180 KB gzip, zero runtime requests to other origins.

## Layout
src/core    events, reducer, selectors, clock, sync, storage, money, access, director (no React)
src/data    theme, menu, tables, stations, settings, staff, quiz, script
src/features guest, login, staff, kitchen, floor, manager
src/demo    demo layer · src/ui · src/styles · tests · e2e
Features read via selectors only. No component computes totals, timers, states or access.

## Architecture
- One append-only event log is the source of truth. State is applied incrementally; full replay
  only on hydrate. Every event has id, ts, actorId. Reducer ignores duplicate ids. Tie-break by ts
  then id. Event types are a fixed vocabulary; sequences are never fixed. Any action is valid in
  any order the state machine allows; invalid actions are disabled, never errors.
- Events: SESSION_STARTED, ORDER_PLACED, ORDER_ITEM_CANCELLED (before send), SENT_TO_KITCHEN,
  TICKET_DONE, ORDER_ITEM_VOIDED (after send, reason required), SERVED, ROUND_ADDED, HELP_CALLED
  {kind: call|water|napkins|bill}, WAITER_ON_WAY, WAITER_AT_TABLE, DINERS_SET, SPLIT_SET, TIP_SET,
  SHARE_PAID, SHARE_CASH_REQUESTED, CASH_CONFIRMED, MEAL_FINISHED, TABLE_CLEARED,
  RECEIPT_EMAIL_SET, RATED,
  MENU_ITEM_SAVED, MENU_ITEM_REMOVED, ITEM_AVAILABILITY_SET, TABLE_SAVED, TABLE_REMOVED,
  STATION_SAVED, STATION_REMOVED, SETTINGS_SAVED, RESTAURANT_RENAMED, STAFF_SAVED, STAFF_REMOVED,
  RESET.
- A visit owns orders/rounds, diners, bill, and payments. A table's physical occupancy is tracked
  separately from whether its check is open: payment closes the check, but the table stays occupied
  until a waiter clears it. A visit with no orders (for example, a guest confirmed the table number
  and left before placing an order) can also be cleared by a waiter. A table cannot start another visit or be removed while
  occupied. Order numbers are sequential from a data-defined start.
- Orders fan out to station tickets; guest "Ready" per round = all its tickets done. Order lines
  freeze name, price, prep time at ORDER_PLACED. Dishes/tables/stations are archived, never deleted.
- Table view separates occupancy, service phase, and help. A guest must confirm a numeric table
  number in the cart before SESSION_STARTED; that visit is ORDERING until an order is placed. A
  visit started by staff for seated guests is OCCUPIED · no order. Merely opening or leaving the QR
  menu creates no visit. Do not infer abandonment from elapsed time or expose unsent cart contents
  to staff.
  ORDER_PLACED creates WAITING (placed, not yet sent), SENT_TO_KITCHEN creates COOKING, all tickets
  done creates READY, SERVED creates EATING, MEAL_FINISHED creates SITTING, a bill request or first
  payment creates BILL, and all shares paid creates PAID. HELP is an independent overlay and can
  coexist with any occupied service phase. TABLE_CLEARED is the only transition back to FREE.
  Do not infer meal completion, guest departure, or table clearance from a timer. Track the entry
  time for occupancy and each service phase separately; durations are indicators only. If a guest
  confirms a table number and leaves without ordering, keep that visit in ORDERING until a waiter
  verifies and clears it. Scanning and leaving before table confirmation creates no floor state.
  State labels are role-specific: guests see their own order flow,
  all active waiters see and can serve every table; optional table responsibility never restricts
  floor or inbox visibility. Managers see the full floor, and cooks see their station tickets.
- Money: integer minor units; settings.currency {code, locale, decimals}; owner inputs major
  units; format with Intl; split remainder goes to the first payer.
- Time: one shared ticker; timers = clock.now − startedAt. settings.demo.speed (default 12x) with a
  presenter toggle (1x/12x). Kitchen colours from settings.kitchen {warnMin: 3, lateMin: 8},
  always with a text label.
- No hardcoded results: totals, splits, tips, tax, service charge, rewards, ETA are computed.
  Rewards from settings.rewards {enabled, earnEvery, threshold, rewardName, startBalance}.
  Kitchen ETA = longest station time from per-item prep minutes. Numbers like ₹1,200 / ₹660 / 11:52
  appear only in tests.
- Persistence: each event under its own localStorage key (versioned prefix), hydrate = read and sort.
  Never rewrite one shared blob. Ephemeral events (ambient) are broadcast but not persisted.
  Wrap storage in try/catch; on quota or failure keep working in memory. Restart clears and
  broadcasts RESET. Cart is per guest tab (sessionStorage), not in the log.
- Multi-tab: one leader tab (navigator.locks) runs the ticker-driven director: ambient simulator
  and autopilot. Deterministic event ids are the backup against duplicates.
- Performance: Map lookups by id, tickets grouped by station on ingest, memoised selectors,
  floor map must stay smooth with 40 tables (auto-grid, scrolls).

## Nothing is fixed
Tables, stations, menu, categories, currency/locale, tax %, service charge % (default 0, shown only
when set), tip options, payment methods (default UPI, Card, Cash, Google Pay as text labels),
Wi-Fi name/password, quiz content, rewards, restaurant name and staff are data, editable per the
role table. Removing something in use archives it and never breaks an open order.
Ambient simulator generates activity from current tables and menu, can be switched off, and the
presenter can trigger "Simulate a guest at table X". It is the only simulated actor.
Tests must use varied fixtures (e.g. 12 tables, 2 stations, USD), never assume T1–T6 or ₹.

## Effects map (the reducer implements exactly this)
| When this happens | These change |
| Dish saved/price changed | Guest menu, open dish sheets, cart totals (live). NOT placed orders |
| Dish unavailable | Menu button disabled, cart line blocked, manual order blocked. Existing tickets continue |
| Dish archived | Hidden from menus; history and bills intact |
| Table added/renamed | Floor views, data-backed QR route, simulator targets. Removing an occupied table is blocked |
| Station added/renamed | Dish form options, kitchen columns. Removal blocked until dishes are reassigned |
| Tax/service/tip/currency/payment methods changed | Unpaid bills recompute live; frozen after first payment |
| Restaurant renamed | All headers. Receipts keep the name at payment time |
| Staff saved/removed | Login accounts; removed user logged out; past actor names stay |
| QR menu opened | Menu appears; no visit or occupancy timer starts |
| Guest confirms table number in cart | SESSION_STARTED; floor ORDERING and occupancy timer start |
| Order placed | Waiter inbox, floor WAITING, owner order count, rewards; waiting timer starts |
| Item cancelled (before send) | Order total, waiter card |
| Sent to kitchen | Tickets per station, kitchen timers start, guest Cooking, floor COOKING, ETA |
| Item voided (after send) | Kitchen ticket struck through, removed from bill, reason logged |
| Ticket done | Guest progress; all done → guest Ready and floor READY |
| Served | Floor EATING; dining timer starts, dessert prompt, payment enabled |
| Meal finished | Waiter marks guests done eating; floor SITTING while occupancy remains |
| Round added | New tickets, total, bill |
| Help called | Floor HELP, waiter alert, owner "needs help". ON_WAY → guest message; AT_TABLE clears |
| Diners/split set | Shares recompute, only before first payment |
| Share paid (card/UPI) | Visit paid amount |
| Cash chosen | Pending until waiter CASH_CONFIRMED |
| All shares paid | Check closes, receipt, floor PAID · occupied, owner sales, rating prompt |
| Table cleared | Waiter confirms guests have left and table is ready; occupancy ends and floor FREE |
| Rated | Stored on the visit; shown on waiter closed list and owner table detail |
| Reset | Seed restored, all tabs notified |

## Product rules
- Guest app has no nav bar. Screen follows state: menu → dish sheet → cart → placed → cooking
  (Wi-Fi, rewards, quiz, call waiter) → dessert prompt → bill → pay → receipt → rating.
  The running bill is viewable after the first order; payment enables once all rounds are served.
- Cart lines re-price live and block if the dish became unavailable. Open dish sheets read live data
  and close gracefully.
- Diners are named by the guest; each pays their own share. Quiz scores are per diner; no fake opponents.
- Receipt has an optional email field (validated, simulated send).
- Required dish fields: name, price (positive), category, station, prep minutes. Optional:
  description, allergens, spice, half/full with half price. Validate before saving.
- Every action emits exactly one event; pages update only by reading the log. Assignment and
  "done by" use the logged-in staff member. No hardcoded names.
- Plain words ("Kitchen screen", "Floor view").

## Demo layer (separate from product UI)
- Desktop: one plain phone frame beside the role panes. Mobile: a small "See the other side"
  control signs in as that role's seed account instantly, with "Back to guest".
- Autopilot per role (waiter, cook), default ON: acts after ~3s if idle. Logging in as that role
  turns it OFF for that role. Toggle in the demo layer. "Skip ahead", "Restart", speed toggle.
- Toasts say what just happened on another screen. One subtle pulse on the next primary tap
  after 4s idle (toggle). The guided script is optional and removable without touching core.

## Reference frames: UI vs video editing
Frames come from an edited promo reel. Function only, never look. Build only the UI.
UI: menu list, dish sheet, cooking ring + Ordered/Cooking/Ready, Wi-Fi card, rewards ring, quiz,
call-waiter screen, waiter list/detail + Send to kitchen, kitchen screen, FLAT floor map with state
words, bill, split, tip, pay sheet, rating, owner strip.
Editing, never build: 3D floor, perspective, camera moves, glows, bokeh, light streaks, blur
transitions, scan brackets, floating phone icons, "!" bubbles, flying avatars, device bezels/tilt,
step labels, Hinglish captions, WebSoln/Zaika branding, logos, end cards, hub diagram, CTA.
Do not reuse the reel's names, colours, layout, copy or type. Screens not in the frames (cart,
placed, login, help card, receipt, all admin pages): design from this file, same simplicity rules.

## Design
Direction in DESIGN.md (user-approved). Light guest, dark-but-not-black staff screens. One accent,
one primary action per screen. Banned: blue/indigo/purple primaries, black/slate backgrounds,
gradient glows, glassmorphism, default Tailwind palette, emoji icons, generic dashboard cards.
Dish visuals: self-made illustrations with an optional image field. Mobile-first 390px, 100dvh,
safe-area, 44px targets, no hover dependence, reduced-motion respected, AA contrast.

## Quality bar
- Cold open on a phone: full guest flow completes unaided.
- Vitest: every effects-map row, fan-out, price freeze, archive, validation, money/split/tip/tax,
  floor priority, duplicate ids, role access, last-admin guard, actor attribution, storage failure,
  plus a hardcode-guard test scanning src/core and src/features for currency symbols/amounts,
  table ids, station/dish/staff/restaurant names (literals allowed only in src/data and tests).
- Playwright at 390×844 and 1440×900: full flow; two-tab sync; owner price edit reaches guest <1s;
  unavailable dish disables; new dish creates a ticket in its station; price edit after order leaves
  bill unchanged; each role sees only its pages; autopilot yields when a role logs in.
- Zero console errors. build, test, e2e, lint pass. README: run, deploy, demo accounts, 5-minute
  walkthrough, and honest limits.

## Workflow
Do not edit the DESIGN.md palette or reference/. Update AGENTS.md only when the user explicitly
requests an instruction change. SCOPE.md may be extended only as told.
