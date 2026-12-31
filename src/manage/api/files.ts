// ==================== 主机文件管理（只读） ====================
//
// 对接 manage-service internal/transport/http/parity/file.go：
//   POST /api/v1/files/requests            创建只读请求（list / stat / read / download）
//   GET  /api/v1/files/requests/:id        查询请求状态与结果（或下载分块元信息）
//   GET  /api/v1/files/requests/:id/content 下载已完成文件（附件流）
//
// 节点必须开启 enable_file_manager 且在线；路径解析与拒绝清单在 manage-agent 执行。
import { get, post } from './client';

export type FileOp = 'list' | 'stat' | 'read' | 'download';

export type FileRequestStatus =
  | 'pending'
  | 'running'
  | 'done'
  | 'failed'
  | 'denied'
  | 'expired';

export type FileEntryType = 'dir' | 'file' | 'symlink' | 'other';

export interface FileEntry {
  name: string;
  type: FileEntryType;
  size: number;
  mode: string;
  uid: number;
  gid: number;
  mtime: string;
  symlink_target?: string;
}

export interface FileListResult {
  path: string;
  entries: FileEntry[] | null;
  truncated: boolean;
}

export interface FileStatResult extends FileEntry {
  path: string;
}

export interface FileReadResult {
  path: string;
  size: number;
  offset: number;
  encoding: 'utf-8' | 'binary' | string;
  content: string;
  truncated: boolean;
}

export interface FileDownloadInfo {
  chunk_count: number;
  total_size: number;
  sha256: string;
}

export interface FileRequest {
  id: number;
  agent_id: number;
  op: FileOp;
  path: string;
  status: FileRequestStatus;
  error_code?: string;
  error?: string;
  created_at: string;
  updated_at: string;
}

export interface FileRequestResult {
  request: FileRequest;
  result?: unknown;
  download?: FileDownloadInfo;
}

export interface FileCreateInput {
  agent_id: number;
  op: FileOp;
  path: string;
  args?: Record<string, unknown>;
}

export const filesApi = {
  createRequest: (input: FileCreateInput) =>
    post<{ request: FileRequest }>('/api/v1/files/requests', input),
  getRequest: (requestId: number) =>
    get<FileRequestResult>(`/api/v1/files/requests/${requestId}`),
  contentUrl: (requestId: number) => `/api/v1/files/requests/${requestId}/content`,
};
