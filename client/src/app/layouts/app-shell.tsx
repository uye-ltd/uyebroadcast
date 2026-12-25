import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';

import { APP_NAME } from '@/shared/config';
import { PlayerBar } from '@/widgets/player-bar';
import { StationClock } from '@/widgets/station-clock';
import { UserMenu } from '@/widgets/user-menu';

import styles from './app-shell.module.css';

// In the order of work: today, what it is made of, what it left behind.
const SECTIONS = [
  { to: '/', label: 'Schedule' },
  { to: '/programmes', label: 'Programmes' },
  { to: '/rules', label: 'Rules' },
  { to: '/channels', label: 'Channels' },
  { to: '/archive', label: 'Archive' },
  { to: '/log', label: 'Log' },
] as const;

/** Application frame: the rail with the clock, the sections, and the account, and the page beside it. */
export function AppShell({
  username,
  children,
}: {
  readonly username: string;
  readonly children: ReactNode;
}): ReactNode {
  return (
    <div className={styles.shell}>
      <a href="#content" className={styles.skip}>
        Skip to content
      </a>
      <header className={styles.rail}>
        <Link to="/" className={styles.logo}>
          {APP_NAME}
        </Link>
        <StationClock />
        <nav aria-label="Main" className={styles.nav}>
          {SECTIONS.map(({ to, label }) => (
            <Link
              key={to}
              to={to}
              activeOptions={{ exact: to === '/', includeSearch: false }}
              className={styles.key}
            >
              {label}
            </Link>
          ))}
        </nav>
        <div className={styles.account}>
          <UserMenu username={username} />
        </div>
      </header>
      <div className={styles.column}>
        <main id="content" tabIndex={-1} className={styles.main}>
          {children}
        </main>
        <PlayerBar />
      </div>
    </div>
  );
}
