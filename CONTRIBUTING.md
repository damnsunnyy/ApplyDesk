# Contributing to Apply Desk

Thanks for taking the time to improve Apply Desk.

## Before you start

- Check existing issues and pull requests for related work.
- For a substantial change, open an issue first so the scope is clear.
- Keep changes focused and avoid committing personal application data, browser sessions, credentials, generated bundles, or local databases.

## Local setup

Use the Node.js version supported by the project workflows.

```bash
npm ci
npm test
npm run build
```

For browser-helper changes, load the `browser-helper/` directory as an unpacked extension in a dedicated test browser profile. Never test automated form submission with real applications until the dry-run behaviour has been verified.

## Pull requests

- Explain the problem and the observable behaviour change.
- Include reproduction steps for bug fixes.
- Add or update tests when behaviour changes.
- Keep secrets and private profile bundles out of commits.
- Note any browser/API assumptions that may change over time.

## Scope and safety

Automation must not invent answers to eligibility, sponsorship, experience, salary, or other application questions. Unknown required fields should be surfaced for user input or cause the listing to be skipped. Respect site terms, rate limits, and user confirmation before external submissions.
