/**
 * Pictures a person attaches to a manual step. They are far bigger than text, so they are kept
 * beside the workspace: in the browser's own database on the public site, in the project's folder
 * in the local app. Behind an interface, like the rest of the storage.
 */
export interface PictureStore {
  put(id: string, dataUrl: string): Promise<void>;
  get(id: string): Promise<string | null>;
  remove(ids: readonly string[]): Promise<void>;
}

/** Only real pictures, as data. A drawing in markup (SVG) can carry code, so it is not one of them. */
const PICTURE = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/;
export const PICTURE_MAX = 1_500_000;

export const isPicture = (value: unknown): value is string => typeof value === 'string' && value.length <= PICTURE_MAX && PICTURE.test(value);
export const isPictureId = (value: unknown): value is string => typeof value === 'string' && /^[a-z0-9][a-z0-9-]{0,59}$/.test(value);
