import { documentPaths, type DocumentEntity, type RecordDocuments } from '@sipl/shared';
import { data } from '@/services/api-data';
import { httpClient } from '@/services/http-client';

export const fetchDocuments = (entity: DocumentEntity, id: string) => data<RecordDocuments>(httpClient.get(documentPaths.list(entity, id)));
export const deleteDocument = (id: string) => httpClient.delete(documentPaths.file(id));
export function uploadDocument(entity: DocumentEntity, id: string, category: string, file: File) {
  const body = new FormData();
  body.append('category', category);
  body.append('file', file);
  return data<RecordDocuments>(httpClient.post(documentPaths.list(entity, id), body, { headers: { 'Content-Type': 'multipart/form-data' } }));
}
