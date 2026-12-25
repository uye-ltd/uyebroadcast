import { coversUpload } from '@/shared/api';
import type { ApiClient } from '@/shared/api';

import type { CoverRepository } from '../model/repository';

/** Cover repository backed by `/api/v1/covers`; `baseUrl` is the origin of the API. */
export function createHttpCoverRepository(client: ApiClient, baseUrl: string): CoverRepository {
  return {
    upload: async (file) => {
      const { data } = await coversUpload({
        client,
        throwOnError: true,
        body: { file },
        // The generated schema takes a binary field for a string and would refuse every file.
        requestValidator: () => Promise.resolve(),
      });
      return data.id;
    },
    thumbnailUrl: (coverId) => `${baseUrl}/api/v1/covers/${coverId}/thumbnail`,
  };
}
