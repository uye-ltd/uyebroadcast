# entities layer

Business entities: domain types, a repository port, its adapters, query options, and presentational UI.

- `model/`: domain types and errors, the `<Entity>Repository` port, its context provider and hook, and query keys and options.
- `api/`: the HTTP adapter (`createHttp<Entity>Repository(client)`). It is the only code that calls the generated SDK. It maps API errors and DTOs to domain ones.
- `ui/`: presentational components without side effects.
- Tests: the HTTP adapter runs against MSW.
- May import only shared, and other entities only through `@x`.
- `session` reads `GET /api/v1/me`: 401 is a signed-out visitor, 403 an account without access. `signOut` posts to the gateway.
