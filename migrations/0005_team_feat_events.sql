-- Team runs: a feat sent as itself (main-site/js/team.js, main-site/api/_lib/team-runs.js). Run
-- once in the Supabase SQL editor, after 0004. Never edited after.
--
-- A feat done by the uwuCoins wheel (Prestige does one for you) has no ride or trip behind it,
-- so the team never had it. A phone now sends it as a 'feat' event, { "feat": "up" }, and sends
-- the ones it did before this (once, as the update is opened). Each event's eid is made from the
-- member and the feat, so sending it again adds nothing (unique (team_id, eid), from 0003).
--
-- This only widens the kinds team_events takes, from ('ride', 'trip') to include 'feat'. No row
-- changes.

alter table public.team_events drop constraint if exists team_events_kind_check;
alter table public.team_events
    add constraint team_events_kind_check check (kind in ('ride', 'trip', 'feat'));
