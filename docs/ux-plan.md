# Moto Mate UX plan

Status: approved with changes, 31 December 2026. All phases are approved for building; nothing is merged or deployed yet.

This repository is public, so this plan contains no plates, real records, addresses or tokens. Every number in an example is fictional.

**How the audit was done.** I ran the backend image that is currently deployed, and the site built from this branch, against a separate throwaway database filled with fictional bikes. I checked 412, 1024 and 1440 px with no bikes, one bike and three bikes. The phone build ran in a desktop browser with its SQLite layer replaced by a stand-in, so native parts were checked from code only. Section 9 lists what that leaves unverified.

---

## 1. What exists today

### Built and in use

| Part | What it is |
| --- | --- |
| `backend/` | Spring Boot API with PostgreSQL. Bikes, schedules, service logs, dashboard, sync. |
| `web/` | React site. Opens without a login, on this computer only. |
| Android app | **A real app built around a web UI.** Capacitor packages the same React code, but `src/api.ts` answers from on-device SQLite (`src/local/`), so it works with the server off. It also has native background sync, local notifications and a home screen widget. It is neither the responsive site nor a fully native app. |
| Sync | The phone queues each change and replays it through `POST /api/v1/sync`. The server then returns a full snapshot, which replaces the phone's records. |

The site below 768 px and the Android app share one phone layout (`src/phone.tsx`). Desktop has a separate one, mostly in `src/App.tsx`. They already differ in names, order and content.

### Planned, or only partly there

| Item | State |
| --- | --- |
| **Fuel and fuel economy** | **Not built.** There is no table, endpoint, screen or sync operation. This plan adds it; it does not reorganise it. |
| Editing or deleting a service record | Not built. History says "Records can't be edited or deleted." |
| Odometer history | Not built. Each bike stores one number, with no date for it. |
| Custom maintenance tasks | The API can create them. No screen uses it, and the phone store has no route for it. |
| Server reminders | Built but broken, see below. |
| `PLAN.md` | An older plan (untracked) for an online-only app with logins. Superseded by the code. |

### Old code

- **The Expo app is gone.** Commit `a81cbf7` removed `mobile/`. Only Git history remains. Ignore it.
- Interactive Firebase login is gone from the site. The server code for it remains, switched off by single-owner mode.
- `break_in_tracker`, `image_url`, `unit_preference` and per-schedule `notifications_enabled` exist in the database with no screen. Leave them alone.

### Things that are broken now

I found these by running the app, not by reading about it.

| # | Defect | Evidence |
| --- | --- | --- |
| B1 | **On the site, only the first save after loading a page works.** Later saves say "Access denied" until you reload. | The server clears its CSRF cookie after a write. `src/api.ts` keeps reusing its first token. First save 201, next two 403. The phone app is not affected. |
| B2 | **On the site, editing any detail on a bike's page always fails** with "Validation failed". The nickname shows as "Add". | `MotorcycleDetailResponse` has no `name`, so the save sends none. |
| B3 | **The server's daily reminder job fails for every schedule.** | Running it logged "Could not initialize proxy" for each one. Even if fixed, no screen registers a device to receive its messages. Phone notifications are separate. |
| B4 | **Logging an old service moves the next due point backwards.** | Oil done today at 10,000 km: due 11,700. Then logging one from 200 days ago at 5,000 km: due 6,700. The newest *entry* wins, not the newest *service*. |
| B5 | **Removing a bike hides its history**, although the dialog says history is kept. | 4 records before, 0 after. The rows remain in the database but no screen can reach them. |
| B6 | "Last service" can be wrong. | Showed Jan 5, 2025 for a bike serviced Jun 14, 2026. It takes the last record *entered*. |
| B7 | History paging can skip records that share a timestamp. | 60 rows with one timestamp: 50 returned. Unlikely today, but certain to matter once several services are saved together. |

### Sync decisions treated as constraints

Kept: phone-first storage, replayed operations with IDs, full snapshot on return, newest edit wins, home network only, token required.

**There is no "highest reading wins" rule.** The rule is "newest edit wins" for the whole bike record. A mistyped high odometer can therefore be corrected today. That property must survive this plan, so nothing here may use the highest reading as the current one.

Five sync behaviours cause data problems. I flag them here and fix only what logging needs:

| # | Problem | Handling |
| --- | --- | --- |
| S0 | **The phone replaces its records with whatever snapshot it gets.** Tested against the real `store.ts` and `sync.ts` with nothing waiting: an empty server took the phone from 1 bike, 18 tasks and 1 log to 0, 0 and 0, with no message. A server restored from an old backup removed the newer log. A reset server with one log waiting also emptied the phone and left only the refused change. | Not handled today. First item of Phase 1b, see "Snapshot safety". |
| S1 | **Renaming a bike on the PC can discard an odometer update from the phone.** They share one timestamp. Confirmed: the phone's reading came back `SUPERSEDED`. | Fixed in Phase 1b by storing readings separately. |
| S2 | A service logged on the phone is refused if that task was removed on the PC. It then disappears from the phone's history, and the only action offered is Discard. The README says logs from both sides are always kept. | Phase 1b: accept it and keep the task removed. Phase 4: show what a refused change contains. |
| S3 | An operation type the server doesn't know fails the whole batch with a 500. Nothing is lost, but nothing syncs. | Always release the server before the phone app. |
| S4 | Android backup is enabled (`allowBackup="true"`) with no exclusion rules, while the Privacy page says records go only to your home server. | Phase 1a: exclude the sync token and database from Android backup. |

---

## 2. The five biggest problems

**1. Saving is not trustworthy.** B1, B2 and B4, plus no way to fix a wrong record, mean the log can be wrong with no remedy.
*Decision:* repair these first. Make every entry editable and deletable, and recalculate due items from the remaining entries.

**2. The odometer is typed twice and has no memory.** Logging a service at 10,500 km leaves the bike at 10,000 km. The app also can't say how old a reading is. "Updated today" really means the bike record changed, even if only its name did.
*Decision:* store dated readings. Any log with a reading updates the bike. The current value is the latest by date, never the highest.

**3. "Due soon" has three definitions.** The Dashboard uses 1,000 km, the bike page 10% of the interval, and reminders your own settings. On one test bike the tile said 1 due soon while the list below it showed 2. With 1,000 km, a 1,700 km oil change is "due soon" for 59% of its life.
*Decision:* one rule everywhere, using your two reminder settings (default: 10% of the interval, or 7 days). Those settings are already shared between the PC and phone, see section 6.

**4. The same information appears on several pages, and Home is buried.** With three bikes, desktop Dashboard is 4,050 px tall: every task, every bike, and four charts. Schedules appear on two pages, odometer charts on three, "Update mileage" on three.
*Decision:* Home shows one bike and only what needs attention. Schedules, history, costs and bike details each get one home.

**5. Logging is slow, and it forgets.** One service takes 6 to 7 taps. Three in one visit take about 18 to 21. Fuel can't be logged. Closing a half-filled form loses it without warning. The selected bike resets every time the app starts.
*Decision:* three large actions on Home, one form per visit, saved drafts, and one remembered bike.

---

## 3. Audit

### Pages

Severity: **High** loses data, misleads or blocks. **Medium** slows a common job. **Low** is untidy.

