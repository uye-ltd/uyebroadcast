# pages layer

One slice per route screen (`pages/<name>/ui/<name>-page.tsx`, exported from `index.ts`).

- Wrap a page in `Page` from `@/shared/ui`: it draws the bar with the title and the controls of the whole page.
- Compose widgets and features. Keep pages free of data fetching and business rules.
- Route params and addresses reach a page as props from `app`.
- May import widgets, features, entities, and shared. May not import other pages or `app`.
- `kit` holds the component samples and the static day study; it is registered in development only.
- Register the page in `app/router/router.tsx` with a `head` title.
