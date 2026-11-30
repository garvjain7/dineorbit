# DineOrbit — client sales demo

## Purpose
Frontend-only, event-driven demo of a dine-in restaurant platform, shown to unknown restaurant
owners. It must show EVERY screen and function of every role. Prototype scope, professional polish.
DineOrbit = the software ("Powered by DineOrbit"). The restaurant name is data, editable by Admin,
and overridable once by ?r=Name. No third-party logos anywhere.

## Entry and routes
- / redirects to /t/<first table>. /t/:table opens the guest menu directly: no login, no landing
  page, no tutorial. Unknown table shows a plain "table not found" page.
- The guest app has a visible, unobtrusive "Staff login" option. Never forced.
- /login: email + password, a demo-accounts panel (role, email, password, "Use"), and a Restart link.
- Staff routes: /staff (waiter: inbox + floor tabs), /kitchen, /manager (owner floor + strip),
  /manager/menu, /manager/tables, /manager/settings, /manager/staff.

## Roles (simulated login: client-side, demo only, never described as secure)
| Role | Access |
| Guest | /t/:table, no login |
| Admin | everything, including settings and staff accounts |
| Manager | floor, strip, menu, tables, stations, void items. No settings, no staff accounts |
| Waiter | inbox, floor, edit/cancel before send, void after send, manual order, answer help, mark served, confirm cash |
| Cook | kitchen screen, mark ticket done, mark dish unavailable |
One seed account per role (email + password) in data/staff.ts. Admin adds/removes staff.
The last Admin cannot be removed or demoted. Session is per tab (sessionStorage), so tabs can hold
different roles. A removed staff member is logged out on their next action. Forbidden page shows a
plain message and a switch-account button.

## Scope
IN: every screen/function above, live sync across tabs, optional guided hint, README.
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
  SHARE_PAID, SHARE_CASH_REQUESTED, CASH_CONFIRMED, RECEIPT_EMAIL_SET, RATED,
  MENU_ITEM_SAVED, MENU_ITEM_REMOVED, ITEM_AVAILABILITY_SET, TABLE_SAVED, TABLE_REMOVED,
  STATION_SAVED, STATION_REMOVED, SETTINGS_SAVED, RESTAURANT_RENAMED, STAFF_SAVED, STAFF_REMOVED,
  RESET.
- A table has one open "visit": orders/rounds, diners, bill, payments. Paying all shares closes it.
  Order numbers are sequential from a data-defined start.
- Orders fan out to station tickets; guest "Ready" per round = all its tickets done. Order lines
  freeze name, price, prep time at ORDER_PLACED. Dishes/tables/stations are archived, never deleted.
- Table state: FREE, ORDERING, COOKING, EATING, BILL; HELP overlays. Priority HELP > BILL >
  COOKING/EATING/ORDERING > FREE.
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
| Table added/renamed | Floor views, /t/:n valid, simulator targets. Removing a table with an open visit is blocked |
| Station added/renamed | Dish form options, kitchen columns. Removal blocked until dishes are reassigned |
| Tax/service/tip/currency/payment methods changed | Unpaid bills recompute live; frozen after first payment |
| Restaurant renamed | All headers. Receipts keep the name at payment time |
| Staff saved/removed | Login accounts; removed user logged out; past actor names stay |
| Menu opened on a free table | SESSION_STARTED, floor ORDERING |
| Order placed | Waiter inbox, floor, owner order count, rewards |
| Item cancelled (before send) | Order total, waiter card |
| Sent to kitchen | Tickets per station, timers start, guest Cooking, ETA |
| Item voided (after send) | Kitchen ticket struck through, removed from bill, reason logged |
| Ticket done | Guest progress; all done → guest Ready, waiter "ready to serve" |
| Served | Floor EATING, dessert prompt, payment enabled |
| Round added | New tickets, total, bill |
| Help called | Floor HELP, waiter alert, owner "needs help". ON_WAY → guest message; AT_TABLE clears |
| Diners/split set | Shares recompute, only before first payment |
| Share paid (card/UPI) | Visit paid amount |
| Cash chosen | Pending until waiter CASH_CONFIRMED |
| All shares paid | Visit closes, receipt, floor FREE, owner sales, rating prompt |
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
Never edit AGENTS.md, the DESIGN.md palette or reference/. SCOPE.md may be extended only as told.