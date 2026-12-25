# Design system

The working desk of the station. It keeps three things of the public radio (uyeradio): black ground, wheat text, and grey keys with a solid edge. Everything else is rebuilt for a dense grid that is read all day. Values live in [`tokens.css`](../src/app/styles/tokens.css); every component is shown in its states on `/_kit` in `pnpm dev`.

## Principles

- **Colour belongs to programmes.** The interface itself is black, wheat, and grey, so a tinted block is always an airing.
- **Keys do things.** What can be pressed is a raised block and goes down into its edge. What is chosen stays down and turns wheat. Text without an edge is not a key, except `quiet` actions inside rows.
- **One wheat key per view**: the main action. Everything else is grey, the irreversible one is red.
- **States are said in words or named icons.** Colour only repeats them.
- **Square and flat.** No gradients, no rounded cards, no shadows but the key edge and the one under popups. Lines separate; they do not decorate.
- Dark only. There is no light theme and no theme setting.

## Tokens

| Group       | Tokens                                                                    | Use                                                              |
| ----------- | ------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| Ground      | `--color-bg`, `-surface`, `-raised`                                       | Page; popups; hover inside them                                  |
| Text        | `--color-text`, `-text-muted`                                             | Wheat; grey for labels, hints, and the past                      |
| Interaction | `--color-hover`, `--color-focus`                                          | Goldenrod under the pointer and around the focus                 |
| Keys        | `--color-key-*`, `--shadow-key*`, `--travel-key`                          | Face, edge, and travel of grey, `main`, and `danger` keys        |
| States      | `--color-ok`, `-warning`, `-danger`, `-info`; `--color-live`              | Text on any ground; `live` is for lines and lamps only           |
| Patterns    | `--color-noise`, `--color-gap`                                            | White noise at the end of a slot; time that nothing fills        |
| Type        | `--font-display`, `--font-body`, `--font-size-xs…2xl`, `--weight-*`       | See below                                                        |
| Space       | `--space-0…12`, `--space-hair`                                            | 2, 4, 8, 12, 16, 24, 32, 48px; the gap between joined keys       |
| Density     | `--size-control-sm`, `--size-control`, `--size-row`, `--size-bar`         | 26, 32, 36, 56px                                                 |
| Shape       | `--radius-sm`, `--radius-full`                                            | 2px on controls, lamps; blocks and popups are square             |
| Motion      | `--duration-press`, `--duration-fast`                                     | 50ms of key travel; 120ms of popup fade. Nothing moves by itself |
| Layers      | `--z-sticky-side`, `-now-line`, `-over-now-line`, `-sticky`, `-dialog`, … | Listed from bottom to top                                        |

**Type.** _Tektur_ (condensed to 84%) is for what is read as an instrument: titles, keys, times. It stands in for Silom of the public radio, which is an Apple system font and may not be redistributed. _Sofia Sans Semi Condensed_ is for everything else and has tabular figures. Both cover Cyrillic, are under the SIL Open Font License, and come self-hosted from `@fontsource-variable`. Body text is 15px, lists may go to 13px, nothing is smaller than 12px.

**Contrast.** Text is at least 4.5:1 on its ground. Do not put `--color-text-muted` on a tinted block that is not over.

## Programme colours

An editor may store any `#rrggbb`. Never use it as a ground directly: `colorTone(hex)` from `@/shared/lib/color` keeps its hue and gives

- `fill`: the ground of a block, always of the same lightness, so wheat text on it is readable for every hue;
- `past`: the same, darker and almost grey, for `--color-text-muted`;
- `stripe`: the colour itself, lightened if it is too dark, for the 5px stripe at the left edge.

A unit test checks the contrast over the whole RGB cube. `ColorPicker` offers `COLOR_PALETTE`, twelve hues of one lightness.

## Components

All from `@/shared/ui`.

