import type { CSSProperties, ReactNode } from 'react';

import type { Programme } from '@/entities/programme';
import { dayName, shortDayName } from '@/entities/rule';
import type { DayId, DayRules, RuleWindow } from '@/entities/rule';
import { colorTone } from '@/shared/lib/color';
import { formatMinutes, formatSpan, formatTimeOfDay } from '@/shared/lib/time';
import { Badge, DayColumn, DaySlot, HourRuler, Icon, IconButton } from '@/shared/ui';

import styles from './day-rules-grid.module.css';

const UNKNOWN = '#a3a3a3';

/** Under 16px only the colour fits, under 40px one line (`docs/design-system.md`). */
function detailOf(height: number): 'bar' | 'line' | 'full' {
  if (height < 16) {
    return 'bar';
  }
  return height < 40 ? 'line' : 'full';
}

export interface DayRulesGridProps {
  readonly days: readonly DayRules[];
  readonly programmes: readonly Programme[];
  /** Pixels per hour. */
  readonly hourHeight: number;
  /** The one day shown on a narrow screen. */
  readonly narrowDay: DayId;
  readonly onOpen: (day: DayId, window: RuleWindow) => void;
  readonly onFill: (day: DayId, start: number) => void;
  /** Absent for a special date, which is not copied. */
  readonly onCopy?: ((rules: DayRules) => void) | undefined;
}

function Block({
  rules,
  window,
  programmes,
  height,
  onOpen,
}: {
  readonly rules: DayRules;
  readonly window: RuleWindow;
  readonly programmes: readonly Programme[];
  /** Pixels of the block, which decide how much of it can be written. */
  readonly height: number;
  readonly onOpen: () => void;
}): ReactNode {
  const shares = window.options
    .toSorted((a, b) => b.weight - a.weight)
    .map((option) => {
      const programme = programmes.find((item) => item.id === option.programmeId);
      return {
        id: option.programmeId,
        weight: option.weight,
        title: programme?.title ?? 'Unknown programme',
        tone: colorTone(programme?.color ?? UNKNOWN),
      };
    });
  const words = shares.map(({ title, weight }) =>
    shares.length === 1 ? title : `${title} ${String(weight)}%`,
  );
  const warned = rules.warnings.some((warning) => warning.start === window.start);
  const name = `${dayName(rules.day)} ${formatSpan(window)}: ${words.join(', ')}${warned ? ', needs attention' : ''}`;
  return (
    <button
      type="button"
      className={styles.block}
      data-detail={detailOf(height)}
      aria-label={name}
      title={name}
      onClick={onOpen}
    >
      {/* The width of each colour is its chance. */}
      <span className={styles.split} aria-hidden="true">
        {shares.map(({ id, weight, tone }) => (
          <span
            key={id}
            className={styles.part}
            style={
              { '--weight': weight, '--fill': tone.fill, '--stripe': tone.stripe } as CSSProperties
            }
          />
        ))}
      </span>
      <span className={styles.text} aria-hidden="true">
        <span className={styles.time}>
          {formatTimeOfDay(window.start)}
          {warned && (
            <span className={styles.mark}>
              <Icon name="warning" />
            </span>
          )}
        </span>
        {shares.map(({ id, title, weight }) => (
          <span key={id} className={styles.line}>
            {shares.length > 1 && <span className={styles.weight}>{weight}%</span>} {title}
          </span>
        ))}
      </span>
    </button>
  );
}

function Column({
  rules,
  props,
}: {
  readonly rules: DayRules;
  readonly props: DayRulesGridProps;
}): ReactNode {
  const { programmes, onOpen, onFill, onCopy, narrowDay } = props;
  const empty = rules.gaps.reduce((sum, gap) => sum + gap.end - gap.start, 0);
  const name = dayName(rules.day);
  // Windows and gaps together, in time order.
  const slots = [
    ...rules.windows.map((window) => ({ start: window.start, window })),
    ...rules.gaps.map((gap) => ({ start: gap.start, gap })),
  ].toSorted((a, b) => a.start - b.start);
  return (
    <div className={styles.day} data-selected={rules.day === narrowDay || undefined}>
      <div className={styles.head}>
        <h2 className={styles.name}>
          <span aria-hidden="true">{shortDayName(rules.day)}</span>
          <span className={styles.full}>{name}</span>
        </h2>
        {onCopy !== undefined && rules.windows.length > 0 && (
          <IconButton
            size="sm"
            variant="quiet"
            icon="copy"
            label={`Copy ${name} to other days`}
            onClick={() => {
              onCopy(rules);
            }}
          />
        )}
        <span className={styles.state}>
          {empty === 0 ? (
            <Badge tone="ok">Covered</Badge>
          ) : (
            <Badge tone="danger">{formatMinutes(empty)} empty</Badge>
          )}
        </span>
      </div>
      <DayColumn label={`${name}, windows and empty time`}>
        {slots.map((slot) =>
          'window' in slot ? (
            <DaySlot key={slot.start} start={slot.start} end={slot.window.end}>
              <Block
                rules={rules}
                window={slot.window}
                programmes={programmes}
                height={((slot.window.end - slot.start) / 60) * props.hourHeight}
                onOpen={() => {
                  onOpen(rules.day, slot.window);
                }}
              />
            </DaySlot>
          ) : (
            <DaySlot key={slot.start} start={slot.start} end={slot.gap.end} gap>
              <button
                type="button"
                className={styles.fill}
                aria-label={`Fill ${name} ${formatSpan(slot.gap)}, empty`}
                onClick={() => {
                  onFill(rules.day, slot.start);
                }}
              >
                {slot.gap.end - slot.start >= 30 && (
                  <span className={styles.plate}>Empty {formatSpan(slot.gap)}</span>
                )}
              </button>
            </DaySlot>
          ),
        )}
      </DayColumn>
    </div>
  );
}

/** Days side by side against the 24-hour ruler, with their windows and empty time. */
export function DayRulesGrid(props: DayRulesGridProps): ReactNode {
  return (
    <div
      className={styles.grid}
      data-single={props.days.length === 1 || undefined}
      style={
        {
          '--hour': `${String(props.hourHeight)}px`,
          '--columns': props.days.length,
        } as CSSProperties
      }
    >
      <div className={styles.rulerColumn}>
        <div className={styles.corner} />
        <HourRuler />
      </div>
      {props.days.map((rules) => (
        <Column key={rules.day} rules={rules} props={props} />
      ))}
    </div>
  );
}
