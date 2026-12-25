/** Port for uploaded pictures. */
export interface CoverRepository {
  /** Stores a JPEG, PNG, or WebP picture and returns its ID. */
  upload(file: File): Promise<string>;
  /** Address of the small picture of a cover. */
  thumbnailUrl(coverId: string): string;
}
