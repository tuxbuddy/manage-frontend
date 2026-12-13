// ==================== 物料 ====================
//
// issue #1 从 api.ts 拆出：物料列表/删除与直传、分片上传（begin/put/complete/abort）。
import { http, del, get, post } from './client';
import type { PageData } from './types';

export interface Artifact {
  id: number;
  name: string;
  filename: string;
  md5: string;
  sha256: string;
  size: number;
  content_type: string;
  created_by: number;
  created_name: string;
  created_at: number;
}

export interface ArtifactUpload {
  id: number;
  name: string;
  filename: string;
  size: number;
  chunk_size: number;
  total_chunks: number;
  status: string;
  created_at: number;
  updated_at: number;
}

export const artifactApi = {
  list: (params: { page?: number; page_size?: number; keyword?: string }) =>
    get<PageData<Artifact>>('/api/v1/artifacts', params as Record<string, unknown>),
  upload: (file: File, name?: string) => {
    const form = new FormData();
    form.append('file', file);
    if (name) form.append('name', name);
    return http.post('/api/v1/artifacts', form, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }) as unknown as Promise<{ artifact: Artifact }>;
  },
  remove: (id: number) => del<{ ok: boolean }>(`/api/v1/artifacts/${id}`),
  downloadUrl: (id: number) => `/api/v1/artifacts/${id}/download`,
  beginUpload: (data: { name?: string; filename: string; size: number; chunk_size?: number }) =>
    post<{ upload: ArtifactUpload }>('/api/v1/artifacts/uploads', data),
  putChunk: (uploadId: number, index: number, data: Blob) =>
    http.put(`/api/v1/artifacts/uploads/${uploadId}/chunks/${index}`, data, {
      headers: { 'Content-Type': 'application/octet-stream' },
    }) as unknown as Promise<{ upload: ArtifactUpload }>,
  completeUpload: (uploadId: number, name?: string) =>
    post<{ artifact: Artifact }>(`/api/v1/artifacts/uploads/${uploadId}/complete`, { name }),
  abortUpload: (uploadId: number) => del<{ ok: boolean }>(`/api/v1/artifacts/uploads/${uploadId}`),
};
