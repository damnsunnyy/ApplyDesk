# Apply Desk

[![Job discovery tests](https://github.com/damnsunnyy/ApplyDesk/actions/workflows/job-discovery-tests.yml/badge.svg?branch=main)](https://github.com/damnsunnyy/ApplyDesk/actions/workflows/job-discovery-tests.yml)

Apply Desk is a job-search application with account-based profiles, a role matching feed, application tracking, resume tailoring, email status signals, and a high-performance **Wellfound Auto-Apply engine** inspired by [ankitbaghel01/wellfound_autoApply](https://github.com/ankitbaghel01/wellfound_autoApply).

---

## ⚡ Wellfound Auto-Apply Features

The Wellfound auto-apply runner operates both as an **interactive Chrome Extension** (with a floating HUD, one-click dry-run & live run) and as a **standalone Playwright CLI runner**:

- **Real-Time On-Screen HUD:** Displays live submission counts, skipped roles, inspected jobs, pacing countdowns, and an instant **Stop** button directly inside your Wellfound tab.
- **Dry Run & Live Run Modes:** Preview form filling without submitting, or enable live submissions. The daily cap cannot exceed 50 and live runs wait at least 60 seconds between submissions.
- **Profile-based answers:** Fills contact and resume fields from the saved profile. Work eligibility, sponsorship, relocation, salary, availability, and experience answers are used only when you set them. Unknown required questions cause that listing to be skipped.
- **Cover note:** Uses your configured template or a short note based on your saved summary and skills.
- **Automatic Tracker Sync:** All submitted applications are automatically synced to your private Apply Desk dashboard.
- **Duplicate Protection:** Tracks submitted listing URLs locally and skips duplicates.

👉 **[Read the Full Wellfound Auto-Apply Setup Guide](browser-helper/README.md)**

---

## Separate local resume profiles

The browser helper can keep Data Science & AI and Full Stack Software Development resumes in separate Chrome-local profiles. Import a private profile bundle in **Profile & Settings**; no resume or contact data needs to be committed to this repository. See [the browser helper guide](browser-helper/README.md#separate-resume-profiles).

## India-first early-career discovery

The public Greenhouse, Lever and Ashby discovery runner supports separate **Data Science & AI** and **Software Development** profiles. It classifies postings conservatively: India eligibility and early-career fit must be explicit before a role is placed in the eligible queue. Ambiguous worldwide-remote listings stay in review.

Ranking preferences are separate from eligibility. The example profiles give a small ranking boost to Pune/Maharashtra, full-time signals, and six-month internship signals; they do not convert an unclear location into an India-eligible role. This is a relevance heuristic, not a hiring prediction.

Run discovery locally after copying `job-sources.example.json` to `job-sources.json` and adjusting the employer-board list:

```bash
node scripts/job-sources.mjs --profile data-science --out data/discovered-jobs.json --max-age-days 90
node scripts/job-sources.mjs --profile software-development --out data/software-jobs.json --max-age-days 90
npm test
```

The discovery runner only reads public job-board feeds and writes a local JSON result. It does not submit applications. The optional `--max-age-days` filter separates older postings into `staleJobs`; postings without a trustworthy date remain available instead of being silently discarded.

## Quick Start: Wellfound Auto-Apply

### Option A: Chrome Extension (Recommended)
1. In Chrome, open `chrome://extensions/`, enable **Developer mode**, click **Load unpacked**, and select the `browser-helper/` folder.
2. Click the extension icon → **⚙ Profile & Settings** to configure your details and target keywords (or click **Sync profile to Chrome helper** in Apply Desk).
3. Open [wellfound.com/jobs](https://wellfound.com/jobs) in your browser.
4. Click the extension icon and select **🧪 Dry Run** (to test) or **▶ Start Live Auto-Apply** (to apply).

### Option B: Standalone CLI Runner (Playwright)
```bash
# 1. Install dependencies & copy env
npm install
npm install -D playwright
npx playwright install chromium
cp .env.example .env

# 2. Login once to save session
node auto-apply-runner.js wellfound login

# 3. Run Dry Run or Live Run
node auto-apply-runner.js wellfound         # Test mode
node auto-apply-runner.js wellfound --live  # Live submissions
```

---

## Local Development & Build

```sh
npm install
npm test
npm run docs:check
npm run build
```

This compiles both `app.bundle.js` and `browser-helper/options.bundle.js` using `esbuild`. The documentation check validates local links in the main README and browser-helper guide.

## Private Data & Safety

Supabase row-level security scopes all application and email records to your signed-in account. The Chrome helper stores form profile data locally on your machine. Live submission behaviour depends on the target site's current interface and policies; verify the dry-run output before enabling submissions. The GitHub Pages demo is currently not advertised because the supported workflow is local development.

## Project maintenance

See [CONTRIBUTING.md](CONTRIBUTING.md) for local checks and pull-request expectations, and [SECURITY.md](SECURITY.md) for vulnerability reporting and sensitive-data handling. Issue forms are available for bug reports and feature requests.
