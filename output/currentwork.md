# Current Work: Harbor Clean Quest + Orcy + Event Flow

This doc captures what we know, where to look, and a proposed implementation plan for the "finish cleaning harbor" quest + Orcy NPC + event videos. It is intended as a handoff for a fresh context session.

## Goals (from user)

- Add Orcy NPC in Seaglass Harbor:
- Harbor NPC Sprite: `C:\Users\Rabbit\Documents\projects\JunkMan\public\assets\environments\Oceans\Ocra`
- has 6 direction sprits like boats
- Roams the harbor (wandering), player can run into him and trigger dialogue
- Talkable: tells you stuck due to dirty harbor; can call friends when clean (please write dialogue)
- On repeat talks: report clean %; praise if improved; disappointed if worse
- Tie into existing Lenny harbor-clean dialogue.
- On harbor clean completion:
- Event video: `public/assets/EventVideos/Free_seaglass.mp4` (orca break down trash blocking harbor)
- Event video: `public/assets/EventVideos/yachtHandoff.mp4` (Lenny gives Yacht Club base)
- Harbor clean effects:
- Unlock Yacht Club as second sort dock (replace dock fees?; requires design)
- Open bay exit to first zone
- Stop trash spawning for 2 days
- After clean, harbor is a trolling zone

## Key Files + Current Behavior

- Harbor clean tracking:
- `public/src/ui/hud.js`:
- Uses `state.dayTrashTotalUnits` and current trash count to compute harbor clean %
- Sets flag `cleanHarbor_Done` when 100% clean
- Triggers dialogue ids at 90% and 100%:
- `lennyHarborNearlyClean`
- `lennyHarborComplete`
- `public/src/systems/day.js`:
- `updateHarborCleanCarry()` persists daily milestone progress using `state.harborCleanCarry`
- Milestones: 0, 25, 50, 75, 100%; if >=95% counts as 100%
- `public/src/core/state.js`:
- `state.harborCleanCarry` present; saved/loaded in `public/src/systems/save.js`
- Existing clean-harbor dialogue:
- `public/data/dialogues/CleanHarbor.json` (Lenny):
- Grants quest `cleanHarbor` on certain PC nodes
- Final lines gated by `cleanHarbor_Done` flag
- `public/data/dialogues/lennyHarborNearlyClean.json` + `lennyHarborComplete.json`
- Map placements:
- `public/data/seaglass_dummy.json`:
- "Solar Temple", "sgh4", "casa"
- "casa" already a dock with `dialogueId: yatchclubDog` and dockId `yacht_club`
- "Trash Damn" prop at top (likely harbor blocker)
- Quest system:
- Quest editor saved in `public/data/quests.json`
- Quest chain support now: `chainId` + `chainStep`

## Missing Systems / Unknowns

- No current event/video playback system found in `public/src/` (no direct references to video/cutscene). 
- -- we use a cut scene when you start a game in the splashscreen
- Need to add a simple overlay video system (DOM or canvas) if not existing.
- No current NPC wandering system found (only static docks / placements).
- Need to add a new NPC/creature system or reuse `state.npcs` for runtime.
- No current "zone open" gating system beyond `Trash Damn` prop.
- Determine where zone gating is implemented (if anywhere).
- "Harbor becomes trolling zone" not currently implemented; need to define what this means in systems.
- "Stop trash spawning for 2 days after the harbor is cleaned and events happen" requires changes in trash spawn system.

## Proposed Quest/Flag Design

Create quest chain (if not already):

- `harbor_clean_`_ (chainId: `harbor`_`cleanup`, step 1)
- `harbor_orca_event` (step 2)
- `harbor_yacht_handoff` (step 3)

Flags/markers:

- `cleanHarbor_Done` already set at 100% in `hud.js` (existing)
- Add new flags for:
- `harbor_event_orca_done`
- `harbor_event_yacht_done`
- `harbor_trash_pause_until_day` (int stored in state?)
- `harbor_zone_opened`

