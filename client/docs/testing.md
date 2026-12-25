# Testing

| Kind    | Location         | Runner                                                     |
| ------- | ---------------- | ---------------------------------------------------------- |
| Unit    | `tests/unit/`    | Vitest, happy-dom, MSW                                     |
| Scripts | `tests/scripts/` | Vitest                                                     |
| E2E     | `tests/e2e/`     | Playwright against the production build, API mocked by MSW |

`pnpm test` requires 90% coverage. `E2E_BASE_URL` points the E2E suite at a running deployment.

`kit.spec.ts` checks the [design system](design-system.md) samples on the dev server, because `/_kit` is not in the production build; it is skipped with `E2E_BASE_URL`.
