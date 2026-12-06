# 06 UI, flows and design

**Vibe:** dark-first, fast, a little playful, never childish. Think a sharp dev tool that got a good stylist: high contrast, one loud accent, chunky type, calm layouts, tiny bits of personality in copy. No glassmorphism, no rainbow gradients, no cartoon mascots (skill: `anti-slop`).

**Stack:** Next.js App Router · Tailwind · shadcn/ui · lucide icons · TanStack Query · react-hook-form + zod · Recharts for charts (skill: `dataviz`) · SSE hook for live events.

## Tokens (CSS variables; dark default, light supported)
| Token | Dark | Light | Use |
|---|---|---|---|
| `--bg` | #0B0B10 | #F6F6F1 | App background (60%) |
| `--surface` | #14141C | #FFFFFF | Cards, panels (30%) |
| `--surface-2` | #1C1C27 | #EEEEE8 | Hover, inputs |
| `--border` | #262633 | #DDDDD3 | 1px borders (elevation by border first, soft shadow second) |
| `--text` | #F4F4F6 | #14141C | Primary text |
| `--muted` | #9A9AAE | #5C5C6B | Secondary text |
| `--accent` (volt) | #C8FF3D | #6E9400 | Primary actions, active states (10%) |
| `--accent-ink` | #0B0B10 | #FFFFFF | Text on accent |
| `--violet` | #8B6CFF | #5B3FD6 | Secondary highlight, AI-related chips |
| `--ok` | #3DDC97 | #12805A | Success, strong match |
| `--warn` | #FFB020 | #A56A00 | Needs attention |
| `--danger` | #FF5C6C | #C62839 | Errors, destructive |

Check contrast (WCAG AA ≥ 4.5:1 for text) when adding colors; accent is only for the main action per view.

**Type:** Space Grotesk (headings, 600), Inter (body, 400/500), JetBrains Mono (numbers, IDs, scores). Scale 12/14/16/20/28/40; line heights 1.4 body, 1.15 headings. Max 2 weights per screen.
**Spacing:** 4/8 pt grid; page max-width 1200; reading width 72ch. **Radius:** 12 cards, 10 inputs, 999 chips. **Motion:** 120 ms (hover), 200 ms (overlays), ease-out; transform/opacity only; respect `prefers-reduced-motion`.

## Layout
Sidebar (≥1024px): Dashboard · Jobs · Resume · Tracker · Inbox · Apply · Settings. Bottom tab bar on mobile (375px+), five items plus "More". Top bar: global search (`/`), notification bell, status chips (mail, LLM). Overlays by purpose: single-field edit inline; detail in slide-over; destructive in a named confirm dialog ("Delete resume 'SDE 2025'?").

## Screens
Every screen defines loading (skeleton after 1 s, inline spinner below), empty (one sentence + a CTA), and error (what happened + a retry action).

| Route | Purpose | Key components | Primary action |
|---|---|---|---|
| `/onboarding` | 4 steps: import resume → check profile → connect mail (optional) → job preferences | stepper, drop zone, parsed-fields review | "Looks right, continue" |
| `/dashboard` | Today at a glance | Funnel chart, "Needs you" list (questions to review, mail needing reconnect, interviews today), new strong matches, system chips | Open top item |
| `/jobs` | Find and filter jobs | Filter bar (remote/hybrid/onsite, country, seniority, posted, source), job cards with match %, eligibility chips, "Why this fits" popover; detail slide-over with JD, gaps, tailor and apply buttons | "Apply with review" |
| `/resume` | Studio | Left: section editor (JSON Resume). Center: live PDF preview. Right: tabs: ATS check (parse health + JD match), Tailor (diff, accept per change), Templates | "Download PDF" |
| `/tracker` | Pipeline | Kanban columns by status, drag to move, card detail with timeline (user, worker, mail evidence) | "Add application" |
| `/inbox` | Mail status | Sync status bar, **Refresh** button, last synced, classified list with label chips and a fix-label menu, reconnect banner | "Refresh" |
| `/apply` | Review queue | Run list with states; run detail: field table (filled by profile/bank/AI/needs you), screenshot, answers editor, Approve and Cancel | "Approve and submit" |
| `/settings` | Control center | Profile, preferences, answer bank, mail connections, LLM health, apply limits and kill switch, export and delete data | n/a |

## Key flows
```mermaid
flowchart TD
  A["Upload resume"] --> B["Review parsed profile"]
  B --> C["Set job preferences"]
  C --> D["Matches feed fills"]
  D --> E{"Open a job"}
  E -->|"Tailor"| F["See diff, accept changes"]
  E -->|"Apply with review"| G["Scout form"]
  G --> H["Needs-you questions"]
  H --> I["Review all fields"]
  I --> J["Approve and submit"]
  J --> K["Tracker: Applied"]
  K --> L["Mail sync updates status"]
```

```mermaid
flowchart TD
  R["Tap Refresh"] --> S["Status: syncing (live progress)"]
  S --> T{"Result"}
  T -->|"ok"| U["Toast: 12 new, 3 updated"]
  T -->|"transient error"| V["Chip: degraded, auto-retry, data stays"]
  T -->|"auth error"| W["Banner: needs attention"]
  W --> X["Reconnect screen: update app password, Test, Save"]
  X --> S
```

## Microcopy (voice: direct, warm, a bit dry; verbs first; never blame the user)
- Buttons: "Refresh inbox", "Approve and submit", "Save job", "Reconnect mail". Never "OK" or "Submit".
- Empty: "No applications yet. Save a job or add one by hand."
- Errors: "Couldn't reach your mailbox. Your data is safe. Update the app password to continue." + [Reconnect mail]
- Success: "Resume rendered in 4s." Keep toasts under 6 words where possible.
- AI chips say what it did: "Filled from your profile", "Suggested by AI, check this", "Needs you".

## Components (build once, reuse)
`Button` · `IconButton` (tooltip + kbd) · `Chip` (match, status, eligibility) · `Card` · `DataTable` · `KanbanBoard` · `SlideOver` · `ConfirmDialog` · `Stepper` · `DropZone` · `DiffView` · `PdfPreview` · `StatusBar` (sync/LLM/mail) · `EmptyState` · `ErrorState` · `Skeleton` · `Toast` · `FieldRow` (apply review) · `ScoreRing` (mono numerals).

## Accessibility and responsiveness
WCAG AA · every input has a visible label (placeholders only for format hints) · full keyboard access, visible focus rings, focus trap and restore in overlays · `/` focuses search, `g d/j/r/t/i/a` navigation, `?` shows shortcuts · layouts valid 375–1280px with no horizontal page scroll · touch targets ≥ 44px on mobile · colors never the only signal (icons plus text on chips).

## Frontend build rules
Pick the page pattern (list, detail, form, dashboard, board, split pane, inbox) before building a screen · generate API hooks from the OpenAPI client, never hand-write fetchers · run `ux-audit` before marking any UI task done · screenshots at 375 and 1280 attached to the task notes.
