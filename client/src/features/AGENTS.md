# features layer

User interactions that change something: forms, mutations, toggles. Name slices `<verb>-<noun>`.

- `model/`: validation schemas (Zod), mutation hooks against an entity port that invalidate its query keys, and Zustand stores for client-only state (add `zustand` with the first one).
- `ui/`: components that use the model.
- May import entities and shared. May not import other features, widgets, pages, `app`, or the router.
- Show failures with `getErrorMessage()` in an inline alert. The query client logs them.
