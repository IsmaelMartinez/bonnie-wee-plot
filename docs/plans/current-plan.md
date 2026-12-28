# Current Plan

Last updated: 2026-12-28 (simpler to use: sections, season focus, planning next year)

This file lists open, actionable work and a short record of recent changes. Older history lives in git (`git log -- docs/plans/current-plan.md`) and in the ADRs.

## Owner actions (need the repo owner, not an agent)

- **Restore the production Supabase project.** It is paused for inactivity, so cloud sync and Aitor's free (Gemini) tier are down: the free tier fails closed when it cannot read the `ai_usage` quota. The "Keep Supabase awake" workflow (`.github/workflows/keep-alive.yml`) fails because `/api/health` reports `supabase: unavailable`; Redis reports ok. Restore the project in the Supabase dashboard. If it cannot be restored, recreate it, run `sql/001` to `sql/006` in order, and update the Vercel env vars and the Clerk "supabase" JWT template's signing secret. `docs/research/supabase-alternatives.md` covers the paid and Neon options if the free tier keeps biting.
- **Confirm `sql/005-ai-usage-atomic-increment.sql` is applied in production** (from #700). Until it is, a signed-in user can reset their own AI quota through PostgREST. The #700 code falls back to the old upsert while the function is missing, so apply the file once that code is deployed.
- **Disable GitHub Pages** in the repository settings. ismaelmartinez.github.io/bonnie-wee-plot still serves an old static build, although the Pages workflow and static-export path were deleted in #712. Vercel is the only deployment.
- **Check the year rollover on 1 January 2027.** WP-02 (#608) seeds the new season on the Yjs path; open the app that day and confirm it shows 2027.

## Open work

The simplification waves continue in `docs/plans/simplification-plan.md`, whose "Resume here" section explains how to pick them up. Waves 0 and 1 are merged. Ready now:

- **WP-11** (sync): a single `AllotmentProvider` owning the doc, cloud sync and `selectedYear`; a local-edit counter drives the push skip. WP-12 (adoption keeps local edits) and WP-13 (import, restore and account deletion replace instead of merging) follow in sequence.
- **WP-15** and **WP-17** (UI), now that WP-14 is done.
- **WP-16** (page extractions; the Seeds default year, decision D6, is done), **WP-18** (split `task-generator.ts`), **WP-19** (one `MONTH_NAMES` source and the season helpers).
- **WP-20** (tests), the remainder: shared allotment fixtures replacing the local factories, direct tests for `useDataTransfer`, `useAllotmentPlantings`, `useAllotmentVarieties` and the proxy, deciding on the skipped `tests/ai-advisor.spec.ts`, and rechecking coverage thresholds.
- **WP-22** (security): confirm production uses a Clerk production key and align the CSP; drop `unsafe-eval` in production; Sentry `instrumentation-client.ts` and `onRequestError`; an `allotment_history` retention job.

Small follow-ups with no work package yet:

- The AI `add_planting` tool (`src/services/ai-tool-executor.ts`) does not create or link a seed variety the way `useAllotmentPlantings.addPlanting` does, so AI-added plantings with a variety name do not show in the seed inventory.
- Most exports of `src/services/photo-store.ts` are unused; trim them.
- knip still reports 37 unused exports and 40 unused exported types (see the Wave 1 metrics in the simplification plan); WP-18 and WP-19 cover the biggest clusters.

## Held back

- **TypeScript 7.** typescript-eslint 8.76 declares `typescript >=4.8.4 <6.1.0`, so the major bump waits for a typescript-eslint release that supports it.

## Ideas parked until there is demand

- Compost widget v2: name the pile that needs turning and add one-tap "turned" and "harvested" actions on the Today card; later, an expected-ready date per pile.
- pgvector semantic search over plantings and notes, once the Gemini path has real usage.

## Recently done (2026-12-28, simpler to use)

- Adding a year failed silently on any plot with arranged beds, because `createSeason` reused a live `gridPosition` object. Fixed, and "Plan next year" is always visible.
- Today, This Month and Log stay on today's year while next year is being planned. Log entries go into the season their date falls in.
- Ten navigation entries became four sections. Today leads with three next steps for the season.
- WP-14: one detail panel on every screen size, and empty beds can be filled in one tap.
- This Month and Seeds trimmed; an empty seed year can start from the year before.

## Recently done (2026-12-20 uplift)

- #707: vite 8.4.4 fixes the critical Dependabot alert #105 (GHSA-p4f5-76q4-ffq7); `semver` override under `@serwist/next`; all dependencies refreshed in range; `npm audit` reports 0. Superseded Dependabot #703 to #705.
- #708: the server rate limiter sets the window TTL atomically (`MULTI` with `SET NX EX`). With #700's atomic quota this supersedes WP-01 (#606, closed).
- #709 (WP-08) deleted dead UI; #710 (WP-09) the dead domain layer; #711 (WP-06) the share/receive flow; #716 (WP-10) the immutable service write layer.
- #712 (WP-07): AI tool calls run inside `mutate(fn)` on the live doc; the browser-direct/GitHub Pages path, the client rate limiter and the logger queue are gone; the Gemini free-tier path is shared as `runFreeTierGemini()`.
- #715 (WP-23): `src/middleware.ts` renamed to `src/proxy.ts` for the Next 16 convention.
- #713: react-grid-layout 3 and react-resizable 5, with a drag e2e test; #717 made that test robust under parallel load.
- #714 (WP-20, partial): lib, services and api unit tests run in Node instead of jsdom. The unit suite went from 43s to about 7s.
- WP-21: this docs cleanup. Shipped plans and obsolete research deleted, ADRs 002, 008 and 024 marked superseded by 027, `sql/004-revoke-rpc-permissions.sql` renumbered to `sql/006-revoke-rpc-permissions.sql`.

## Key references

- `docs/plans/simplification-plan.md`: the work packages, decisions and metrics.
- `docs/adrs/027-sync-revisit.md`: the Yjs storage engine and binary cloud sync.
- `docs/runbooks/adr-027-step-4-yjs-binary-migration.md`: deploying and rolling back the binary transport.
- `docs/research/plant-data-validation-strategy.md`: authoritative sources for plant data (ADR 012).
- `docs/research/supabase-alternatives.md`: hosting options if Supabase's free tier stops fitting.
