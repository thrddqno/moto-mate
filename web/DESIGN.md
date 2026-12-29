> Current local deployment: see ../LOCAL_MODE.md. Interactive Firebase login/logout were removed after Pass 2. The /auth/session request now bootstraps the configured owner without a cookie; CSRF remains enabled. Server-side Firebase still supports reminders.

# Moto Mate frontend design guide

## Layout and density
Desktop is the reference: a 210px sidebar (76px collapsed), a full-width content canvas without an outer maximum width, 24–28px page padding, 16px card padding and 16px section gaps. Every page uses a single 64px header row with a 28px noun title, date and actions. Mobile uses bottom navigation with reserved space; the mileage action becomes a labelled icon and Log becomes a compact button.

Dashboard puts the grouped maintenance runway and recent service records beside a 310px rail. Garage uses a full-width panel for one bike and a two-column grid for multiple bikes; history and service-based charts occupy the lower canvas. Bike detail has schedules left and recent service/chart right. Settings separates Owner, Reminders and Session, with a backend-rule reference explaining the known inconsistency.

## Tokens and type
All colors are CSS variables in theme.css, mapped into Tailwind. This is the only application stylesheet; it contains tokens, font imports and base rules, with no component-layout selectors. Component and page layouts use Tailwind utilities. The legacy style.css is removed.

| Role | Dark | Light |
| --- | --- | --- |
| Page | #14120F | #E9E3D8 |
| Card | #1D1A16 | #FFFDF8 |
| Raised | #26221C | #E8E0D2 |
| Text | #F1ECE2 | #26221C |
| Muted text | #B5AC9C | #665D4E |
| Action amber | #FFB81C | #8B5700 |
| Overdue | #F69C87 | #9C3425 |
| Due soon | #D4C58D | #6C611C |
| On track | #A0C6A5 | #356640 |
| Paused | #B5B0A6 | #615C53 |

Barlow is the locally bundled UI font, with Barlow Condensed for headline numbers and runway remainders. Body is 15px, section headings 18px, page headings 28px, headline numbers 38px. Secondary metadata is 12–14px. All numbers use tabular figures. Status text uses icons and labels, not color alone. Semantic foreground/status colors are tested at 4.5:1 on page, card and raised surfaces. Due-soon olive/ochre and action amber were also visually inspected in both themes.

## Components and dependencies
The shadcn CLI copied the Radix-based Button, Input, Label, Select, Tabs, Dialog, Sheet, AlertDialog, Tooltip, Skeleton, Badge, Table, DropdownMenu and Separator into src/components/ui. All are used. The current registry uses the consolidated radix-ui package and cn merger. Components were restyled for semantic tokens, minimal shadows, visible focus and mobile touch targets.

Added runtime dependencies in this pass:

- radix-ui: the actual shadcn interaction primitives.
- class-variance-authority: shadcn button, badge and tab variants.
- cn: the current shadcn class merger.
- @number-flow/react: KPI and odometer headlines only, with respectMotionPreference enabled.
- cmdk: the desktop-only Ctrl/Cmd+K search palette, added after the core browser checks passed.
- @fontsource/barlow and @fontsource/barlow-condensed: local UI and numeric typography.

Kept TanStack Query, Sonner, Vaul, lucide-react, React Router, Tailwind 4, Vite and vite-plugin-pwa. Removed unused Axios/date-fns and redundant direct Radix package declarations; Radix still arrives through radix-ui and overlay dependencies. Removed temporary clsx/tailwind-merge declarations in favor of the registry's cn. NumberFlow, cmdk and the full requested shadcn foundation are no longer deferred. No chart library was added: small inline SVG charts cover the actual data requirements.

## Forms, navigation and authentication
The existing cookie-session/CSRF request client is unchanged. Firebase credentials are exchanged for a backend HTTP-only cookie. Session restore and logout still use backend endpoints. No registration or onboarding flow is exposed; server-side owner allowlisting is outside this frontend change.