| Page | Its one job | Main action | What gets in the way | Severity | Verdict |
| --- | --- | --- | --- | --- | --- |
| Dashboard, phone | What needs attention | Log | Opens on "All bikes" every time, so the odometer is hidden behind "Mileage". 10 attention rows with three bikes, 2,308 px tall. The Log button covers the figures on the right of the rows beneath it. | Medium | Keep, becomes Home |
| Dashboard, desktop | Same | Log service | 4,050 px at 1440 and 5,641 px at 1024 with three bikes. Three "Update mileage" cards plus one in the header. Four stat tiles repeat the list and the status bar. | High | Keep, cut down |
| Garage | Manage bikes | Add bike | Repeats odometer, counts and logging from the Dashboard. "Last service" can be wrong (B6). | Medium | Move to Settings, Bikes |
| Bike page | Everything about one bike | Log service | Four jobs on one page. On desktop, overdue tasks sit *below* on-track ones. Tile and list disagree. Edits fail (B2). | High | Split: schedule to Maintenance, details to Settings |
| History | Look back | Log service | On desktop, charts push the records down. Date filters cover only loaded records. Nothing can be corrected. | High | Merge into Maintenance |
| Settings, phone | Change a setting | None | Five groups on one long page, 1,303 px in the app. | Medium | Replace with an index |
| Settings, desktop | Same | None | One category at a time already works well. | Low | Keep, rename pages |
| Reminders | When to be told | None | A note admits that other pages use different limits. On the site, nothing says that only the phone notifies. | Medium | Keep, fix the rule and wording |
| Preferences | Appearance | Dark mode | "Units" looks like a setting but can't change. | Low | Rename Appearance |
| Privacy | Where records live | None | A text page. Contradicted by Android backup (S4). | Low | Merge into Data |
| About | Version | None | Fine. | Low | Keep |
| Home server (app) | Sync state | Sync now | Refused changes can't be inspected, only discarded. | Medium | Keep as Sync |
| Page not found | Get back | Back to Dashboard | Fine. | Low | Keep |

### Forms and dialogs

| Item | What gets in the way | Severity | Verdict |
| --- | --- | --- | --- |
| Log picker ("What do you want to log?") | An extra step before every log. | Medium | Delete from Home. Keep for the widget. |
| Bike choice | Needed only because the bike isn't remembered. | Medium | Keep for the widget only |
| Log service | One task per save. The odometer starts empty and doesn't update the bike. The task list isn't sorted by what is due. Future dates are accepted. | High | Replace with a visit form |
| Update mileage | Filled in with the old value but not focused, so you tap and clear it first. 143,000 after 14,250 was saved without a question. | High | Rework |
| Lower reading warning | Good idea. Doesn't say what the last reading was, or offer to fix it. | Medium | Rework |
| Bike form | Fine. Only the nickname and odometer are required. | Low | Keep |
| Schedule form | Clear. No removal actions inside it. | Low | Keep |
| Remove dialogs | Wording is false for bikes (B5). | High | Reword, make history reachable |
| Command palette (Ctrl K) | Useful on desktop. | Low | Keep, new names |

### States

| State | Today | Verdict |
| --- | --- | --- |
| No bikes | Clear, with one button. | Keep |
| No history | Says "All caught up" or "On track" for a new bike, because every task is assumed done the day the bike was added. | Medium: say it is an assumption |
| Loading | Skeletons in place. | Keep |
| Error | Shows raw text such as "Internal server error" and "Failed to fetch". | Medium: plain wording |
| Site offline after loading | Old data with no notice. | Medium: add a notice |
| App offline | Works fully, but only Settings says so. | Low: small status on Home |
| Overdue | Strong and clear. | Keep the emphasis, change the colour use |

### Older problems

| Problem | Now |
| --- | --- |
| Garage clips at 1440 px with two bikes | **Fixed.** No overflow with a full two-column row at 1440, or at 1024 and 412. |
| "Remove bike" inside the schedule form | **Fixed.** Removal is only in the ⋯ menus. |
| Schedule row actions take an extra line | **Fixed.** One ⋯ button on the same row. |
| History repeats table headers | **Fixed.** One shared header with year dividers. |

### Taps

Counted from the open app on Home, with a script for today's numbers. Typing digits is not counted; tapping into a field is. "Several" means more than one bike.

| Task | Today, one bike | Today, several | Proposed, either |
| --- | --- | --- | --- |
| Update the odometer | 3 | 4 | **2** |
| Log fuel, litres and odometer | Not possible | Not possible | **3** (4 with the amount paid) |
| Log one service that is due | 3 | 3 | **2** |
| Log one service that isn't due | 6 | 7 | **4** |
| Log three services in one visit | about 18 | about 21 | **6** (7 with a cost) |
| See what is due next and why | 0 | 0, bikes mixed | **0** |
| Correct a wrong odometer | 3 | 4 | **3** |
| Correct a wrong service | Not possible | Not possible | **5**, or 1 with Undo just after saving |
| Change an interval | 6 | 6 | **4** |
| Switch bikes | n/a | 1, forgotten on restart | **2**, remembered |

Switching costs one more tap than today's chips. That is worth it: the bike's name stays visible on every page and never has to be chosen again inside a form.

The proposed counts assume the keypad opens by itself with the first field focused. Android sometimes blocks that; if it does, add one tap.

---

## 4. Structure

Your proposed structure holds up. The audit changes three details:

- **Odometer readings appear in Maintenance history**, beside services, because that is where you look for a wrong number.
- **Fuel entries live only in Fuel & costs.** Service costs appear there as totals that link back to the visit.
- **Other bikes get one line on Home** when they need attention, replacing "All bikes". Otherwise an overdue second bike would be invisible.

### Sitemap

```
Home                      /home
Maintenance
  Schedule                /maintenance
    One task              /maintenance/tasks/:taskId
    Add a task            /maintenance/tasks/new
  History                 /maintenance/history        services and odometer readings
    One visit             /maintenance/history/:visitId
Fuel & costs              /costs
  One fill-up             /costs/fuel/:fuelId
Settings                  /settings                   index only
  Bikes                   /settings/bikes
    One bike              /settings/bikes/:bikeId
    Add a bike            /settings/bikes/new
  Reminders               /settings/reminders
  Appearance              /settings/appearance
  Data                    /settings/data
  Sync (app only)         /settings/sync
  About                   /settings/about
```

Logging forms open over the current page and have no address of their own. The selected bike is stored on the device, not in the address.

### Old to new addresses

| Old | New | Also |
| --- | --- | --- |
| `/`, `/sign-in`, `/sign-up`, `/welcome`, `/profile-setup` | `/home` | |
| `/dashboard` | `/home` | Change the PWA `start_url` and `backFrom` in `local/back.ts` |
| `/bikes` | `/settings/bikes` | |
| `/bikes/new` | `/settings/bikes/new` | |
| `/bikes/:id` | `/maintenance` | Selects that bike |
| `/bikes/:id/edit` | `/settings/bikes/:id` | |
| `/bikes/:id/schedules/new` | `/maintenance/tasks/new` | Selects that bike |
| `/bikes/:id/schedules/:taskId/edit` | `/maintenance/tasks/:taskId` | Selects that bike |
| `/history` | `/maintenance/history` | |
| `/settings/preferences` | `/settings/appearance` | |
| `/settings/privacy` | `/settings/data` | |
| `/settings/server` | `/settings/sync` | App only |
| `/settings/reminders`, `/settings/sync`, `/settings/about` | Unchanged | |

