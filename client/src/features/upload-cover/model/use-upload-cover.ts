import { useMutation } from '@tanstack/react-query';

import { useCoverRepository } from '@/entities/cover';

/** Uploads a picture and hands over the ID of the stored cover. */
export function useUploadCover(onUploaded: (coverId: string) => void) {
  const repository = useCoverRepository();
  return useMutation({
    mutationKey: ['upload-cover'],
    mutationFn: (file: File) => repository.upload(file),
    onSuccess: onUploaded,
  });
}