Log service and mileage use Dialog on desktop and Vaul on mobile. Bike/schedule editors use Sheet on desktop and share their forms with mobile Vaul. Labels are visible and associated by nesting. Enter submits; overlays trap focus and restore it on close. Destructive actions and lower-odometer corrections use Radix AlertDialog. Failed writes preserve inputs and offer explicit Retry. Sonner is the only toast system. Writes never retry automatically.

The command palette is desktop-only and optional. It links all four destinations, each bike, Log service and Update mileage. Mobile bottom navigation remains independent.

## Charts and data semantics
Runway bar length is presentation-only: clamp(1 - backend remaining / backend interval, 0, 1). Status always uses the API classification. Both dimensions are shown for BOTH tasks. The diamond marks the dimension with the highest raw interval fraction used; it does not predict riding pace or independently classify status.

The API does not return a due-soon boundary. Tick marks are explicitly labelled dashboard references: 1,000 km and the default 7 days. The server's date-window configuration is not exposed, so a changed server date window cannot be reflected automatically. No threshold is inferred from status labels.

Remainders read “717 days overdue” or “2,839 km left”, never negative remaining values. Odometer lines plot service-log dates and readings only, with a visible disclaimer; they are not a complete odometer-reading history. Monthly service counts and spending cover the last 12 Manila calendar months. SVGs provide visible units/ranges and accessible text summaries. Spending excludes missing costs and reports how many records lacked cost.

History groups by bike ID, service date and odometer into always-expanded ledger visits. It preserves every record, including duplicate task names. Cost appears when any supplied record has a recorded cost, including zero. Notes remains flexible and visible; missing cells use a dash. Bike appears only when more than one bike is listed. Single-value contexts may use “Not recorded”. Date ranges filter loaded cursor pages, as labelled, since the API has no date-range query parameters.

## Backend gaps and unchanged inconsistencies
Dashboard classifies mileage due-soon at a fixed 1,000 km; bike detail uses 10% and 7 days; reminders use owner settings. Bike-detail task labels are joined from Dashboard while its count tiles retain the detail endpoint's counts. Settings explains this rather than reconciling it.

Other gaps: no returned progress, limiting dimension, threshold metadata, standalone odometer readings, service-plus-odometer atomic write, digest-time write, or bike name in history. Unresolvable bike IDs display “Removed bike”. The reported duplicate Air Filter Replacement records on 13 Nov 2026 at 7,161 km are not deduplicated or changed. Real owner records were not fetched to verify that report.

PWA icons and the manifest are retained. There is no service worker: it showed the previous site after every update, so `sw.js` now only removes itself from browsers that still have it. App data requires the network; no offline data synchronization or browser push enrollment is claimed.

## Audit remediation, 2026-12-13

Garage now focuses on bike management: identity, VIN, notes, odometer, schedule counts and management actions. It has no runway or charts. Container queries split wide panels and stack narrow cards. The sidebar no longer repeats an odometer.

Bike-detail schedule actions live in a visible ellipsis menu. Destructive actions occur only in management menus and use AlertDialog; shared editor footers contain no deletion links. Save buttons name the actual entity/action. Direct edit-schedule URLs wait for the schedule data before mounting their stateful form.

History uses one ledger with shared column headings: Date 92px, Odometer 84px right-aligned, Task 230px, flexible Notes, optional Cost and optional Bike. Visits are always expanded without group headers or chevrons. Date and odometer appear only on the first record of each visit, visits have hairline separators, and years have divider rows. Records use approximately 36px single-line rows with ellipsis and full-text titles. The second occurrence of a task within a visit is tagged “logged twice”; neither record is removed. Recent service now summarizes the latest three visits and their calendar-day ages in Manila.

For BOTH schedules, only the most consumed dimension carries the API status color; the other is neutral and secondary. Ties emphasize both. The limiting text and explanation above the runway identify this as a derived interval fraction, not a backend field. Overdue bars and status split have a heavier cap. Dark due soon is lighter than overdue/on-track; light due soon is saturated ochre. Chart text in light mode is darker.