An unknown bike ID opens the new page with the current bike and says "That bike was removed." Redirects replace the history entry, so Back doesn't loop.

### Feature map

| Feature today | New home |
| --- | --- |
| Most urgent task, overdue and due-soon lists | Home |
| On-track tasks, all tasks with both limits | Maintenance, Schedule |
| Stat tiles, status split bar | Replaced by counts in the Schedule group headings |
| Overdue / due soon / on track filter | Schedule groups, on-track one collapsible |
| "All bikes" view | "Other bikes" line on Home; "All bikes" filter in History and Fuel & costs |
| Update odometer | Home. Also in the header on desktop, and Ctrl K |
| Log service | Home, and from any task. Also in the header on desktop, and Ctrl K |
| Recent visits | Maintenance, History |
| History list, task search, date range | Maintenance, History |
| "Logged twice" tag | Kept in History |
| Notes and cost per service | Kept on each item in a visit |
| Odometer chart | Maintenance, History |
| Services per month chart | Maintenance, History |
| Spend chart | Fuel & costs |
| Add, pause, resume, edit, remove a schedule | Maintenance, one task |
| Add, edit, remove a bike; VIN, plate, notes | Settings, Bikes |
| Counts per bike | Bike switcher |
| Reminder switch, time, days, percent | Settings, Reminders |
| Theme | Settings, Appearance. Sidebar shortcut stays |
| Where records live | Settings, Data |
| Server address, token, sync now, waiting, refused changes | Settings, Sync |
| Version, release notes | Settings, About |
| Ctrl K palette, collapsible sidebar | Kept on desktop |
| Home screen widget, its bike and ask settings | Kept. Its picker gains Fuel |
| Local notifications, background sync | Kept |
| Refresh button with time | Removed. The site refetches when you return to it; the offline notice shows the time |

---

## 5. Wireframes

`▾` opens a chooser. `[ ]` is a button. `(!)` overdue, `(~)` due soon, `(✓)` on track; each is an icon with a word.

### Shared frame

Phone, on every page:

```
┌──────────────────────────────┐
│ Daily Scooter ▾              │  bike switcher
│ ...page...                   │
├──────────────────────────────┤
│ Home  Maintenance  Fuel  ⚙   │  labels: Home, Maintenance,
└──────────────────────────────┘  Fuel & costs, Settings
```

Desktop, 1024 px and up. The sidebar folds to icons below 1024 px:

```
┌────────────────┬──────────────────────────────────────────────────────┐
│ Daily Scooter ▾│ Page title            [Odometer] [Service] [Log fuel] │
│                ├──────────────────────────────────────────────────────┤
│ Home           │                                                      │
│ Maintenance    │                    page                              │
│ Fuel & costs   │                                                      │
│ Settings       │                                                      │
│ ────────────── │                                                      │
│ Quick actions  │                                                      │
│ Dark / light   │                                                      │
│ Collapse       │                                                      │
└────────────────┴──────────────────────────────────────────────────────┘
```

The header actions show on Home, Maintenance and Fuel & costs, not in Settings.

Bike switcher. With one bike, the name is plain text and nothing opens:

```
│ Choose a bike                │
│ ● Daily Scooter     14,250 km│
│   (!) 2 overdue              │
│ ○ Weekend Tourer    38,200 km│
│   (✓) On track               │
│ Manage bikes                 │  goes to Settings, Bikes
```

### Home, phone

**Overdue, one item**

```
│ Daily Scooter ▾              │
│ 14,250 km                    │  tap: update the odometer
│ Read today                   │
│ ┌──────────────────────────┐ │
│ │ (!) Overdue              │ │
│ │ Gear Oil Change          │ │
│ │ 150 km over              │ │  largest text on the page
│ │ Was due at 14,100 km     │ │
│ │                [Log this]│ │
│ └──────────────────────────┘ │
│ Next                         │
│ Engine Oil Change   (~)      │
│ 150 km left, at 14,400 km    │
│ See full schedule            │
├──────────────────────────────┤
│ [Log fuel] [Service] [Odo.]  │  56px high, above the tab bar
```

**Several overdue.** Every overdue item is listed, worst first. Due-soon items stop at three.

```
│ 14,250 km · read today       │
│ ┌──────────────────────────┐ │
│ │ (!) 3 overdue            │ │
│ │ Gear Oil Change          │ │
│ │ 150 km over              │ │
│ │ Was due at 14,100 km     │ │
│ │ ──────────────────────── │ │
│ │ Air Filter     150 km over │
│ │ Brake Fluid    5 days over │
│ │     [Log these together] │ │  opens one visit, all three ticked
│ └──────────────────────────┘ │
│ Next                         │
│ (~) Engine Oil   150 km left │
```

**Due soon**

```
│ ┌──────────────────────────┐ │
│ │ (~) Due soon             │ │
│ │ Coolant Flush            │ │
│ │ 5 days left              │ │
│ │ Due Jan 5 or at 60,000 km,│ │
│ │ whichever comes first    │ │
│ │                [Log this]│ │
│ └──────────────────────────┘ │
```

**Nothing due**

```
│ ┌──────────────────────────┐ │
│ │ (✓) Nothing due          │ │
│ │ Next: Engine Oil Change  │ │
│ │ 1,240 km left,           │ │
│ │ at 15,490 km             │ │
│ └──────────────────────────┘ │
│ See full schedule            │
```

**Old odometer reading**, 14 days or more. The notice goes above the due card, because it changes how far to trust it:

```
│ 14,250 km                    │
│ Read 23 days ago             │
│ ┌──────────────────────────┐ │
│ │ Distances may be behind. │ │
│ │ [Update odometer]        │ │
│ └──────────────────────────┘ │
│ (~) Engine Oil Change        │
│ 150 km left                  │
│ Based on the reading from    │
│ Dec 8                        │
```

Items due by date don't carry that last line.

**No service history yet**

```
│ (✓) Nothing due yet          │
│ Counting from 14,250 km on   │
│ Dec 31, when you added this  │
│ bike. Add past services to   │
│ make this accurate.          │
│ [Add a past service]         │
```

**No bikes.** No quick actions, because there is nothing to log:

```
│ Moto Mate                    │
│ Add your bike to see what it │
│ needs next.                  │
│ [Add bike]                   │
```

**Offline or waiting to sync.** On the app this is normal, so it is one quiet line and everything still works:

```
│ Saved on this phone. 2 changes will sync at home. │
```

On the site, records can't be saved while the server is down:

```
│ Can't reach the server. Showing records from 2:14 PM.  [Retry] │
```

Logging buttons stay active. A failed save keeps the form and its draft.

**Other bikes**, only when one needs attention:

```
│ Weekend Tourer: 3 overdue  › │  switches to it
```

**Loading:** the bike name and odometer first, then grey blocks in place. **Error:** "Couldn't load your records. [Retry]".

### Home, desktop

The same content and order in two columns. At 1024 px they stack.

