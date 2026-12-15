# Security policy

## Reporting a vulnerability

Please do not publish exploitable details in a public issue. Send a concise report to **shubham.meghani.work@gmail.com** with:

- Affected component and version/commit
- Steps to reproduce and expected impact
- Relevant logs or screenshots with secrets and personal data removed
- A safe mitigation, if known

Please allow reasonable time for investigation before public disclosure.

## Sensitive data

Never commit API keys, Supabase service-role keys, OAuth tokens, browser session data, private resume/profile bundles, application records, or local environment files. Rotate any credential that has been exposed.

## Automation safety

Use dry-run mode before live application workflows. Do not bypass authentication, access controls, rate limits, or site restrictions. The user must review personal answers and approve external submissions.