Inline SVGs retain a minimum 340px plot width within their own horizontal scrolling region so 13px labels do not shrink to illegible sizes. Exact values are available through pointer/focus tooltips on chart marks. Month endpoints use month abbreviations and the current month is marked “to date.” Mobile access adds a nearby odometer action; unfiltered multiple-bike views say Choose bike rather than displaying an arbitrary bike’s reading.

Service entry pairs date/odometer and cost/notes on desktop, stacking on mobile. A next-due preview was intentionally not added: the backend has no preview endpoint and client-side due-target calculations remain prohibited. Local bootstrap errors include Moto Mate identity and a local-backend configuration hint. Local no-login behavior, CSRF and all product API contracts remain unchanged. No dependencies were added in this pass.

## Full-window layout refinement

The outer max-width cap is removed across all routes. The sidebar anchors at the left edge; each page uses the available window width. History has no fixed vertical height and uses page scrolling, with horizontal scrolling only when necessary. Ledger text uses single-line ellipsis with full-text titles instead of clipping. GarageCard and Preferences are separate feature components built from the shared shadcn primitives. The redundant Open bike button is removed; the card itself remains a link.

Settings now contains display preferences and reminder controls. Database owner identity remains an internal record relationship and is not shown as a user-managed account. Local-access and backend-rule explanation cards are removed; reminder controls retain a short, plain notice that due-soon rules currently differ between views.

## Sidebar refinement

The sidebar uses the shared shadcn Button and Separator primitives. A compact brand block sits above navigation; the active destination has a warm surface and accent edge. A separated footer contains labelled Quick actions, theme and collapse controls. Collapsed mode retains accessible icon buttons. The optional cmdk palette and independent mobile navigation are retained. No dependencies were added.

## Settings and editing

Settings, the home server page and a bike's details on the phone share the parts in `src/settings.tsx`: `SettingsSection`, `SettingsRow`, `SettingsToggleRow`, `SettingsFields` and `EditFieldSheet`. What can be edited is described once, in the lists in `src/fields.ts`, which the full forms use too.

- New editable field: add it to its list in `src/fields.ts`. It gets a row, an edit sheet and a place in the form. A new bike or reminder field also needs a value where its list is shown and support in the API and `src/local/store.ts`.
- New on/off choice: add a `SettingsToggleRow`.
- New category: add it to `src/settings-pages.ts` and its rows to `Preferences.tsx`. It gets its own address, a place in the category list and one in Quick actions.
- New page below a category: add a `SettingsRow` with `to`, and its route in `App.tsx`.

From 768px up, one category shows at a time and a field unfolds in its row: Enter saves, Esc cancels, and focus returns to the row. Phones show every category on one page and edit in a sheet. Bike details use the same rows on the bike page.

This replaces the separate display-preference and reminder cards described above, on desktop as well. There are no Account, Security or Billing groups because the app has no sign-in or payments. Settings that exist only in the Android app live in `src/local/PhoneSettings.tsx`, which the web build never loads.

## Phone polish

- Corners: 32px for a page's main card and sheets, 24px for groups and panels, 16px for inputs, pills for buttons.
- Sheets slide out before they close, so `Overlay` hands its children the way to close it.
- Android's back button closes what is open, then goes up a page, then leaves the app (`src/local/back.ts`).
- A button inside a form needs `type="button"` unless it submits.

## Desktop polish

- The page header, the sidebar and (from 1280px) the History table header stay in view. The sidebar folds below 1024px until someone chooses otherwise, and that choice is remembered.
- Everything that opens over the page animates from the rules in `theme.css`, by `data-slot`. The copied shadcn animation classes were removed because nothing defined them.
- Charts are drawn at their real width (`useWidth` in `visuals.tsx`), so text stays 13px. Each value's hover and focus area is a full-height column.
- Fields say what is wrong below themselves (`problem` in `fields.ts`). Failed saves show once, in the form.
- Tasks are grouped by status on the Dashboard, so rows there don't repeat it. Bike pages list tasks ungrouped and do show it.
- Loading, failed and empty are three different states: never show “none yet” before the data has arrived.
