# AGENTS.md - slack-github-action

Instructions for AI coding agents working on this repository.

## Project Overview

The Slack GitHub Action sends data to Slack from a GitHub Actions workflow. It starts Workflow Builder workflows with a webhook trigger, calls Slack API methods with a token, posts messages with an incoming webhook, and runs Slack CLI commands. Written in JavaScript (ES modules) for the `node24` runtime. See the [README](README.md) and the [documentation](https://docs.slack.dev/tools/slack-github-action).

## Development Commands

Use the Node.js version in `.nvmrc` and install dependencies with `npm ci`.

### Testing

```bash
npm test                         # Run all unit tests with coverage
node --test test/config.spec.js  # Run a single test file
```

### Linting and Formatting

```bash
npm run lint      # Check lint and formatting with Biome
npm run lint:fix  # Apply lint and formatting fixes
```

### Type Checking

```bash
npm run check  # Check JSDoc types with tsc in checkJs mode (jsconfig.json)
```

### Building

```bash
npm run build  # Bundle src/index.js into dist/index.js with ncc
```

### Before you finish

Run the same checks as the `test.yml` workflow and make sure each passes:

```bash
npm run lint
npm run check
npm test
npm run build
```

## Architecture

### Project Structure

```
action.yml        Action inputs and outputs for sending data (runs dist/index.js)
cli/action.yml    Composite action that installs the Slack CLI and runs a command
src/              Source for the main action
  ├── index.js    Entry point that calls send and reports failures
  ├── send.js     Routes a request to the Client or the Webhook
  ├── config.js   Reads and validates action inputs, including retries
  ├── content.js  Parses the JSON or YAML payload and fills in template variables
  ├── client.js   Calls Slack API methods with @slack/web-api
  ├── webhook.js  Posts to webhooks with @slack/webhook
  ├── proxies.js  Proxy support with undici
  ├── logger.js   Adapts @slack/logger to @actions/core
  └── errors.js   SlackError class
test/             Unit tests in *.spec.js files
docs/             Pages published to docs.slack.dev
example-workflows/  Example workflows that use this action
```

### Code Conventions

- Types are JSDoc annotations checked by `npm run check`, not TypeScript files.
- Formatting and lint rules come from `biome.json`. Don't hand-format: run `npm run lint:fix`.
- Tests use the Node.js test runner (`node:test`) and its `mock`.
- `test/index.spec.js` holds the shared `Mock` class and no tests. `test/send.spec.js` tests the full flow through `send`.
- Add or update tests with each change to `src/`, in the module's `test/<module>.spec.js`. Tests for `src/index.js` or a module with no spec go in `test/send.spec.js`.

## Repo Traps

- `dist/` is gitignored. Don't commit it: the release workflow builds it onto a `release/vX.Y.Z` branch.
- Integration tests (`integration.yml`) and `npm run dev` send to Slack with secrets. A PR from a fork fails `integration.yml` until a maintainer dispatches it. Setup is in [`.github/resources/README.md`](.github/resources/README.md).
- Changing the `node24` runtime is a breaking change that touches several files. Follow "Updating the Node version" in the [maintainers guide](.github/maintainers_guide.md).
- The `docs/` pages are MDX read by docs.slack.dev, and `docs/_sidebar.json` sets their order.

## Changesets

Changes that affect people using the action include a changeset from `npm run changeset`. Docs, tests, and CI changes might not need one. See the [maintainers guide](.github/maintainers_guide.md#changesets).
