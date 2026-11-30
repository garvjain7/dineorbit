# DESIGN

## Direction

DineOrbit should feel like a calm, capable restaurant tool encountered naturally during service: warm and legible on the guest phone, focused and steady for staff. The reel is a dark, glowing, orange promo with cinematic framing and captions. This design uses a light guest surface, muted green staff surfaces, direct typography, and flat spatial layouts; it does not borrow the reel’s colors, composition, typography, branding, animation, or overlays.

## Palette

| Token | Value | Use | Why |
| --- | --- | --- | --- |
| Guest canvas | `#F7F5EF` | Guest page background | Warm paper-like neutral feels comfortable beside food imagery and reduces glare. |
| Guest surface | `#FFFFFF` | Dish sheets, rows, bill and controls | White gives dense transactional details clear separation from the warm canvas. |
| Guest ink | `#26312A` | Main text | Deep green-charcoal is softer than black while remaining highly readable. |
| Muted ink | `#657168` | Supporting copy, labels | A restrained green-gray creates hierarchy without low-contrast pale text. |
| Staff canvas | `#202923` | Waiter, kitchen, floor, owner backgrounds | Deep forest charcoal establishes a focused staff mode while staying visibly distinct from black/slate. |
| Staff surface | `#2B362F` | Staff panels, ticket surfaces | A modest lift from the canvas separates work areas without card-heavy dashboard styling. |
| Staff line | `#46544A` | Dividers, outlines | Muted green-gray boundaries read clearly without glowing edges. |
| Accent | `#B64F32` | Primary buttons and key active markers | Earthy tomato is appetizing and distinct from the reel’s vivid orange-red glow. |
| Accent hover/pressed | `#913D29` | Interaction state | Darker tone gives tactile feedback with no glow or gradient. |
| Positive | `#53785A` | Ready and healthy states | Leaf green suggests completion and works with explicit text labels. |
| Caution | `#A8752E` | Warning timer state | Warm ochre is legible on both surfaces and signals attention without alarm. |
| Late | `#B95448` | Late timer state | Muted brick red conveys urgency without using color as the sole cue. |
| Focus | `#D59A50` | Keyboard focus ring | A clear warm outline is easy to locate on both light and dark screens. |

Do not use blue, indigo, or purple as primary colors; black or slate canvases; gradients; blurred light; glow effects; or the reel’s orange-on-black treatment. Every state color is paired with a word or icon label. Test text and controls for WCAG AA contrast.

## Type pairing

| Choice | Use | Why |
| --- | --- | --- |
| Source Sans 3, self-hosted | Interface text, labels, numbers, controls | Its open forms and compact proportions keep mobile menu and staff ticket content easy to scan. |
| Lora, self-hosted | Restaurant and dish names, selected guest headings | Its humanist serif adds warmth and food character without the reel’s geometric display lettering. |

Use system fallbacks after bundled fonts; never request fonts from a CDN. Keep body text at 16px on guest mobile, secondary labels at 14px minimum, and dense staff metadata at 13px minimum. Use tabular numerals for rupee values and timers. Reserve Lora for short headings; do not set operational data in display type.

## Spacing and layout

| Rule | Choice | Why |
| --- | --- | --- |
| Base spacing | 4px unit; use 4, 8, 12, 16, 24, 32, and 40px steps | A small consistent scale supports deliberate rhythm across phone and staff views. |
| Guest width | Design first at 390px, full-height `100dvh`, safe-area padding | Matches the QR-entry use case and keeps actions reachable on a single phone. |
| Touch targets | At least 44×44px, with visible gaps | Supports confident one-handed use without precision taps. |
| Content gutters | 20px guest; 24px staff at compact widths | Gives food and billing details room while preserving usable width. |
| Staff layout | Dense but orderly columns on desktop; single role pane on mobile | Keeps kitchen station tickets and floor states visible without turning them into a generic dashboard. |
| Motion | Short CSS transitions for state change; obey `prefers-reduced-motion` | Small feedback helps status changes read while leaving the interface calm. |

Avoid tilt, perspective, lens effects, cinematic camera movement, device bezels, ornamental frames, corner brackets, floating icons, flying avatars, bokeh, blurred transitions, and step captions. Desktop demo framing is a plain neutral phone viewport with separate role panes; it is not part of the guest product interface.

## Component rules

| Component | Rule | Why |
| --- | --- | --- |
| Primary action | One filled accent action per screen; other actions are text or quiet outline controls | Establishes the next step without the promotional callout language of the reel. |
| Guest navigation | No persistent nav bar; move through the order flow and open waiting extras as sheets | Keeps attention on the meal and current task. |
| Dish row | Hand-drawn/vector food illustration, name, short description, price, and clear add button | Makes menu scanning visual without stock imagery or external image requests. |
| Dish detail | Calm sheet with options only when supported by that menu item; allergens and price remain explicit | Preserves the useful detail from the reference while avoiding false universal options. |
| Status | Use plain words and a small supporting symbol; color is secondary | Staff and guests can understand state without decoding color. |
| Ticket | Flat station section with table, items, quantity, elapsed time, and a labeled urgency state | Supports fast kitchen scanning without glow or decorative cards. |
| Owner menu controls | Compact editable rows for price, availability, and archive, plus a short validated add form | Keeps the prototype owner tasks direct and operational without introducing a large admin dashboard. |
| Floor map | Flat top-down SVG with simple table shapes, labels, and state words | Keeps the map functional and readable rather than cinematic or dimensional. |
| Bill and split | Align item names and rupee amounts in stable columns; show the payer share and tip before payment | Makes money decisions easy to verify at a glance. |
| Sheets and dialogs | Solid surface, modest radius, clear heading, concise content, one dominant action | Feels native to the guest task rather than like a glass overlay. |
| Icons | Small custom SVG line icons with consistent stroke; no emoji | Gives controls a coherent product voice and predictable meaning. |
| Demo controls | Separate treatment for “See the other side,” Skip ahead, Restart, and “meanwhile” updates | Makes the solo guided demo usable without confusing it for restaurant product UI. |
| Brand | Small “Powered by DineOrbit” mark only where useful | Keeps the software attribution quiet and prevents an end-card or logo-led experience. |

Use tokens rather than literal colors in components. Keep borders and shadows restrained, surfaces opaque, and corners consistent. No glassmorphism, generic dashboard-card grids, stock-template hero sections, or display effects from the reel.
