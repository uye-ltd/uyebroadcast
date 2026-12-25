# shared layer

Infrastructure without business knowledge. It has segments instead of slices, and each segment has its own `index.ts`.

| Segment        | Contents                                                                                              |
| -------------- | ----------------------------------------------------------------------------------------------------- |
| `api/`         | `createApiClient()`, `ApiError`, and the generated SDK, types, and Zod schemas (`generated/`)         |
| `config/`      | Runtime config schema, `readAppConfig()`, application name, gateway addresses                         |
| `lib/<name>/`  | Framework helpers: `color`, `drag`, `logger`, `react` (`createRequiredContext`), `time`, `web-vitals` |
| `ui/`          | Design-system components: CSS Modules over Base UI primitives, tokens only, accessible names          |
| `mocks/`       | MSW handlers implementing `openapi/openapi.json` (shared by dev, tests, and E2E)                      |
| `mock-worker/` | Browser-only MSW startup, loaded lazily when `APP_ENABLE_MOCKS=true`                                  |

- Components of `ui/` are listed in `docs/design-system.md`. Show a new one in its states on `/_kit` (`src/pages/kit`).
- Shared code must not import any higher layer or name business concepts, except `mocks`, which mirrors the API contract.
- When the API contract changes: update `openapi/openapi.json` (hand-written until the server exports it), run `pnpm api:generate`, update the adapters and `mocks/handlers.ts`, then run `pnpm check`.
