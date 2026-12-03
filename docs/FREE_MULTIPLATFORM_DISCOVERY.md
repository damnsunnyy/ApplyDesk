# Free multi-platform job discovery

ApplyDesk can discover publicly listed roles from employer-hosted Greenhouse,
Lever and Ashby job boards using their public posting endpoints. This feature
does not require an AI API key or paid service.

## Setup

Use Node.js 18 or newer. Copy `job-sources.example.json` to
`job-sources.json` and replace the example board slugs with the employer
boards you want to monitor. A board slug is the identifier in that employer's
hosted job-board URL. Keep `job-sources.json` local; do not commit personal
profile data or credentials.

Configure `profile.roleTerms`, `profile.skills`, and
`profile.excludeTerms` with accurate preferences. Matching is deterministic
and runs locally; it does not call an LLM or invent qualifications.

## Run

```bash
node scripts/job-sources.mjs --config job-sources.json
```

Optional arguments:

```bash
node scripts/job-sources.mjs --config job-sources.json --out data/jobs.json --min-score 30
node --test scripts/job-sources.test.mjs
```

The output JSON contains normalized job records, match scores, and per-board
errors. A failed board does not prevent other configured boards from being
queried.

## Supported sources

- Greenhouse public job board postings
- Lever public postings
- Ashby public job board postings

This is employer-board discovery, not a universal search of every employer.
You must configure the public board identifiers you want to monitor. Other
sources can be added as separate adapters after reviewing their documented
access methods and terms.

## Automation and account safety

This module only retrieves public job-posting data. It does not log into
LinkedIn or Indeed, bypass CAPTCHAs, scrape private pages, or submit candidate
applications. Use official/authorized integrations for sources that restrict
automated access. Keep application submission subject to the relevant site's
terms and the applicant's verified information.

Do not store passwords, session cookies, API tokens, or other secrets in the
JSON configuration file or Git.