## Proposed Orcy NPC Behavior

Data:

- Add NPC entry in `public/data/npcs.json` with id `orcy`, portrait placeholder (optional).
- Add placement in `public/data/seaglass_dummy.json` for Orcy sprite:
- `src: assets/environments/Oceans/ocra_harbor.png`
- `type: character`
- `name: Orcy`
- `dialogueId: orcyHarbor`
- `dockId` optional if using dock interaction or new proximity system.

Runtime behavior (needs new system):

- Create `public/src/systems/orcy.js` (or NPC system):
- Spawn Orcy entity in harbor on load.
- Wander path within a defined box (harbor bounds).
- If player within radius: allow talk (open dialogue).
- Track last clean % to determine praise vs disappointed lines.
- If fuel usage is required, define how collision affects fuel (design decision).

Dialogue:

- New `public/data/dialogues/orcyHarbor.json`:
- First meeting: "stuck because dirty; clean to call friends"
- Subsequent: dynamic message (needs runtime injected text based on clean % diff)
- Option: add dialogue action that reads from runtime to customize the text.

## Proposed Event Video System

Since no video system exists, add minimal overlay:

- HTML: add hidden `<video>` element overlay and optional backdrop in `public/index.html`
- CSS: style for fullscreen overlay (e.g., fixed, centered)
- JS: add `playEventVideo(src, { onEnd })` in new `public/src/systems/events.js`
- Pause game loop while playing (set `state.gameMode = "cutscene"` or similar)
- On end, resume and trigger next event or flag

Trigger flow:

- On `cleanHarbor_Done` flag (detected in `hud.js` or new system):
- If `harbor_event_orca_done_`_ not set -> play `Free`_`seaglass.mp4`
- After end: set `harbor_event_orca_done`
- Then play `yachtHandoff.mp4` (or on next interaction with Lenny)
- After end: set `harbor_event_yacht_done`

## Harbor Unlock Effects

- Yacht Club as second sort dock:
- Add/enable dock id for `yacht_club` to use same actions as sort dock.
- Update `public/src/systems/docks.js` to allow `yacht_club` to open boat yard UI.
- If "replace dock fees" means remove `weeklyFee`, tie to flag.
- Open bay/zone:
- Likely remove or disable `Trash Damn` placement (or make non-colliding).
- Need to find collision system for props (search for "Trash Damn" or collisions).
- Stop trash spawning for 2 days:
- Add `state.harborTrashPauseUntilDay` (int day index).
- In trash spawn system (`public/src/systems/trash.js`), check if paused.
- Harbor becomes trolling zone:
- Define trolling zone logic (currently trolling net upgrade uses zone?).
- Add a new flag to allow trolling in harbor or treat entire harbor as trolling zone.

## Next Steps for Implementation (suggested order)

1. Identify existing collision/zone system and trash spawn rules in `public/src/systems/trash.js`.
2. Add minimal event video system (overlay + play function).
3. Add Orcy NPC entity + wander behavior + talk interaction.
4. Create Orcy dialogue file and hook to Orcy in map data.
5. Create harbor-clean quest(s) in quest editor + link to Lenny dialogue (CleanHarbor).
6. Wire harbor clean completion to event videos + unlock effects.

## Questions to Answer Before Coding

- Should Orcy be talkable via dock interaction or proximity key? -a- like an interaction when you run into him or move up and click on him
- Should Lenny video play automatically after Orcy video or only when talking to Lenny? -a- right after
- Confirm how Yacht Club replaces dock fee (remove weekly fee vs new dock action).-a- you used to play to access the boat yard and no that fee goes to playing off the yacht club. I am thinking $10,000 at $200 a week, later we will build a better system for paying it off early
- Confirm harbor "trolling zone" meaning (net usage? spawn type?).-a- meaning you dont use fuel, you will only use fuel if the trash gets back over 25%
