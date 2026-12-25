import type { ReactNode } from 'react';

import { AUTH_PATHS, authUrl } from '@/shared/config';

import styles from './sign-in-required-page.module.css';

/** Shown to a signed-out visitor; signing in comes back to the path `next`. */
export function SignInRequiredPage({ next }: { readonly next: string }): ReactNode {
  return (
    <section className={styles.page}>
      <h1 className={styles.title}>Sign in required</h1>
      <p>Sign in to continue.</p>
      {/* A full page load: the address belongs to the gateway, not to the router. */}
      <a className={styles.link} href={authUrl(AUTH_PATHS.signIn, next)}>
        Sign in
      </a>
    </section>
  );
}
