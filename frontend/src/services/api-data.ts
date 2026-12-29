import type { ApiSuccess } from '@sipl/shared';
import { httpClient } from '@/services/http-client';

/** Takes the data out of the API envelope. */
export const data = <T,>(promise: Promise<{ data: ApiSuccess<T> }>) => promise.then((response) => response.data.data);

/** Fetches a protected file and saves it under its name. */
export async function saveFile(path: string, fileName: string): Promise<void> {
  const response = await httpClient.get<Blob>(path, { responseType: 'blob' });
  const url = URL.createObjectURL(response.data);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}
