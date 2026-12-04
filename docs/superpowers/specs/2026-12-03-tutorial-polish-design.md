# Tutorial polish: pacing, pointing and a tour of the screen

Date: 2026-12-03. Follows `2026-11-21-tutorial-design.md` (PR #14). Owner's feedback after trying the live tutorial.

## Why

The owner's run-through found the tutorial abrupt and hard to follow:

- Pressing a target jumps straight to the next card. Step 1 swaps the start page for the conversation in a flash; step 9 opens Profile and the last card dims it at once. Nothing ever points at what a press did.
- The dimming (45%) makes the real screen too dark to read.
- The tutorial never says what each column of the screen is for.
- Nothing draws the eye to the thing to press.
- The Dashboard column is narrow for the amount the tutorial shows in it.

## Goals

1. Every press is followed by a card that highlights what changed and waits for Next.
2. The tutorial opens with a tour of the three columns.
3. The screen behind stays readable; the card and the target stand out by colour.
4. The thing to press is pointed at, with a little motion.
5. The Dashboard is wider in the tutorial.

Non-goals: new recorded content, shorter recorded answers, any change to the real chat's layout or default widths, any change to what is logged or to the `/admin` Tutorial table.

Anti-goals: a new database migration; renumbering the ten steps (it would mix old and new rows in the admin table); motion for someone whose browser asks for less.

## Approaches

- **A. A "look" card with a Next button after each press (chosen by the owner).** The reader sets the pace. Costs about 14 more presses.
- B. The same highlight, moving on by itself after about 3 seconds. Fewer presses, but slow readers are cut off and fast ones wait.
- C. Keep the cards as they are and only slow the change down. Does not answer "the part that took effect is not highlighted".

## Design

### Steps stay 0 to 10; new cards are extra parts

The tour and the look cards are added as parts inside the existing steps, so step numbers, the event shapes, the database check and the admin table do not change. A step is still logged once, when its last part is done.

A part gains a kind: **press** (completed by the participant's action on the target, as now) or **look** (highlights a target, completed by Next). The existing "Open the practice report … then press Next" part is a look.

**Step 0** — start card (centre), then the tour, three looks:

| Target | Text |
|---|---|
| Conversation list | "Your conversations are listed here. Each one keeps its own scenario, runs and report." |
| Conversation | "This is where you talk to the assistant: ask in plain words, or press a suggested reply." |
| Dashboard | "The Dashboard keeps the record of this conversation: the scenario, its data, every run and the report. Profile holds your own settings." |

Where a column is folded away (list below 1280 px, Dashboard below 1024 px) the card points at the button that opens it and the text begins "Behind this button: …". The tour does not open anything.

**Looks after each press:**

| Step | After | Highlights | Text |
|---|---|---|---|
| 1 | the example | the new answer | "The assistant proposes a setup and asks before going on. Suggested replies are below the answer." |
| 2 | opening Scenario | the Scenario section | "The setup so far: disease, place, and what will be simulated." |
| 3 | the data reply | the new answer | "The assistant fetched the data and says what it found." |
| 3 | opening Data | the Data section | "Each figure with its source and year." |
| 4 | the run reply | the new answer | "The run is done. The answer gives the headline numbers." |
| 4 | opening Runs | the Runs section | "Each run's key numbers, and a chart of the outbreak." |
| 5 | Incidence | the chart | "New cases per day. The other buttons show the same run in other ways." |
| 6 | the what-if | the Runs section | "Both runs are here now, side by side, so you can compare them." |
| 7 | opening Parameters | the Parameters section | (the current step 7 text moves here; the press card says "Open Parameters to see the exact values the runs used.") |
| 8 | the report reply | the new answer | "The assistant wrote the report." |
| 8 | opening Report | the practice report | unchanged (already a look) |
| 9 | Profile | the Profile tab's contents | "Your answers from sign-up. Change them here and the assistant adapts." |

Existing press texts stay, trimmed only where the look now carries the explanation (step 2's press card keeps its Dashboard introduction, shortened, since the tour has introduced it). The start card says "A 5-minute practice run".

Look cards show **Next** and **End tutorial**, no "Skip step" (Next is the skip). "Skip step" on a press card does everything left in the step and shows the next step's first card (changed 2026-12-03 after the owner's test: landing on the look did not feel like skipping). A card whose target is missing from the screen still gives way one card at a time.

### The answer appearing

While a recorded answer is appearing the highlight is on the conversation column (not a full-screen dim) with the "The assistant is answering…" card beside it, and the answer fades in over about 200 ms. The 0.9 s wait stays. The look card for that answer follows in the same place, so step 1 no longer flashes and jumps.

### Look and colour

- Dimming drops from 45% to 20% of ink.
- The hole gets a 2 px accent ring. On a press card the ring pulses slowly; on a look card it is steady.
- On a press card an arrow in the accent colour sits between the card and the target, pointing at the target and bobbing gently towards it. Look cards have no arrow.
- The card gets an accent header band carrying "Step N of 10" in white. The primary button stays filled accent; "Skip step" becomes an accent outline button; "End tutorial" is accent-coloured text.
- With `prefers-reduced-motion: reduce` there is no pulse, bob or fade; ring and arrow are still drawn.

### Card placement

A card for a Dashboard target sits to the left of the Dashboard (over the conversation) when it fits, before trying below or above, so it never covers the section or chart under the target. This also fixes the step 5 card covering the chart. Other targets keep the current order (below, above, left, right, centre). A highlight taller than the screen is clipped to it, as now.

### Dashboard width

In the tutorial the Dashboard column is at least 480 px wide (384 px in the chat), still leaving 480 px for the conversation. A width the participant has dragged wider is kept. Nothing is saved to the remembered layout unless they drag the handle. The real chat is unchanged (owner: "Only in the tutorial").

### Saved progress

Parts per step change, so progress saved by the old version could point at the wrong card. The session key changes (`epichat.tutorial` → `epichat.tutorial.2`); old progress is ignored. Someone part-way through at the moment of the deploy starts again from the first card, and that is logged as one more start; accepted, since it can only happen once per open tab.

## Left to the builder

- The `data-tutorial` marks for the three columns, the newest answer, the chart and the Profile contents.
- The arrow's drawing (inline SVG) and exact timings of pulse and bob.
- How the machine expresses look parts and the folded-column fallback for the tour.

## Checks

- Unit tests: every press part is followed by a look part (except where the table above says otherwise); steps still number 0 to 10; skip on a press lands on its look; placement prefers the left for Dashboard targets; arrow position for each side; the 480 px floor; old saved progress is ignored.
- By hand on the preview at 1280 px and 1000 px: do every step, skip every step, reduced motion on.
