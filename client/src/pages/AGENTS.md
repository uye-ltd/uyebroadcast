# pages layer

One slice per route screen (`pages/<name>/ui/<name>-page.tsx`, exported from `index.ts`).

- Compose widgets and features. Keep pages free of data fetching and business rules.
- Route params and addresses reach a page as props from `app`.
- May import widgets, features, entities, and shared. May not import other pages or `app`.
- Register the page in `app/router/router.tsx` with a `head` title.
