# app layer

Wires the application together. It is the only layer that knows every other layer.

- `main.tsx`: reads the runtime config, creates the logger, starts MSW when enabled, renders `App`, and reports Web Vitals.
- `app.tsx`: `AppProviders` plus `RouterProvider`. Tests render it with a memory history and fake dependencies.
- `composition/`: `createDependencies()` creates the API client and binds ports to adapters. Add each new repository to `AppDependencies` and `AppProviders`.
- `router/`: code-based TanStack Router routes. Give every route a title with `head: title('<Page>')`. Pages for editors are children of the pathless `editor` route; a new section also gets a key in `AppShell`.
- `layouts/`: root layout, `EditorGate` (sign-in required, no access), `AppShell` (the rail with the clock, sections, and account), route error component, devtools.
- `styles/`: design tokens and global CSS (`docs/design-system.md`), the only place for raw color and size values.

Business logic does not belong here.
