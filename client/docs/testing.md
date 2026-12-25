# Testing

| Kind    | Location         | Runner                                                     |
| ------- | ---------------- | ---------------------------------------------------------- |
| Unit    | `tests/unit/`    | Vitest, happy-dom, MSW                                     |
| Scripts | `tests/scripts/` | Vitest                                                     |
| E2E     | `tests/e2e/`     | Playwright against the production build, API mocked by MSW |

`pnpm test` requires 90% coverage. `E2E_BASE_URL` points the E2E suite at a running deployment.

The mock server seeds its days around the current date (`shared/mocks/day-data.ts`), with 75 past days for the archive; it reports plays for today and yesterday. Tests of the schedule stop the clock: `tests/support/schedule.ts` in Vitest, `page.clock` in Playwright.

`kit.spec.ts` checks the [design system](design-system.md) samples on the dev server, because `/_kit` is not in the production build; it is skipped with `E2E_BASE_URL`.