```
│ Home                              [Odometer] [Service] [Log fuel]     │
├────────────────────────────────────────┬──────────────────────────────┤
│ (!) 3 overdue                          │ Odometer                     │
│ Gear Oil Change      150 km over  [Log]│ 14,250 km                    │
│   Was due at 14,100 km                 │ Read today                   │
│ Air Filter           150 km over  [Log]├──────────────────────────────┤
│ Brake Fluid          5 days over  [Log]│ Other bikes                  │
│                [Log these together]    │ Weekend Tourer: 3 overdue  › │
│ Next                                   │                              │
│ (~) Engine Oil       150 km left       │                              │
│ See full schedule                      │                              │
```

### Maintenance, Schedule

Phone:

```
│ Daily Scooter ▾              │
│ [ Schedule | History ]       │
│ (!) Overdue 3                │
│ Gear Oil Change  150 km over │
│ Was due at 14,100 km       › │
│ (~) Due soon 1               │
│ Engine Oil       150 km left │
│ At 14,400 km               › │
│ (✓) On track 13            ▾ │
│ Paused 1                   ▾ │
│ [Add a task]                 │
```

Desktop: the same groups as a table with one header row.

```
│ Task             Status       Left           Due              Every     Last done      │
│ Gear Oil Change  (!) Overdue  150 km over    14,100 km        5,000 km  9,100 km, Nov 6│
│ Coolant Flush    (✓) On track 730 days left  Dec 30, 2028     30,000 km Not logged     │
│                               30,000 km left or 44,250 km     or 730 d                 │
```

One task. One field is edited at a time; desktop shows this in a side panel:

```
│ ‹ Engine Oil Change          │
│ (~) Due soon                 │
│ 150 km left, at 14,400 km    │
│ [Log this service]           │
│ Every            1,700 km  › │
│ Counted by       Distance  › │
│ Last done 12,700 km, Nov 16  │
│ Tracking         On        › │  pause or resume
│ Past services                │
│ Nov 16  12,700 km     ₱520 › │
│ Remove task                  │
```

"Tracking" is today's Active switch under a plainer name. The row says that pausing hides the task from Home and stops its reminders.

### Maintenance, History

Phone:

```
│ [ Schedule | History ]       │
│ [Search]  [Filter]           │
│ 2026                         │
│ Dec 31  14,250 km  Odometer› │
│ Nov 16  12,700 km    ₱1,620  │
│   Brake Pads, Engine Oil   › │
│ Trends                     ▾ │  odometer and services charts
```

Filter holds: this bike or all bikes, services or odometer readings, from, to. Removed bikes appear under "All bikes" with "(removed)" after the name, which makes B5's promise true.

Desktop: today's table, plus a row click that opens the visit in a side panel. Charts move below the table. Dates filter every record, not only loaded ones.

One visit:

```
│ ‹ Visit, Nov 16, 2026        │
│ Date              Nov 16   › │
│ Odometer       12,700 km   › │
│ Brake Pads         ₱1,100  › │
│ Engine Oil           ₱520  › │
│ [Add a service]              │
│ Total              ₱1,620  › │
│ Notes                      › │
│ Delete visit                 │
```

### Fuel & costs

Phone:

```
│ Daily Scooter ▾              │
│ 48.2 km/L                    │
│ Average of 6 full tanks      │
│ This year          ₱9,240    │
│ Fuel ₱6,120 · Service ₱3,120 │
│ [monthly bars, two labelled series]
│ Fill-ups                     │
│ Dec 30  14,210 km            │
│ 4.1 L   ₱262    49.0 km/L  › │
│ Dec 22  14,009 km            │
│ 2.0 L   ₱128               › │
│ Partial fill, counted next time│
```

When there is no figure: "No fuel economy yet. It needs two full tanks in a row."

Desktop: totals and chart on the left, fill-ups as a table on the right. Columns: Date, Odometer, Litres, Paid, Price per litre, Distance, km/L or the reason there is none.

### Settings

Phone index. Desktop keeps this list on the left with the chosen page on the right, opening on Bikes:

```
│ Settings                     │
│ Bikes            2 bikes   › │
│ Reminders        On, 8 AM  › │
│ Appearance       Dark      › │
│ Data                       › │
│ Sync      Synced 2:14 PM   › │  app only
│ About            v0.4.0    › │
```

| Page | Content |
| --- | --- |
| Bikes | One row per bike, then [Add bike]. |
| One bike | Nickname, make, model, year, plate, VIN, notes, each edited alone. Remove bike at the bottom. |
| Add a bike | Today's form. Nickname and odometer required. |
| Reminders | Daily reminder (app), time shown, days before due, percent of distance left. "These also decide what Home calls due soon." On the site: "Reminders are sent by the phone app." |
| Appearance | Dark mode. "Distances are in km and costs in pesos." |
| Data | Where records are kept. Last successful backup: when, how large, and a warning if it is over 48 hours old. |
| Sync | Last synced, waiting, Sync now, address, token, and refused changes with their contents. |
| About | Version, what's new. |

### Log forms

A sheet from the bottom on phones, a dialog on desktop. Save stays above the keypad. The bike name is in the title.

```
FUEL                             SERVICE                        ODOMETER
│ Log fuel              ✕ │      │ Log service           ✕ │    │ Update odometer      ✕ │
│ Daily Scooter ▾         │      │ Daily Scooter ▾         │    │ Daily Scooter ▾        │
│ Odometer (km)           │      │ What was done?          │    │ Odometer (km)          │
│ [            ]          │      │ ☑ Gear Oil   150 over   │    │ [            ]         │
│ Last: 14,009, Dec 22    │      │ ☑ Air Filter 150 over   │    │ Last: 14,250, Dec 31   │
│ Litres      Paid (₱)    │      │ ☐ Engine Oil 150 left   │    │ [Save odometer]        │
│ [     ]     [      ]    │      │ ☐ ...all other tasks    │    │ Fix the last reading   │
│ Full tank          (on) │      │ Odometer (km)           │
│ More: date, missed a    │      │ [            ]          │
│ fill-up, notes        ▾ │      │ Total cost (₱)          │
│ [Save fuel]             │      │ [            ]          │
└─────────────────────────┘      │ More: date, cost per    │
                                 │ item, notes           ▾ │
                                 │ [Save 2 services]       │
```

---

## 6. Logging and data safety rules

### Logging

1. **Required fields.** Odometer: the reading. Fuel: odometer and litres. Service: one task or Other item, and the odometer. Everything else is optional.
2. **Defaults.** Date is today, in Manila time. Bike is the selected one. Full tank is on. If the odometer was read today, service forms start with it filled in; otherwise the field is empty and the last reading shows below. Never fill in an old reading, because it is too easy to save by mistake.
3. **Keypads.** Whole-number keypad for km, decimal for litres and pesos. The first empty required field is focused, and Next moves on.
4. **One visit, many services.** One date, one odometer, one total. "Other work" at the end of the list adds an item by name, for anything not on the schedule. Cost per item is optional. If item costs are given, their sum fills the total; a different total is allowed and shown as "₱200 not itemised".
5. **Double taps.** Each form creates its entry's ID when it opens, so a repeated save can't create a second entry.
6. **After saving.** "Service logged. Next at 19,250 km. [Undo]" for eight seconds. Undo deletes the entry through the normal path.

