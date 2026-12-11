---
description: Project guardrails, build verification, and deployment conventions for Ludo 2.5D Arena.
---

# Ludo 2.5D Arena Workspace Rules

## Pre-Push Formatting Invariant
- Before committing or pushing to GitHub, scan all project text files for Unicode em dashes (`\u2014`) and replace every occurrence with a standard ASCII hyphen (`-`).

## Build & Verification Gate
- Run `npm run typecheck` and `npm run build` and verify both pass with exit code `0` before committing or pushing to `https://github.com/zishaneqbal/Ludo-Arena`.
- Keep `README.md` (public GitHub home page) and `admin.md` (owner-only deployment guide) in sync when adding or changing features.

## Git & Deployment Hygiene
- Check and update `.gitignore` before pushing to GitHub.
- Keep `node_modules/`, `dist/`, `.env`, `.env.*` (except `.env.example`), `.vercel/`, `admin.md`, and log/OS files out of Git commits.
- Ensure Vercel deployment compatibility (`vercel.json` SPA rewrites and serverless `P2PRoomClient` WebRTC support so all features run on Vercel without requiring a separate backend).

## Game Engine & UI Conventions
- Keep `shared/ludoEngine.js` (with `shared/ludoEngine.d.ts`) as the single source of truth for 2-8 player board geometry, fair-dice logic, and 2-member cross-adjacent team-up rules.
- Maintain the Optical Liquid Glass UI system in `src/index.css` across all menus, modals, HUD pills, and buttons.
