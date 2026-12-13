# Moto Mate frontend design guide

## Layout and density
Desktop is the reference: a 210px sidebar (76px collapsed), a content canvas capped at 1600px, 24–28px page padding, 16px card padding and 16px section gaps. Every page uses a single 64px header row with a 28px noun title, date and actions. Mobile uses bottom navigation with reserved space; the mileage action becomes a labelled icon and Log becomes a compact button.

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

History groups by bike ID, service date and odometer into expandable visits. It preserves every record, including duplicate task names. Entirely empty Cost/Notes columns collapse; mixed missing cells use a dash. Single-value contexts may use “Not recorded”. Date ranges filter loaded cursor pages, as labelled, since the API has no date-range query parameters.

## Backend gaps and unchanged inconsistencies
Dashboard classifies mileage due-soon at a fixed 1,000 km; bike detail uses 10% and 7 days; reminders use owner settings. Bike-detail task labels are joined from Dashboard while its count tiles retain the detail endpoint's counts. Settings explains this rather than reconciling it.

Other gaps: no returned progress, limiting dimension, threshold metadata, standalone odometer readings, service-plus-odometer atomic write, digest-time write, or bike name in history. Unresolvable bike IDs display “Removed bike”. The reported duplicate Air Filter Replacement records on 13 Nov 2026 at 7,161 km are not deduplicated or changed. Real owner records were not fetched to verify that report.

PWA icons and asset service-worker generation are retained. App data requires the network; no offline data synchronization or browser push enrollment is claimed.
