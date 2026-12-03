# Free multi-platform job discovery

ApplyDesk reads public Greenhouse, Lever and Ashby job-board endpoints. It
does not need a paid AI API and it does not submit applications.

## Setup

Use Node.js 18 or newer. Copy `job-sources.example.json` to
`job-sources.json` and edit the employer board identifiers as needed. Keep
`job-sources.json`, private profile data and credentials out of Git.

## Run

```bash
node scripts/job-sources.mjs --config job-sources.json --profile data-science
node scripts/job-sources.mjs --config job-sources.json --profile software-development
```

Optional arguments:

```bash
node scripts/job-sources.mjs --config job-sources.json --profile data-science --out data/jobs.json --min-score 30
npm test
```

Each profile has its own role terms, skills, exclusions, location policy,
experience policy and default `minScore`. The command-line `--min-score`
overrides that profile's threshold for one run.

## Eligibility and review

- `jobs` contains postings with an explicit India location and an explicit
  internship, junior, graduate, fresher or entry-level title, after the
  profile's relevance threshold is applied.
- `reviewJobs` contains promising postings where location eligibility or
  early-career level is ambiguous. Check the employer's official posting
  before treating these as eligible.
- Explicit overseas-only postings and clearly senior/management titles are
  excluded. An internship title takes precedence over a seniority keyword
  such as "lead" when both occur in the title.
- Generic "Remote" does not automatically mean remote from India. Worldwide
  remote eligibility must be configured deliberately if you want to allow it.

These rules are intentionally conservative. Job-board APIs do not expose
location and experience in a consistent schema, so the script cannot reliably
infer visa sponsorship, work authorization, compensation, or every country
restriction. Verify those details on the employer's official listing.

## Supported sources and limitations

- Greenhouse public job-board postings
- Lever public postings
- Ashby public job-board postings

This is employer-board discovery, not a universal search of every employer.
A configured board may have no matching openings or may return an error. A
failed board does not stop other boards from being queried.

## Application safety

This module only discovers and ranks public postings. It does not log into
LinkedIn or Indeed, bypass CAPTCHAs, scrape private pages, or submit
applications. Keep live application submission disabled until each answer,
eligibility condition and destination is verified. Never guess work
authorization, sponsorship, salary, relocation, notice period or experience.

Do not store passwords, session cookies, API tokens or other secrets in
configuration files or Git.
