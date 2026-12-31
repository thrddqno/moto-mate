# Moto Mate design guide

How the site and the Android app look and behave now. The reasons and the decisions behind them are in [docs/ux-plan.md](../docs/ux-plan.md).

## Structure

Four destinations, the same on both: **Home** (what is due, the odometer), **Maintenance** (Schedule and History), **Fuel & costs**, and **Settings**. They are listed in `src/destinations.ts`, which also sends old addresses to their new pages. One bike is chosen at a time, in the switcher at the top, and remembered.

- Under 768 px, and always in the app, `usePhone` gives the phone layout: bottom navigation, one column, forms in a sheet.
- From 768 px: sidebar, page header with the three log buttons, tables, forms in a dialog, details in a side panel. The sidebar folds below 1024 px until someone chooses otherwise.
- `Overlay` in `ui.tsx` opens every form. It hands its children the way to close it, so sheets slide out first.
- Android's back button closes what is open, then goes up a page, then leaves the app (`src/local/back.ts`).

## Style

Phone: Material 3 Expressive, with pills, 24 px cards and spring presses. Web: Minimalism & Swiss, with a grid, 8 px corners and one accent. Both share colours, fonts, icons, words and order.

All colours are variables in `src/theme.css`, the only stylesheet. Change them there, in both themes.

| Role | Variable | Rule |
| --- | --- | --- |
| Action | `--primary` | Amber means "you can act on this". Never a status, a chart or decoration. |
| Overdue, due soon, on track, paused | `--overdue` `--soon` `--track` `--paused` | Always with an icon and a word (`Status`). |
| Field edge | `--input` | At least 3:1 on the page, a card and a raised surface. |
| Fuel, services in charts | `--chart-fuel` `--chart-service` | Checked for colour blindness and 3:1 on a card. |

- One filled amber button per page. Other actions are tonal. Switches are amber when on.
- Barlow for text, Barlow Condensed (`font-display`) for figures. Nothing under 13 px.
- Cards only for something that stands alone. Lists are rows with dividers (`Rows`, `SettingsRow`). No card inside a card.
- Targets are at least 48 px on phones. A row with a switch or checkbox is one target.
- Text reaches 4.5:1. `tests/contrast.spec.ts` checks this and the 3:1 rules.
- Motion stays under 300 ms and stops when the system asks for less.

## Words

Use: odometer, task, due, last done, fill-up, visit. Avoid on screen: mileage, runway, template, dashboard, garage, backend, target. (Code and the API still use some of these.) Write "150 km over" and "5 days left", never a negative number.

## Forms

`src/forms.tsx` holds the three log forms. They share `useEntry` and `EntryForm`:

- **Drafts** (`drafts.ts`): kept on the device at every change, one per form and bike, together with the ID the entry will get. A repeated save can't add a second entry.
- **Doubts** (`odometer.ts`): an unlikely reading is asked about before saving, never refused.
- **Undo**: shown for eight seconds. It deletes only the version that was just saved.
- **Conflicts**: an entry changed or deleted elsewhere is asked about, and what was typed stays.
- Fields are described once in `fields.ts`. Errors show below the field (`problem`). A failed save shows once, in the form, with Retry. Nothing retries by itself.
- A button inside a form needs `type="button"` unless it submits.

A service visit is saved whole (`SaveVisitRequest`). One with a single item stores the total as that item's cost.

## Settings

`SettingsSection`, `SettingsRow`, `SettingsToggleRow`, `SettingsFields` and `EditFieldSheet` are in `src/settings.tsx`.

- New editable field: add it to its list in `src/fields.ts`. It also needs support in the API and `src/local/store.ts`.
- New category: add it to `src/settings-pages.ts` and its rows to `Preferences.tsx`.
- Settings only the Android app has live in `src/local/PhoneSettings.tsx`, which the web build never loads.

## Data shown

- Due status comes from the API or `src/local/rules.ts`, never from the page.
- Fuel economy is worked out in `src/fuel.ts`, from full tank to full tank. Where there is no figure, the reason is shown.
- Every record stays visible, also two of the same task in one visit ("logged twice") and those of removed bikes.
- Missing costs are left out of totals and counted next to them.
- Charts are inline SVG at their real width, so text stays 13 px. Each value has a full-height hover and focus area, and the chart a text summary.
- Loading, failed and empty are three different states. Never show "none yet" before the data has arrived.
- Server errors (500 and up) and lost connections are described in our own words (`api.ts`).

There is no service worker. `sw.js` only removes itself from browsers that still have the old one.
