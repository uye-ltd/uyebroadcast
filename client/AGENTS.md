# AGENTS.md

Repository conventions for coding agents working in `client/`. Each layer in `src/` has its own `AGENTS.md` with the rules for that layer; read it before editing files there.

## Project Overview

The uyecast web interface: a React single-page application served in production by an nginx image that also proxies the API. It uses Feature-Sliced Design with ports and adapters, TanStack Router and Query, an API client generated from OpenAPI, CSS Modules with design tokens on Base UI primitives, and runtime configuration from `/config.js`. The interface is in English, without i18n.

Package: `uyecast-client` | Entry point: `src/app/main.tsx` | Tooling: Node 24 LTS and pnpm 12 pinned in `mise.toml`

## Commands

Tool versions come from `mise.toml` (`mise install`). Every task is a pnpm script.

```bash
pnpm install --frozen-lockfile   # install
pnpm dev                         # dev server on 127.0.0.1:8031, proxying /api, /auth, /live, /ready to 127.0.0.1:8030
pnpm check                       # fmt:check, typecheck, lint, lint:css, lint:arch, lint:dead, api:check, test (coverage)
pnpm fmt                         # Prettier
pnpm test:fast                   # Vitest without coverage (not the full suite)
pnpm test:e2e                    # Playwright against the production build (needs `pnpm exec playwright install chromium`)
pnpm build                       # typecheck + production bundle
pnpm api:generate / api:check    # regenerate the API client from openapi/openapi.json / verify it is current
pnpm gen                         # scaffold a slice or shared UI component (plop)
pnpm deps:audit                  # audit production dependencies
```

## Dependencies

- Put packages imported by application code in `dependencies`. Put tools, test libraries, devtools, and MSW in `devDependencies`.
- Change dependencies only with `pnpm add` and `pnpm remove`, so `package.json` and `pnpm-lock.yaml` change together. Verify with `pnpm install --frozen-lockfile`.
- Import only packages declared in `package.json`.
- `pnpm-workspace.yaml` holds `minimumReleaseAge`, allowed install scripts, peer-range exceptions, and security `overrides`. Each entry has a comment explaining why; keep it that way.
- TypeScript stays on 6.0 until typescript-eslint supports 7.x. `@types/node` follows the Node major of `mise.toml`.
- `@commitlint/*` and `lefthook` serve the repository Git hooks.

## Change Workflow

- Inspect `git status` before editing. Preserve existing uncommitted changes and limit edits to the requested task.
- Run `pnpm check` after code changes. Also run `pnpm test:e2e` after changing routes, pages, the build, or `index.html`.
- Do not lower coverage thresholds, disable lint rules, relax boundaries or Steiger rules, or add suppressions only to pass checks. A necessary suppression names the rule and gives a reason.
- Do not edit generated files: `src/shared/api/generated/` (run `pnpm api:generate`) and `*.module.d.css.ts` (run `pnpm css:types`).
- Report which checks ran, which were skipped, and why.
- When changing runtime settings, update `src/shared/config/schema.ts` (with `.describe()`), `.env.example`, `docs/configuration.md`, and the key list in `nginx/entrypoint.d/16-runtime-config.envsh`; tests compare them.
- Keep `.env` and secrets untracked. Every setting in the config schema reaches the browser; never put secrets in them.

## Architecture

Read `docs/architecture.md`. Before any visual work read `docs/design-system.md`: principles, tokens, the component inventory, and the concept of the 24-hour grid. Layers, top to bottom: `app`, `pages`, `widgets`, `features`, `entities`, `shared`. A layer imports only the layers below it, through their public API.

## nginx image

- `Dockerfile` builds the bundle and serves it with unprivileged nginx on port 8080; `API_UPSTREAM` (default `http://server:8030`) receives `/api`, `/auth`, `/live`, and `/ready`.
- `nginx/templates` is rendered into `/tmp/nginx` at startup, so the root filesystem can stay read-only.
- A location with its own `add_header` inherits none: include the security headers snippet in every location that serves files.

## Tests

- Tests live in `tests/`: unit tests in `tests/unit/` at the path of the code under test, script tests in `tests/scripts/`, Playwright specs in `tests/e2e/`, shared helpers in `tests/support/` (`@tests/support`).
- Query by role and accessible name. Use an in-memory fake for ports, and MSW (`server.use(...)`) when the HTTP adapter is under test. Unhandled requests and unexpected `console.warn`/`console.error` calls fail tests.
- Tests run in random order and do not depend on shared mutable state.
- E2E specs import `test` from `tests/e2e/fixtures.ts`, which fails a test on browser console errors.

## Documentation and Comments

- Write documentation and comments in English. Keep them short and factual.
- Give exported functions, components, classes, and interfaces a one-line TSDoc comment. Tests are exempt.
- Do not add file header comments.
- Keep inline comments only for non-obvious behavior or decisions.