### Odometer

Each reading is stored with its date and source: entered by itself, or part of a fill-up or a visit.

**Current odometer:** go through readings by date, then by time entered.
- A later date replaces the value.
- On the same date, a reading entered by itself replaces the value. One from fuel or service only raises it, so logging this morning's service after this afternoon's fill-up doesn't lower the bike.

It follows that:
- A past-dated entry never lowers the current reading.
- A wrong high number stops winning as soon as it is edited, deleted, or followed by a correct reading.
- Two devices adding readings can't erase each other's.

**Ask before saving when** a reading is:
- lower than the one before it by date,
- higher than the one after it by date, or
- more than 300 km per day above the one before it, counting at least one day.

> 142,500 km is 128,250 km more than yesterday. Is that right?
> [Change it] [Yes, save it]

> 14,250 km is lower than your last reading, 142,500 km on Dec 30.
> [Fix the Dec 30 reading] [Save as a new reading]

The first option is the main button. The second is for when the earlier reading was right and this one is lower for some other reason. Future dates are refused.

**A replaced instrument cluster is not supported.** If a new cluster starts from a lower number, due points based on distance still refer to the old one and will be far too high. Saving a lower reading does not fix them. Until this is supported, the workaround is to log each distance-based service again at the new reading. The warning says so.

### Editing and deleting

- Every reading, fill-up and visit can be edited and deleted. Deleting asks first and names the entry: "Delete the Nov 16 visit? Its 2 services will no longer count. Next due dates will change."
- Deletes stay soft (`deleted_at`), matching the existing design.
- After any change the server recalculates from what remains: the current odometer, then each affected task's last-done and next-due.
- **Last done is the latest service by date**, then by time entered. This fixes B4. If none remain, the task returns to its starting point, stored separately from now on.
- Removing a bike says: "Its history stays in Maintenance under All bikes."

### Due status: one definition

For each limit a task has: *km left* = next due km − current odometer. *Days left* = next due date − today in Manila.

| Status | When |
| --- | --- |
| Overdue | Either limit is at 0 or below. At exactly 0, show "Due now" or "Due today". |
| Due soon | Not overdue, and km left ≤ your percent of the interval, or days left ≤ your days. |
| On track | Neither. |
| Paused | Switched off. Never counted. |

Percentages round down to whole km. The first limit shown is the one with the smaller share of its interval left. Home, Maintenance, reminders, the widget and the switcher all use this.

Tasks go by status, then by what comes up soonest, counting 20 km as a day (`byUrgency`). The service form goes by the figures it shows: km left, then days left (`byLeft`). Both went by share of the interval at first, which named the wrong task as next.

**The two settings are already shared.** They are stored per owner on the server (`users.reminder_threshold_percent` and `reminder_threshold_days`). The phone keeps a copy, queues a change as `UPDATE_NOTIFICATION_SETTINGS`, and takes the server's values with each snapshot. The two can differ only while a change waits to sync; the newer change then wins. Nothing needs to move in 1b. The daily reminder on/off switch is stored per phone, which is right, because it concerns that phone's notifications.

**Shared test cases.** One file, `backend/src/test/resources/rules-cases.json`, is read by both JUnit and Vitest. The web tests already read backend files this way for the templates. It covers due status, last done after edits, current odometer, and fuel economy. Neither side can change a rule without failing the other's tests.

### Fuel economy

- Measured only between two full tanks: distance between them ÷ all litres added after the first, up to and including the second. Partial fills in between are included.
- The average is total distance ÷ total litres across measured stretches, not an average of averages.
- Shown as km/L with one decimal.

| Instead of a number | When |
| --- | --- |
| "Needs a full tank before this one" | First full tank |
| "Partial fill, counted next time" | Not a full tank |
| "Skipped, a fill-up was missed" | Marked as missed; measuring restarts at this tank if it is full |
| "Check the odometer" | Distance is zero or negative |
| "Check the litres or odometer" | Result is outside 5 to 150 km/L |

A missed fill-up can't be detected reliably, so the form offers a switch for it.

### Unfinished forms (Phase 3)

- Saved on the device at every change, one per form and bike. Closing, going back or the app being stopped loses nothing.
- Reopening restores it with "Unfinished from 2:04 PM. [Start over]". Removed after a successful save.
- A refused or failed save keeps the form open with its values.

### Sync additions

- New operations, each added in the phase that needs it:

  | Phase | Operations |
  | --- | --- |
  | 1b | `SAVE_READING` (create) |
  | 1c | `SAVE_READING` (edit), `DELETE_READING`, `SAVE_LOG`, `DELETE_LOG` |
  | 3a | `SAVE_FUEL`, `DELETE_FUEL` |
  | 3b | `SAVE_VISIT`, `DELETE_VISIT` |

  "Save" creates or replaces by ID. Two edits of one entry: the newer wins, as today.
- **Operations from Phase 1 keep working after visits exist.** `SAVE_LOG` on a service that is alone in its visit updates the visit. If the visit holds others and the date or odometer changed, that service moves to a visit of its own. `DELETE_LOG` removes one service, and the visit too when it was the last item. `CREATE_LOG` creates a visit with one service.
- The bike's odometer is no longer part of the bike record's edit conflict. This fixes S1.
- The old `UPDATE_MILEAGE` and `CREATE_LOG` operations and their endpoints keep working. The server turns them into readings and visits, so an older phone app and its waiting changes stay safe.

### Deleted on one device, edited on the other

