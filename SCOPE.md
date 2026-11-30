# SCOPE

## Product boundary

DineOrbit is a frontend-only, event-driven dine-in demo. The guest flow, waiter inbox, kitchen screen, flat floor view, owner overview and lightweight owner menu controls are in scope, with same-browser live updates. The supplied reel and `reference/spec.docx` are evidence of visible screens, not proof of production integrations. Use fictional seeded data, simulate payment, receipt email, and Wi-Fi, and keep the demo on one device or synced tabs in the same browser. Do not build a backend, database, authentication, real payment/email/Wi-Fi integrations, a full menu administration suite, inventory, reservations, multiple branches, tax lines, analytics, or offline/PWA behavior.

The product is DineOrbit. The reel’s Zaika, WebSoln, and WebSoln Labs names and marks are reference-only and must not appear in the product. Table and dish names, prices, people, counters, and restaurant name are configurable demo data.

## Frame-by-frame decision

“Build” means reproduce the interface function in a new DineOrbit visual system. “Editing” means the frame’s promo composition, caption, logo, transition, or diagram is excluded. Some frames contain both; only the usable interface is retained.

| Frame | Decision | Evidence and scope |
| --- | --- | --- |
| 00s | Editing | Promo title and atmospheric floor-plan treatment; no application screen to reproduce. |
| 03s | Editing | “Website” promo title and icon montage; no application interaction. |
| 06s | Editing | Table 5 / guest setup is explanatory animation over a stylized map, not a working screen. The table context is represented in the guest app instead. |
| 09s | Editing | QR scan is a promo transition. The QR code itself and scan instruction are not a product screen; the demo opens directly at the guest menu for Table 5. |
| 12s | Build | Guest menu: categories, search, dish rows, descriptions, prices, and add controls. Redesign freely. |
| 15s | Build | Dish detail sheet: dish image/illustration, description, allergens, spice, serving size, offer, and add action. |
| 18s | Editing | Same dish detail shown with floating explanatory labels/callouts. Build the clean detail sheet from 15s/21s; omit labels and promo overlays. |
| 21s | Build | Clean dish detail panel and add-to-order action. |
| 24s | Build | Waiter inbox/order detail: table, guest count, items, total, and Send to kitchen action. |
| 27s | Build | Waiter order detail in cooking state with elapsed timer; treat as the same staff order-detail screen after handoff. |
| 30s | Build | Kitchen screen grouped by Tandoor, Curry, and Drinks, with table-linked tickets, items, and labeled timers. |
| 33s | Build | Guest cooking progress: estimated wait indicator and Ordered / Cooking / Ready states. Avoid implying the reel’s countdown method is verified. |
| 36s | Build | Guest cooking screen with Wi-Fi information. Wi-Fi is simulated demo content. |
| 39s | Build | Guest rewards screen: points, earned points, and reward threshold. No redemption/account system. |
| 42s | Build | Spice Quiz scoreboard with Aman/Riya scores. Guided demo may simulate results; quiz rules are simple local demo behavior, not cross-table networking. |
| 45s | Build | Guest “Need something?” screen with Call waiter and quick Water, Napkins, and Bill requests. |
| 48s | Editing | Dimmed/blurred promo transition around the call-waiter action. The usable request choices belong to 45s; the transition itself is excluded. |
| 51s | Build | Flat staff Floor view with table states and help detail (request age/assignee). Exclude the reel’s glowing route/spotlight treatment. |
| 54s | Build | Flat status-bearing floor map showing tables and states. This is the same Floor view; use plain state words and a selected-table detail, not a second map product. |
| 57s | Build | Guest itemized bill and total. |
| 60s | Build | Guest bill split controls and per-person shares. |
| 63s | Build | Guest tip selection and recalculated per-person amount. |
| 66s | Build | Guest payment-method sheet and amount due. Payment choices are simulated only. |
| 69s | Build | Same payment sheet with a selected method; selection state only, no real transaction. |
| 72s | Build | Guest one-to-five-star meal rating. |
| 75s | Build | Owner overview with live summary and flat floor map. |
| 78s | Build | Same owner overview with changed demo counters; ambient deterministic updates are in scope, but separate promo views are not. |
| 81s | Editing | WebSoln Labs / Restaurant Software end card. No product UI. |
| 84s | Editing | Brand-and-feature hub diagram. Do not build a landing page or hub. |
| 87s | Editing | “Details chahiye?” promo question and branding. Exclude. |
| 90s | Editing | Same promo question/brand reveal. Exclude. |

## Screens to build

The single primary action is the one visually dominant, next-step action for that screen. Secondary controls remain available but must not compete with it.

