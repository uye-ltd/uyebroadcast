import { useMutation, useQueryClient } from '@tanstack/react-query';

import { useSessionRepository } from '@/entities/session';

/** Ends the session and forgets everything loaded with it, so the application asks to sign in. */
export function useSignOut() {
  const repository = useSessionRepository();
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: ['sign-out'],
    mutationFn: () => repository.signOut(),
    onSuccess: () => queryClient.resetQueries(),
  });
}