Every edit and delete carries the version it was based on (the entry's `updatedAt` when it was opened). The server compares versions, not clocks.

| What the server finds | Result |
| --- | --- |
| Delete, and the entry is unchanged since | Deleted, and the deletion reaches the other device |
| Delete, but the entry was edited since | **Not deleted.** Answer `CONFLICT`, with the edited entry |
| Edit, but the entry was deleted since | **Stays deleted.** Answer `CONFLICT`; the edit is kept on the device that made it |
| Same operation sent twice | Applied once, as today |

- The phone lists a conflict on Home and in Sync, with both versions: "You changed this visit here, but it was deleted on the PC. [Restore with my changes] [Leave deleted]", or "You deleted this visit here, but it was changed on the PC. [Delete anyway] [Keep it]". It stays until answered.
- The site gets the same conflict as a 409, keeps the form open, and offers the same choice.
- **An old copy can't bring an entry back.** Deleted entries keep their ID in the database for good. A normal save or a repeated create for a deleted ID never revives it. Only "Restore with my changes" does, and it says so explicitly in the operation.
- Deleting a bike follows the same rule: a log made on the other device before it learned of the deletion is a conflict, not a silent refusal.

### Snapshot safety

The phone replaces its records only when all three checks pass. If one fails, it changes nothing, stops syncing, and keeps its waiting changes.

1. **Same server.** The database holds a permanent random server ID, created by the migration. The phone remembers it after first connecting and sends it with each sync.
2. **Not an older copy.** A restored backup has the *same* server ID, so an ID alone isn't enough. Each successful sync also stores a new random checkpoint on the server and returns it. The phone sends its last one. A server that doesn't know it has been restored or reset.
3. **Nothing missing without a deletion.** The snapshot lists the IDs of deleted entries. Every record on the phone must be in the snapshot, in that list, or still waiting to be sent. An unexpectedly empty server fails here.

Checks 1 and 2 run on the server **before** it applies any waiting change, so background sync is covered too. A normal deletion passes, including deleting the last bike.

What you see:

> **This server doesn't match your phone.** It looks like an older copy: it lacks 3 records that are on this phone. Nothing was changed.
> [Keep my phone as it is] [Send the phone's records to the server] [Use the server's records]

- *Keep* is the default, and syncing stays paused.
- *Send* adds what the server lacks, using the same IDs. It overwrites nothing.
- *Use the server's records* names what will be lost, asks again, and first saves a copy of the phone's records that can be restored from Sync.

A phone connecting for the first time has no ID. If both it and the server hold bikes, it asks the same question instead of replacing.

An older phone app has none of this. **Until 1b is installed on the phone, never point it at a restored, reset or different server.**

### Backups

- A small backup service in `docker-compose.yml`, using the PostgreSQL image already installed. It checks hourly and makes a backup when the last good one is over 24 hours old, so a PC that sleeps at night still gets one.
- Written to a folder set by `BACKUP_DIR` in `.env`, on the host, outside the repository and outside the database volume. Readable only by you.
- Each file is written under a temporary name, checked with `pg_restore --list`, then renamed. Only then is it recorded as successful.
- Keeps 14 daily and 8 weekly copies. Old ones are removed only after a new one succeeds, so a failing backup never deletes the last good copy.
- `scripts/test-restore.sh` restores the newest file into a temporary container and compares counts and checksums. Part of 1b's acceptance, and worth running monthly.
- Settings, Data shows the last success, read from a status file. The phone gets it with each sync.

**Recommended, not set up:** a second copy off this PC, such as an external drive or an encrypted cloud folder. Everything above is lost with the disk. I'll ask before adding one.

### Sync token on other Wi-Fi networks

Report only. **The token is not protected away from home.**

- It is sent as an `Authorization` header over plain HTTP (`SyncWorker.java`, `local/app.ts`; `usesCleartextTraffic="true"`), together with your records. Anyone able to read that network's traffic can read both.
- The app doesn't check which network it is on. It tries the saved address when opened, after each save, and when the network returns, on any connection. In the background, `SyncWorker` tries about every 15 minutes on any unmetered network while changes are waiting.
- Home addresses are private ones that other networks reuse. If a device there answers at the same address and port, it receives the token and waiting changes. If nothing answers, no connection opens and nothing is sent.
- The phone doesn't check who answered. It accepts any well-formed reply, which is S0 again. Phase 1b's server ID limits the damage to records, but the token is still sent.
- On the phone, the token is stored unencrypted in the app's private storage.
- With the token, someone on your **home** network could read and change records through port 4174. From outside, the port is unreachable unless you forward it.

If you suspect it leaked, set a new `SYNC_TOKEN` on the server and in the app. Possible later fixes: HTTPS with a pinned certificate, or syncing only on a named network.

---

## 7. UI rules

### Style

I compared all 89 rows in the linked `styles.csv` with this app: dark, amber, one user, short lists, often used outdoors.

| | Use | Why |
| --- | --- | --- |
| **Phone** | **Material 3 Expressive (Mobile)**, #76 | It is the list's style for Android, and the app already uses its parts: pill buttons, large rounded cards, spring presses, and tonal layers instead of shadows. Continuing costs little. |
| **Web** | **Minimalism & Swiss Style**, #1 | Listed for dashboards and professional tools, supports dark, low cost. Its grid, clear type steps and single accent suit reviewing tables. |
| **Both** | **Accessible & Ethical**, #8, as a checklist | Large text, visible focus, 44 px targets and measured contrast matter on a forecourt. |

They stay one product because they share colours, fonts, icons, words, status labels and order. Only corner size, density and motion differ.

**Take the structure, not the sample values.** Ignore the catalogue's violet, black and white, 0 px corners, floating labels and tertiary-coloured action button. Keep this app's tokens. Restrain the expressive parts: the scalloped shape appears only when nothing is due, and the wavy bar becomes straight.

Rejected:
- **Data-Dense Dashboard (#28):** the closest rival for the web, but its own notes exclude simple reporting, and its 12 px text and KPI cards are what makes today's Dashboard heavy.
- **Dark Mode (OLED) (#7):** adds neon and glow, and its notes advise against bright outdoor use. That warning applies to any dark theme, so forms use the strongest contrast and light mode stays one switch away.
- **Modern Dark (Cinema) (#71):** blur, glow and moving light, and its notes exclude apps that need warmth.
- **Flat Design Mobile (#75):** its notes exclude dark-first products.

### Rules

**Layout.** 4 px steps. Phone margin 16 px, one column. Desktop margin 24 px; reading width up to 1,200 px, tables may use more. Most important first, in the same order on both.

**Type.** Barlow for text, Barlow Condensed for figures, both already installed.

| Role | Phone | Desktop |
| --- | --- | --- |
| Main figure on Home | 56 | 40 |
| Page title | 28 | 28 |
| Section | 20 | 18 |
| Body, fields | 16 | 15 |
| Supporting text, the minimum | 14 | 13 |

**Cards.** Only for something that stands alone: the due card, a form, a chart. Lists are rows with dividers. No card inside a card. Corners 24 px on phones, 8 px on desktop.

**Buttons.** One filled amber button per page. On Home it is Log fuel, the most frequent action and the one done standing up. Service and Odometer are tonal. Labels say what happens: "Save fuel", not "Submit".

**Amber means "you can act on this".** Never use it for a status. Today's amber due-soon card breaks this.

**Forms.** Label above the field, unit in the label, error below in plain words, optional parts under More. The border of an empty field must reach 3:1; today it is about 2:1.

**Save feedback.** The button says "Saving…". Then one toast with the result and Undo. In the app, "Saved on this phone" and "Synced" remain separate facts.

**Status.** Always an icon, a word and a colour. The due card has a neutral background with a coloured label and bar, so overdue doesn't fill the screen.

| Status | Colour token | Contrast on a card, dark |
| --- | --- | --- |
| Overdue | `--overdue` | 8.3:1 |
| Due soon | `--soon` | 13.7:1 |
| On track | `--track` | 6.8:1 |
| Paused | `--paused` | Covered by the existing contrast test |

**Empty.** One sentence on what will appear, one button. **Offline.** Say what still works. **Error.** What failed, whether anything was lost, and Retry. Never show server text.

**Words.** Use: odometer, task, due, last done, fill-up, visit. Avoid: mileage, runway, template, dashboard, garage, backend, target. Say "150 km over" and "5 days left", never a negative number.

**Contrast.** Text 4.5:1 at least; main figures and form values 7:1. **Targets.** 48 px on phones, 56 px for quick actions and Save, 8 px apart. Desktop rows 40 px. **Motion.** Under 300 ms, and none when the system asks for less.

---

## 8. Build plan

Each release below is usable alone. Order within every release: **back up, server, site, then phone app** (S3).

### Backup, before any migration or permanent deletion

I tested this method on the throwaway database: dump, restore into an empty database, then compare. Counts and a checksum of the service records matched. It has **not** been run on your real database for this plan. From 1b it runs daily by itself; these steps still apply before a migration.

1. On the phone, open Sync and confirm nothing is waiting or refused.
2. Dump with `pg_dump -Fc` to a folder outside the repository, readable only by you.
3. Restore with `pg_restore --exit-on-error` into a new, temporary PostgreSQL container.
4. Compare row counts for every table and a checksum of bikes, schedules and logs.
5. Start the *new* backend against that copy. Let it migrate, then compare the recalculated values.
6. Continue only if all of that passes. Keep the dump until the next phase ships.

Migrations only add. No phase drops a column or deletes a row. The old backend should start against the new schema, which is the rollback path, and step 5 must confirm that before each release.

### Phase 1: Data safety

Three releases, so the repairs don't wait for a migration.

**1a, repairs, no migration**

Built on 31 December 2026, not yet deployed. B1 turned out to start on the server: any read deleted the token cookie, so a fresh token alone could still fail. Moving to a new phone no longer copies the app's records. Sync the old phone first, then connect the new one.

| Change | Files |
| --- | --- |
| Stop the server deleting the CSRF cookie on every request, and get a token for each write (B1) | `SecurityConfig`, `web/src/api.ts` |
| Return the bike's name (B2) | `MotorcycleDetailResponse`, `MotorcycleService` |
| Correct the remove-bike wording (B5): say that its history is hidden too | `App.tsx` |
| Latest service by date (B6) | `display.ts`, `GarageCard.tsx`, `phone.tsx` |
| Page by time and ID (B7) | `CursorCodec`, `ServiceLogRepository`, and the schedule, bike and template repositories |
| Keep the token and database out of Android backup (S4) | `AndroidManifest.xml`, a new rules file |

*Done when:* three saves in a row on the site succeed without a reload; every bike detail can be edited; "Last service" is the latest by date; paging returns every record when timestamps match; the merged Android manifest contains the backup rules.

**1b, snapshot safety, backups, dated readings, one due rule**

Built on 31 December 2026, not yet deployed. Differences from the plan:

- The last backup time is stored in the database (`backup_runs`), not in a status file, so the phone gets it with its profile.
- A server that lost its latest checkpoint is also refused when it holds records the phone doesn't. They may have been deleted since that backup.
- Background sync waits until the phone has connected once with the new app, because only then can the server refuse it.

In this order, because each protects the next:

1. *Snapshot safety.* Migration `V10`: `server_identity`, `sync_checkpoints`. Checks in `SyncService`, `local/sync.ts` and `local/store.ts`; the choice screen in `PhoneSettings.tsx`.
2. *Backups.* The backup service, status in Settings, Data, and the restore script.
3. *Readings and rules.* Migration `V11`: `odometer_readings`; `start_mileage` and `start_date` on `maintenance_schedules`. Each bike gets one imported reading equal to its current odometer, shown as "date unknown" until the next reading. Internally it is dated no earlier than the bike's latest log, so the current value cannot change.
   - Logging a service adds its reading to the bike.
   - Last done is the latest service by date. One due rule in `DashboardService`, `MotorcycleService` and `local/rules.ts`, tested by `rules-cases.json`.
   - Accept a log for a removed task (S2). Refuse future dates. Answer an unknown operation with a refusal for that operation, not a failed batch (S3).
   - `ReminderScheduler` (B3): switch it off. It reaches nobody, and the phone already does this job.

*Risks.* B4's fix can change existing due dates; list every changed task before release so you can check it. Old tasks may have no known starting odometer; show "Last done: not known", don't guess. The migration stops and reports if it finds a future-dated log. The new phone app must refuse to sync with a server that is too old to send an ID.

*Done when:*
- An empty, reset, restored or different server leaves every phone record and waiting change in place, and shows the choice. One test each, plus one for background sync.
- Deleting one record, and deleting the last bike, still syncs in both directions.
- "Send the phone's records" onto a restored backup brings back what it lacked, once, even if repeated.
- A backup is made without help, appears in Settings, Data, and passes the restore script. A forced failure keeps old copies and shows as overdue.
- Logging a service at 10,500 km sets a 10,000 km bike to 10,500.
- Logging a service from 200 days ago changes neither the odometer nor the next due point of a task done since.
- Renaming a bike on the PC after an offline phone reading keeps both.
- Bike odometers are identical before and after the migration.
- The dashboard and bike page give the same counts, and both sides pass `rules-cases.json`.
- Changing the percent on the PC changes "due soon" on the phone after a sync.
- The previous phone app still syncs with the new server.

**1c, edit and delete, odometer warnings**

Built on 31 December 2026, not yet deployed. Differences from the plan:

- Correcting a mistyped reading also moves tasks that started counting from it.
- The odometer field starts empty with the last reading below it. The service form fills it in only when the odometer was read today.
- A conflict is shown in the phone's sync settings. Home lists it from Phase 3a.

- Migration `V12`: `updated_at` on `service_logs`.
- Edit and delete for services and readings, with recalculation, the conflict rules in section 6, and the odometer warnings. In today's layout: History rows open an edit form, and the odometer form lists recent readings.

*Files:* `ServiceLogService`, `ServiceLogController`, `SyncService`, `SyncOpType`, a readings service and controller; `App.tsx`, `phone.tsx`, `HistoryLedger.tsx`, `local/store.ts`, `local/sync.ts`, `PhoneSettings.tsx`.

*Risks.* Recalculation after a delete must use the stored starting point. A conflict must never block other changes from syncing.

*Done when:*
- 142,500 typed for 14,250 asks first. If saved anyway, fixing it restores every due item, including after a sync.
- Deleting the only service of a task returns it to its starting point.
- Each row of the conflict table has a test in both directions, and an old copy sent after a deletion doesn't revive the entry.
- An unanswered conflict survives a restart while other changes keep syncing.

**Pause here.**

### Phase 2: Navigation

- New addresses, redirects, sidebar, bottom bar, bike switcher and remembered bike. The bike page is split between Maintenance and Settings, Bikes. Settings opens to its index.
- Fuel & costs ships with service spending only, so it is useful before fuel exists.
- Move pages out of `App.tsx` (1,794 lines) as they are touched. No rewrite for its own sake.

*Files:* `App.tsx`, `destinations.ts`, `Sidebar.tsx`, `phone.tsx`, `palette.tsx`, `settings-pages.ts`, `Preferences.tsx`, `local/back.ts`, `vite.config.ts`, route tests. *Backend:* history must include removed bikes, on the server and in the sync snapshot.

*Risks.* Android's back button and the widget depend on addresses. The snapshot gains removed bikes, which an older phone app would show as active; send them only to apps that ask.

*Done when:*
- Every old address in section 4 lands on its new page, in one automated test.
- The selected bike survives a restart and shows on every page and form.
- Both layouts read the same navigation list.
- Each row of the feature map has been found by hand on phone and desktop.
- Back never loops, and leaves the app from Home.

*As built.*
- The new Home came here instead of in 3a, because the old Dashboard had no place in the new structure. It has no fuel button yet.
- A task's interval and what it counts by are edited in one form, since one depends on the other.
- History is filtered on the device. Both the site and the phone load all records at once, so a filter always covers everything and no server filter is needed.
- Removed bikes and their entries come from `GET /api/v1/history`, and in the sync snapshot only for apps that ask. They can be read, not edited.

### Phase 3: Home and logging

**3a, new Home, odometer and fuel**

- New Home with all its states. Odometer and fuel forms with saved drafts. Service opens today's form for now. The widget's picker gains Fuel. A plain fill-up list, so entries can be corrected.
- Next migration: `fuel_fills` (date, odometer, litres, paid, full, missed, notes).

*Files:* new Home and form components, `fields.ts`, `display.ts`, `visuals.tsx`, `local/*`, `LogWidget.java`; fuel entity, service and controller, `SyncService`, `SyncOpType`.

*Risks.* Keypad focus varies by Android version. Upgrading the phone with changes waiting must not lose them.

*Done when:*
- The odometer and fuel tap counts in section 3 are met, by script, and once by hand on the phone.
- A fill-up saved offline appears on the PC once, even if sent twice, and creates one reading.
- Stopping the app mid-form and reopening it restores the form.
- Each of the eight Home states is shown in a test with fixed data.
- On a 412 px screen, one overdue item and all three actions are visible without scrolling.

*As built.*
- Migration `V13`. Fill-ups are listed under Fuel & costs, not in History, which is about services and readings.
- A draft keeps the ID its entry will get, so a save whose answer was lost can be repeated after a restart without adding a second entry.
- Changing the bike inside a form takes along what was typed.
- The service form has drafts and Undo too. Its several-tasks version comes in 3b.

**3b, service visits**

- The visit form with saved drafts, and "Log these together" on Home.
- Next migration: `service_visits` (date, odometer, total, notes), a visit link on `service_logs`, and `visit_other_items` (name, cost, notes).
- **"Other" items** cover unscheduled work, such as a puncture repair. A name is required; cost and notes are optional. A visit may hold only Other items. They appear in History and count in costs. They have no task, so they never affect due items. A separate table keeps older versions of the server and phone from meeting a service without a task.
- Existing logs that share a bike, date and odometer become one visit, exactly as History groups them now. No log is merged or removed, and duplicates stay.

*Files:* visit form, `display.ts`, `HistoryLedger.tsx`, `local/*`; visit entity, service and controller, `ServiceLogService`, `SyncService`, `SyncOpType`.

*Risks.* Visit totals must equal today's grouped sums. An older phone app won't show Other items or unitemised totals.

*Done when:*
- The service tap counts in section 3 are met.
- Three services save as one visit, change three tasks, and create one reading.
- A visit with an Other item shows in History and costs, and changes no due item.
- `CREATE_LOG`, `SAVE_LOG`, `DELETE_LOG`, `SAVE_READING` and `DELETE_READING`, queued by a 1c phone, all apply correctly after the migration.
- Total recorded service cost is the same before and after the migration.

*As built.*
- Migration `V14`. A visit made from old services takes the lowest of their IDs, and the phone does the same with its own records, so both agree without asking.
- The phone now saves whole visits only. The server still accepts single services from an older phone app; each one logged that way gets its own visit, even on the same day.
- The total of a visit with one item is stored as that item's cost, so older versions and the task's own page show it.
- If only one service of a visit was deleted elsewhere, saving an older copy of that visit asks first instead of bringing it back.

### Phase 4: Remaining pages

- Fuel & costs with economy, reasons and combined spending. Schedule table, task page, visit page. History filters for bike, type and dates over all records. Sync shows what a refused change contains, with "Copy to a new entry".

*Files:* page components, `HistoryLedger.tsx`, `PhoneSettings.tsx`, `rules.ts`. *Backend:* date filter on history, cost totals, fuel economy.

*Risks.* A wrong economy figure is worse than none, so the reasons ship with the numbers.

*Done when:*
- Shared cases pass for two full tanks, a partial between them, a missed fill-up, a first tank, and a reversed odometer.
- Editing litres updates that figure and the average.
- Monthly totals equal the sum of the entries listed.
- A date filter finds a record that wasn't on the first page.

*As built.*
- No backend change. Site and phone run the same page code and already hold every record, so fuel economy and totals are worked out there, once, in `web/src/fuel.ts`. Its cases are in `rules-cases.json`.
- With "All bikes", each bike has its own average.
- "Distance" in the table is the measured stretch, so distance ÷ litres since the last full tank gives the figure beside it.
- Charts use blue for fuel and plum for services, because amber means action. Both were checked for colour blindness and against both card colours.
- "Copy to a new entry" fills in a new form. The refused change stays listed until you discard it.

### Phase 5: Polish

- Section 7 applied throughout: colour use, field borders, text sizes, wording, errors, motion. Delete unused components. Update `DESIGN.md`, `AGENTS.md`, `README.md` and `API.md`.

*Files:* `theme.css`, `ui.tsx`, shared components, docs. *Backend:* none. *Risk:* visual regressions; compare screenshots.

*Done when:*
- Contrast tests cover field borders and both themes.
- No target on a phone page is under 48 px.
- None of the "avoid" words appears in the interface.
- No horizontal overflow at 360, 412, 768, 1024 and 1440 px with a long bike name.
- One amber button per page.
- Main figures are readable outdoors at midday, checked on the phone.

*As built.*
- Field borders went from about 2:1 to at least 3.2:1. `contrast.spec.ts` checks them and the chart colours.
- Three old browser specs tested pages that no longer exist. `tests/app.spec.ts` replaces them: every page at five widths in both themes, with a long bike name and 48 px targets on phones, plus failed saves, incomplete forms and keyboard use.
- A refusal the server explains (such as a future date) is still shown in its words, because they are written for people. Failures (500 and up) and lost connections are not.
- Readability outdoors is still unchecked. It needs the phone.

---

## 9. Not doing, and not verified

### Decided against

| Not doing | Why |
| --- | --- |
| Redesigning sync | It works for one person. Only the flagged problems are handled. |
| Resetting due points for a replaced instrument cluster | Needs an offset that every distance rule on both devices respects. Too large for a side fix; listed as unsupported in section 6. |
| Highest reading wins | A typing mistake would win forever. |
| A native rewrite, or reviving Expo | The current app already works offline with native parts. |
| Predicting due dates from riding pace | A guess that looks like a fact. Revisit when there are months of readings. |
| A combined all-bikes Home | It is what makes today's Dashboard long. The other-bikes line covers the risk. |
| Custom tasks screen | No screen has it today, so nothing is lost. "Other" items cover one-off work; repeating custom tasks can come later. |
| Fixing server reminders | Phone reminders already do this. |
| Receipt photos, tyre pressures, export, other currencies or units | Not asked for. |
| Permanent deletion | Soft delete is enough. |

### Could not verify

- **On a real phone:** keypad focus, one-handed reach, sunlight, the widget, notifications, background sync, and Android backup behaviour. Read from code only.
- **The installed phone app's version**, and whether it matches this branch.
- **Your real data.** I didn't read it. I can't say how many due dates Phase 1b will change, or whether future-dated logs exist. Backup step 5 answers both.
- **Whether you have met B1.** The deployed backend image shows it with the site built from this branch. I didn't test it on your live site, because that would have meant writing to it.
- **Rollback** to the old backend after a migration.
- Firefox, Safari and screen readers. Light mode was not reviewed page by page.
- The proposed tap counts. They come from the wireframes, not from a working screen.
