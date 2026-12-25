import { useState } from 'react';
import type { ReactNode } from 'react';

import {
  Button,
  ButtonLink,
  Checkbox,
  Icon,
  IconButton,
  SegmentedControl,
  Switch,
  Tooltip,
} from '@/shared/ui';

import { KitSection } from './kit-section';

const SCALES = [
  { value: 48, label: 'Compact' },
  { value: 72, label: 'Normal' },
  { value: 120, label: 'Detailed' },
];

/** Keys, switches, and choices. */
export function ControlSamples(): ReactNode {
  const [scale, setScale] = useState(72);
  const [monday, setMonday] = useState(true);
  const [sound, setSound] = useState(true);
  return (
    <>
      <KitSection title="Keys">
        <Button variant="primary">Publish</Button>
        <Button>
          <Icon name="plus" />
          Add track
        </Button>
        <Button variant="danger">Delete</Button>
        <Button variant="quiet">Cancel</Button>
        <Button disabled>Rebuild</Button>
        <ButtonLink href="/_kit/day">Day study</ButtonLink>
        <Button size="sm">Update</Button>
        <IconButton icon="search" label="Search" size="sm" />
        <IconButton icon="more" label="More actions" />
        <Tooltip content="Builds the day again from the rules">
          <Button size="sm">Why?</Button>
        </Tooltip>
      </KitSection>
      <KitSection title="Choices">
        <SegmentedControl label="Scale" options={SCALES} value={scale} onValueChange={setScale} />
        <Checkbox label="Monday" checked={monday} onCheckedChange={setMonday} />
        <Checkbox label="Tuesday" checked={false} onCheckedChange={setMonday} disabled />
        <Switch label="Crossfade" checked={sound} onCheckedChange={setSound} />
      </KitSection>
    </>
  );
}
