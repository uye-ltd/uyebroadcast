import type { ReactNode } from 'react';

import { Page } from '@/shared/ui';

import { ControlSamples } from './control-samples';
import { DataSamples } from './data-samples';
import { FieldSamples } from './field-samples';
import { OverlaySamples } from './overlay-samples';

import styles from './kit-page.module.css';

/** Every shared component in its states; development only. */
export function KitPage(): ReactNode {
  return (
    <Page title="Components">
      <div className={styles.grid}>
        <ControlSamples />
        <FieldSamples />
        <DataSamples />
        <OverlaySamples />
      </div>
    </Page>
  );
}
