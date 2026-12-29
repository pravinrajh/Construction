import { DeleteOutlined, DownloadOutlined, UploadOutlined } from '@ant-design/icons';
import { DOCUMENT_CATEGORY_LABELS, documentPaths, type DocumentEntity, type RecordDocuments, type RecordDocumentView } from '@sipl/shared';
import { Alert, Button, Card, Modal, Select, Upload, message } from 'antd';
import { useCallback, useEffect, useState } from 'react';
import { readApiError } from '@/modules/auth/services/auth-api';
import { deleteDocument, fetchDocuments, uploadDocument } from '@/modules/documents/services/documents-api';
import { formatDateTime } from '@/modules/leads/format';
import { saveFile } from '@/services/api-data';

const size = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);

/** Files kept with an employee, GRN or invoice. */
export function DocumentsCard({ entity, entityId, title = 'Documents' }: { entity: DocumentEntity; entityId: string; title?: string }) {
  const [documents, setDocuments] = useState<RecordDocuments | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [category, setCategory] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const load = useCallback(
    () =>
      fetchDocuments(entity, entityId)
        .then((next) => {
          setDocuments(next);
          setError(null);
        })
        .catch((reason: unknown) => setError(readApiError(reason, 'Unable to load documents.'))),
    [entity, entityId],
  );
  useEffect(() => void load(), [load]);

  const add = async (file: File) => {
    setBusy(true);
    try {
      await uploadDocument(entity, entityId, category ?? documents!.categories[0]!, file);
      await load();
      void message.success(`${file.name} added.`);
    } catch (reason) {
      void message.error(readApiError(reason, 'Unable to upload this file.'));
    } finally {
      setBusy(false);
    }
  };
  const remove = (item: RecordDocumentView) =>
    Modal.confirm({
      title: `Delete ${item.fileName}?`,
      content: 'The file cannot be brought back.',
      okText: 'Delete',
      okButtonProps: { danger: true },
      onOk: () => deleteDocument(item.id).then(load).catch((reason: unknown) => void message.error(readApiError(reason, 'Unable to delete.'))),
    });

  return (
    <Card title={title}>
      {error ? <Alert type="error" showIcon title={error} /> : null}
      {documents?.can.upload ? (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <Select
            className="min-w-48"
            aria-label="Document type"
            value={category ?? documents.categories[0]}
            onChange={setCategory}
            options={documents.categories.map((value) => ({ value, label: DOCUMENT_CATEGORY_LABELS[value] ?? value }))}
          />
          <Upload
            showUploadList={false}
            accept=".pdf,.jpg,.jpeg,.png,.doc,.docx,.xls,.xlsx"
            beforeUpload={(file) => {
              void add(file);
              return false;
            }}
          >
            <Button icon={<UploadOutlined />} loading={busy}>
              Add file
            </Button>
          </Upload>
        </div>
      ) : null}
      {documents && documents.documents.length === 0 ? <span className="lead-empty">No documents yet.</span> : null}
      <ul className="ws-list">
        {documents?.documents.map((item) => (
          <li key={item.id}>
            <span className="ws-list-text">
              <strong>{DOCUMENT_CATEGORY_LABELS[item.category] ?? item.category}</strong>
              <span className="break-all">
                {item.fileName} · {size(item.sizeBytes)}
              </span>
              <small>
                {item.uploadedBy.name}, {formatDateTime(item.createdAt)}
              </small>
            </span>
            <span className="ws-list-side">
              <Button
                size="small"
                icon={<DownloadOutlined />}
                aria-label={`Download ${item.fileName}`}
                onClick={() => void saveFile(documentPaths.file(item.id), item.fileName).catch((reason: unknown) => void message.error(readApiError(reason, 'Unable to download.')))}
              />
              {documents.can.remove ? <Button size="small" danger icon={<DeleteOutlined />} aria-label={`Delete ${item.fileName}`} onClick={() => remove(item)} /> : null}
            </span>
          </li>
        ))}
      </ul>
    </Card>
  );
}