| Screen | What it shows | Single primary action |
| --- | --- | --- |
| Guest menu | Restaurant and table identity, search, category filters, menu items with illustrations, descriptions, prices, and add controls; cart summary appears when items exist. | Add a dish (item-level action; cart summary advances to review). |
| Dish detail | Selected dish, price, description, allergens, supported options (such as spice and size), add-on offer, quantity. Options are data-driven; naan has no spice selector. | Add configured dish to order. |
| Cart | Selected items/options, quantity controls, rupee subtotal, and clear order summary. | Place order. |
| Order placed | Confirmation, table and order reference, and what happens next. | Track order. |
| Guest cooking | Order reference, shared-ticker elapsed/estimated time, and textual Ordered / Cooking / Ready states; guest extras open as sheets. | Open bill when offered / continue waiting while food is in progress. |
| Wi-Fi sheet | Simulated guest network and masked password with a copy affordance. | Copy network details. |
| Rewards sheet | Current points, points earned, progress to the stated reward threshold. | Close and return to order. |
| Spice quiz | Three short questions, answer state, and Aman/Riya score summary. | Submit each answer; final action is Done. |
| Need something | Call waiter plus Water, Napkins, and Bill request shortcuts. | Send selected request. |
| Call confirmation | Confirms request and table, with current status. | Return to order. |
| Dessert prompt | Optional dessert round offered during the guided path. | Add dessert round. |
| Waiter inbox | New and served orders with table references and concise status. | Open the next new order. |
| Waiter order detail | Table, guest count, items, total, and handoff/cooking status with timer. | Send to kitchen. |
| Kitchen screen | Three station columns (Tandoor, Curry, Drinks), tickets with table, items, quantities, and elapsed time; calm/warning/late text labels accompany color. | Mark a ticket ready. |
| Floor view | Flat selectable table map with EATING, BILL, ORDERING, or HELP state; selected help detail with request age/assignee and at-table acknowledgement. | Acknowledge help / mark at table. |
| Help card | Selected table, request type, elapsed time, and assigned staff member. | Mark at table. |
| Bill | Itemized dishes, quantities, prices, total, and split entry point. No tax/GST line. | Continue to split or pay. |
| Split | One/two/three-way choices and payer shares; remainder assigned to first payer. | Confirm split. |
| Tip | 5%, 10%, 15% and no-tip choice, showing the per-person result. | Confirm tip. |
| Pay sheet | Amount due and UPI, Card, Cash, Google Pay options; clearly simulated. | Confirm simulated payment. |
| Receipt | Paid state, itemization, tip, total, table/order reference. | Finish. |
| Email toast | Brief simulated “receipt sent” confirmation; no email address collection or provider. | Dismiss. |
| Rating | Meal prompt and five labeled star choices. | Submit rating. |
| Owner overview | Tables, orders, sales, all-OK status, and a flat floor map; deterministic ambient updates. | Inspect a table. |
| Owner menu controls | Edit required dish fields, set availability, archive without deletion, add validated dishes, rename the restaurant, and inspect station tickets. | Save a menu change. |

## Screens and moments not covered by frames

Build these from the product rules and keep them within the same restrained visual system: cart, order-placed confirmation, call-request confirmation, selected-table help card, dessert prompt, paid receipt, simulated email toast, and the three-question quiz content. The reel also does not show a guest bill request arriving in staff Floor view, detailed error/empty states, restart/skip controls, or the mobile role switcher; these are required by the demo workflow, not additional product modules.

The reel does not establish real payment processing, email delivery, Wi-Fi provisioning, GPS or indoor waiter tracking, timer calculation, quiz multiplayer synchronization, loyalty redemption, authentication, menu administration, or backend behavior. Show only the described simulated user-facing behavior.

The owner menu controls are a small prototype exception to the reel-only screens: they allow validated dish add/edit, availability, archive, restart-to-seed, and restaurant rename events. Guest cart prices always resolve from live menu state, while placed order and bill amounts retain their saved price snapshot. Menu edits synchronize across same-browser tabs and use timestamp plus event ID to settle concurrent edits consistently.

## Demo path and product constraints

Cold open at the guest menu for Table 5. Guide one completable path in about two minutes, with subtle next-action emphasis, Skip ahead, and Restart. On desktop show one plain phone frame with role panes beside it; on mobile provide a visually separate “See the other side” control for Waiter, Kitchen, and Owner. “Meanwhile” toasts and role switching are demo controls, never guest product navigation. Waiter and kitchen can auto-act after about three seconds. A deterministic ambient script animates T1–T4 and T6. Viewer is Aman; Riya’s quiz score and bill share are simulated, with her share auto-paid.

The guided meal totals ₹1,200: first round ₹1,120, dessert ₹80. Split is ₹600 each; a 10% tip makes each share ₹660. Rewards move from 140 to 180 of 200. Use integer rupees and en-IN formatting. All screen state comes from selectors over the event log; features do not calculate totals, timers, or state locally. Persist the append-only log locally and sync tabs in the same browser only. Use plain “Kitchen screen” and “Floor view” wording.