| Component                                           | Use                                                                                                                             |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `Button`                                            | `primary`, `secondary` (default), `danger`, `quiet`; `size="sm"` inside rows and blocks                                         |
| `ButtonLink`                                        | A key that opens an address of the server, not a route                                                                          |
| `IconButton`, `Icon`                                | A single icon with a name and a tooltip. Add icons to `icon.tsx`: 16px, 2px square strokes                                      |
| `TextField`, `TextArea`, `NumberField`, `TimeField` | Label, hint, and error included. `TimeField` works in minutes from midnight, up to `24:00`                                      |
| `DateField`                                         | A UTC date, typed part by part; reports whole dates only                                                                        |
| `Select`, `Combobox`                                | A short list; suggestions searched by the caller (`onSearch`, `loading`)                                                        |
| `Checkbox`, `Switch`                                | Part of a form; a setting that works at once                                                                                    |
| `SegmentedControl`                                  | Two to five short choices as a bank of latched keys                                                                             |
| `ColorPicker`                                       | Swatches of the palette                                                                                                         |
| `Dialog`, `ConfirmDialog`                           | A short form, or with `side` a panel (`wide` for two columns); a question before something irreversible                         |
| `DialogPane`                                        | A view with its own keys, for a `Dialog` with `panes`                                                                           |
| `HourRuler`, `DayColumn`, `DaySlot`                 | The piano keys, a day as a list in time order, a part of it or a hatched gap (`--hour`)                                         |
| `DayBlock`                                          | An airing or a window in a `DaySlot`: grounds, stripe, lines that fit, marks, and the phase                                     |
| `Popover`, `Menu`, `Tooltip`                        | Details beside an element; actions without a key of their own; a hint that repeats or adds                                      |
| `useToast`                                          | "Published" after "Publish"; `danger` for failures without a place of their own                                                 |
| `Tabs`                                              | Views of one object                                                                                                             |
| `Badge`                                             | A lamp and a word: `neutral`, `ok`, `warning`, `danger`, `info`, `live`                                                         |
| `DataTable`                                         | Rows of 36px; numbers at the end; the link or keys are in cells                                                                 |
| `DurationMeter`                                     | Tracks against the slot: short, filled up with noise, full, over                                                                |
| `Page`                                              | Title bar and content; `flush` for a view with its own header, `oneLine` for a fixed bar, `fill` for one that scrolls by itself |
| `CoverImage`                                        | Square picture of a fixed size with an empty fallback                                                                           |
| `Notice`, `ConflictNotice`                          | A message that stays until its cause is gone; a newer server version during an edit                                             |
| `SaveActions`, `LeaveGuard`                         | Save and Discard with the state in words; the question before leaving unsaved edits                                             |
| `LoadMore`                                          | End of a paged list                                                                                                             |
| `CenteredScreen`                                    | A window without the frame                                                                                                      |
| `EmptyState`, `ErrorState`, `Skeleton`, `Spinner`   | Nothing here and how to start; failure with a retry; loading                                                                    |
| `VisuallyHidden`, `UiProvider`                      | Text for screen readers; toasts, tooltip delay, and the CSP, mounted once                                                       |

## Do and do not

- Do give each control the accessible name a person would say, and let the label stay visible.
- Do write what happened and what to do; name an action the same on the key, in the question, and in the message.
- Do not add a colour, a shadow, or a size to a component: add a token here first, or do without.
- Do not use a programme colour for a state, or a state colour for a programme.
- Do not set times in local time. Everything is UTC; the rail shows the editor's own time.

## The week of rules

Seven days against the hour keys, 48px (compact) or 96px (detailed) per hour; under 48rem one day at a time. A window is a block whose colour is split by the shares of its programmes; the text runs over the split, and a swatch before each name tells whose ground is whose. Empty time is hatched, listed above the week as keys that fill it, and counted in the day header.

## Archive and log

In the calendar of the archive each channel is a mark: a solid bar (complete), the red hatching of a hole (incomplete), a dashed outline (not built). Under 64rem the names give way to the order of the marks, said above the calendar. In the log a play outside the schedule has a stripe of white noise and the words "Radio rotation".

## The 24-hour grid

The Schedule screen (`widgets/day-schedule`).

**Keyboard.** A day is 24 hours and two octaves are 24 keys, so the ruler is a piano keyboard: long wheat and short grey keys in the order of an octave, starting again at noon. The pattern tells the place in the day before the number is read. Keys of hours that are over are dim.

**Layout.** Page bar, sticky channel headers, then the ruler (64px) and one column per channel, at least 192px, sharing the width. With more channels than fit the grid scrolls sideways and the ruler stays. Today opens with now a third from the top; other dates keep the place, so days can be compared. A phone shows one channel and scrolls the page past the notices to the grid.

**Scale.** Pixels per hour: 48 compact, 72 normal, 120 detailed. Blocks are 2px shorter than their time, which draws the border. The keys in the corner change the scale. No dragging of edges: times are typed. Dropping a block on another one of its channel swaps them, as the Order keys of the panel do.

| Height of a block | At the normal scale | Shows                                                          |
| ----------------- | ------------------- | -------------------------------------------------------------- |
| under 16px        | none                | Colour only; the name is in the tooltip and for screen readers |
| 16 to 39px        | 15, 30 min          | One line: start, programme, marks                              |
| 40px and more     | 45 min and longer   | And the episode, the number of tracks, and their length        |

**States.**

| State          | Look                                                                                          |
| -------------- | --------------------------------------------------------------------------------------------- |
| Soft start     | Plain time                                                                                    |
| Hard start     | Time on a wheat plate: it is nailed to the clock                                              |
| Edited by hand | `edit` icon                                                                                   |
| Outdated copy  | `refresh` icon; the panel offers "Update from the episode"                                    |
| Bad tracks     | `warning` icon; the panel and the list of problems say what is wrong                          |
| Locked         | Dashed wheat outline, `lock` icon, and the word, from a minute before the start               |
| On air         | Wheat outline and a red lamp with the words; "Planned now" if the radio has no version        |
| Past           | `past` fill and muted text; still opens, without actions                                      |
| Gap            | Red hatching with the time, the reason, and a key to fill it                                  |
| Incomplete day | The channel header says "Will not air"; above the grid each problem has the key that fixes it |
| Not sent       | The header says "Ready, not sent"; a notice offers to send                                    |
| Not built      | An empty column with a key to build the day                                                   |
| Now            | A red line between the ground of the blocks and their text, with the time on the keyboard     |

The frames of these states are drawn over the text of the block, inside its edges. Each block is a button that opens the panel of the airing. In the DOM a column is an ordered list, so the day can be read and walked through in time order.
