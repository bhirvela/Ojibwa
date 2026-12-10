# Ojibwa

Live team leaderboard for Camp Ojibwa sessions: public standings for parents, phone-friendly scoring for staff.

- **Public board:** https://bhirvela.github.io/Ojibwa/
- **Staff / admin:** https://bhirvela.github.io/Ojibwa/admin.html

## What's here

| Path | What it is |
|------|------------|
| `site/` | The website (plain HTML/CSS/JS, no build step). Published to GitHub Pages from `main`. |
| `site/js/api.js` | The only code that talks to the database |
| `site/js/scoring.js` | Standings, ties and sweeps (pure functions, tested) |
| `supabase/schema.sql` | Database tables and security rules |
| `supabase/migrations/` | Changes to run on the existing database (see docs/SETUP.md) |
| `tests/`, `supabase/tests/` | Automated tests (run on every push by `.github/workflows/tests.yml`) |
| `archive/2026/` | The Week 2026 results, saved from the original leaderboard |
| `docs/SPEC.md` | What's being built and why |
| `docs/SETUP.md` | One-time setup and the pre-summer checklist |

## Run the tests locally

```bash
node --test tests/*.test.mjs                 # scoring, replays the 2026 archive
python3 supabase/tests/test_rls.py           # database security rules (needs Postgres 15+)
npm install --no-save playwright && npx playwright install chromium
node tests/e2e/admin.e2e.mjs                 # admin screens in a headless phone browser
```

To preview the site, serve `site/` with any static server, e.g. `python3 -m http.server -d site`.
