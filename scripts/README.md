# scripts/

One-off data migration and patch scripts. Not part of the app build — for developer reference only.

| File | Purpose |
|---|---|
| `patch_bento.js` | One-off patch to add Framer Motion whileTap haptics to VenueCard bento cells |
| `fix_venue_card.ps1` | PowerShell patch to restore Weather Description block in VenueCard (lines 625–642) |
| `loadCityBuildings.mjs` | Loads City of Melbourne 2023 Building Footprints (CC BY 4.0) into `public.buildings`. Dry run by default; `--apply` needs the service role key and explicit approval |
| `treeShadePilot.mjs` | Offline pilot: how much of ten venues' sun falls behind trees (Vicmap, CC BY 4.0). Rebuilds `docs/design/research/tree-shade-pilot.md`; no database access |
