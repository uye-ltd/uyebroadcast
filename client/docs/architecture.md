# Architecture

Feature-Sliced Design: `app` > `pages` > `widgets` > `features` > `entities` > `shared`. A layer imports only the layers below it, through their public API; ESLint (`boundaries`) and Steiger enforce this.

Entities define repository ports; HTTP adapters implement them over the client generated from `openapi/openapi.json`. `app/composition` binds them and tests replace them with fakes.

## Session

The gateway owns the login and the session cookie. The `session` entity reads `GET /api/v1/me`:

| Response | Shown                                       |
| -------- | ------------------------------------------- |
| 200      | The requested page                          |
| 401      | Sign-in page, linking to `/auth/login?next` |
| 403      | No-access page                              |
