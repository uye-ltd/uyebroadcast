import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { programmeQueries, useProgrammeRepository } from '@/entities/programme';
import type { Programme } from '@/entities/programme';
import { RetireProgramme } from '@/features/retire-programme';
import { getErrorMessage, getProblemCode } from '@/shared/api';
import { useDraft, useReportUnsaved, useSaveKey } from '@/shared/lib/draft';
import { ConflictNotice, ErrorState, Notice, Page, SaveActions, Spinner } from '@/shared/ui';

import { dataOf, useSaveProgramme } from '../model/use-save-programme';

import { ProgrammeFields } from './programme-fields';

import styles from './programme-editor.module.css';

export interface ProgrammeEditorProps {
  readonly programmeId: string;
  /** The list of episodes, shown beside the fields. */
  readonly episodes: ReactNode;
  readonly onDeleted: () => void;
  readonly onUnsaved: (discard: (() => void) | null) => void;
}

const MESSAGES: Partial<Record<string, string>> = {
  programme_duration_locked:
    'The rules use this programme, so its length is fixed. Set the old length back to save the other edits, or remove the programme from the rules.',
  slug_taken: 'Another programme has this slug. Choose another one.',
};

const failureOf = (error: Error): string | null => {
  const code = getProblemCode(error) ?? '';
  return code === 'stale_version' ? null : (MESSAGES[code] ?? getErrorMessage(error));
};

function useProgrammeForm(programme: Programme) {
  const draft = useDraft(`draft:programme:${programme.id}`, dataOf(programme), programme.version);
  const save = useSaveProgramme(programme.id, draft);
  const conflict = draft.dirty && programme.version > draft.version;
  const valid = draft.values.title.trim() !== '' && draft.values.durationMinutes > 0;
  const savable = draft.dirty && valid && !conflict && !save.isPending;
  const discard = (): void => {
    save.reset();
    draft.discard();
  };
  const keep = (): void => {
    save.reset();
    draft.moveTo(dataOf(programme), programme.version);
  };
  const submit = (): void => {
    if (savable) {
      save.mutate(draft.values);
    }
  };
  return { draft, save, conflict, savable, discard, keep, submit };
}

function Loaded({
  programme,
  episodes,
  onDeleted,
  onUnsaved,
}: ProgrammeEditorProps & { readonly programme: Programme }): ReactNode {
  const { draft, save, conflict, savable, discard, keep, submit } = useProgrammeForm(programme);
  useSaveKey(submit);
  useReportUnsaved(draft.dirty, draft.discard, onUnsaved);
  const failure = save.error !== null && draft.dirty ? failureOf(save.error) : null;
  return (
    <Page
      title={programme.title}
      actions={
        <SaveActions
          dirty={draft.dirty}
          saving={save.isPending}
          disabled={!savable}
          onSave={submit}
          onDiscard={discard}
        />
      }
    >
      <div className={styles.root}>
        <div className={styles.main}>
          {conflict && <ConflictNotice onReload={discard} onKeep={keep} />}
          {draft.restored && (
            <Notice>Changes that were not saved last time are back. Save or discard them.</Notice>
          )}
          {failure !== null && <Notice tone="danger">{failure}</Notice>}
          <ProgrammeFields
            values={draft.values}
            onChange={(change) => {
              draft.change((values) => ({ ...values, ...change }));
            }}
          />
          <RetireProgramme
            programme={programme}
            onDeleted={() => {
              draft.discard();
              onDeleted();
            }}
          />
        </div>
        {episodes}
      </div>
    </Page>
  );
}

/** A programme: its fields, archiving and deletion, and its episodes. */
export function ProgrammeEditor(props: ProgrammeEditorProps): ReactNode {
  const programme = useQuery(programmeQueries.detail(useProgrammeRepository(), props.programmeId));
  if (programme.data !== undefined) {
    return <Loaded key={programme.data.id} {...props} programme={programme.data} />;
  }
  return (
    <Page title="Programme">
      {programme.isError ? (
        <ErrorState
          title="Could not load the programme"
          message={getErrorMessage(programme.error)}
          onRetry={() => {
            void programme.refetch();
          }}
        />
      ) : (
        <Spinner label="Loading the programme" />
      )}
    </Page>
  );
}
