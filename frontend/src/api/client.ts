import type {
  AuthConfig,
  AuthResponse,
  FileItem,
  FolderContents,
  FolderItem,
  FolderMemberItem,
  FolderSharingSummary,
  SharedFolderContents,
  SharedLinkPublicInfo,
  SharedWithMeItem,
  ShareLinkItem,
  SharePermission,
  SpaceColor,
  SpaceItem,
  TimelineResponse,
  TrashResponse,
  UnlockShareResponse,
  UserProfile,
} from '../types';
import { IS_DEMO_SANDBOX } from '../utils/env';
import { demoApi } from './demoSandbox';

const TOKEN_KEY = 'stockage_access_token';

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null): void {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(options.headers);
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (options.body && !(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(path, { ...options, headers });

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const data = await res.json();
      if (data?.message) message = data.message;
    } catch {
      // Ignore non-JSON error body
    }
    throw new Error(message);
  }

  if (res.status === 204) {
    return undefined as T;
  }
  return res.json() as Promise<T>;
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const httpApi = {
  // Auth
  authConfig(): Promise<AuthConfig> {
    return request('/api/auth/config');
  },

  register(email: string, username: string, password: string): Promise<AuthResponse> {
    return request('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ email, username, password }),
    });
  },

  login(email: string, password: string): Promise<AuthResponse> {
    return request('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
  },

  me(): Promise<UserProfile> {
    return request('/api/auth/me');
  },

  // Spaces
  listSpaces(): Promise<SpaceItem[]> {
    return request('/api/spaces');
  },

  createSpace(name: string, color: SpaceColor = 'indigo'): Promise<SpaceItem> {
    return request('/api/spaces', {
      method: 'POST',
      body: JSON.stringify({ name, color }),
    });
  },

  updateSpace(id: string, payload: { name?: string; color?: SpaceColor }): Promise<SpaceItem> {
    return request(`/api/spaces/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  deleteSpace(id: string): Promise<void> {
    return request(`/api/spaces/${id}`, { method: 'DELETE' });
  },

  // Folders
  getFolderContents(
    folderId: string | null,
    sortBy = 'createdAt',
    sortDir = 'desc',
    spaceId?: string | null
  ): Promise<FolderContents> {
    const params = new URLSearchParams({ sortBy, sortDir });
    if (!folderId && spaceId) {
      params.set('spaceId', spaceId);
    }
    const base = folderId ? `/api/folders/${folderId}` : '/api/folders/root';
    return request(`${base}?${params.toString()}`);
  },

  listAllFolders(spaceId?: string | null): Promise<FolderItem[]> {
    const qs = spaceId ? `?spaceId=${encodeURIComponent(spaceId)}` : '';
    return request(`/api/folders/all${qs}`);
  },

  createFolder(
    name: string,
    parentId: string | null,
    spaceId?: string | null
  ): Promise<FolderItem> {
    return request('/api/folders', {
      method: 'POST',
      body: JSON.stringify({ name, parentId, spaceId: spaceId ?? null }),
    });
  },

  updateFolder(
    id: string,
    payload: { name?: string; move?: boolean; parentId?: string | null; spaceId?: string | null }
  ): Promise<FolderItem> {
    return request(`/api/folders/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({
        name: payload.name ?? null,
        move: payload.move ?? false,
        parentId: payload.parentId ?? null,
        spaceId: payload.spaceId ?? null,
      }),
    });
  },

  deleteFolder(id: string): Promise<void> {
    return request(`/api/folders/${id}`, { method: 'DELETE' });
  },

  // Files
  uploadFiles(
    files: File[],
    folderId: string | null,
    onProgress?: (percent: number) => void,
    relativePaths?: string[],
    spaceId?: string | null
  ): Promise<FileItem[]> {
    const qs = new URLSearchParams();
    if (folderId) qs.set('folderId', folderId);
    if (spaceId) qs.set('spaceId', spaceId);
    const query = qs.toString();
    const url = query ? `/api/files/upload?${query}` : '/api/files/upload';
    return uploadWithProgress(url, files, {}, onProgress, relativePaths);
  },

  updateFile(
    id: string,
    payload: {
      name?: string;
      move?: boolean;
      folderId?: string | null;
      starred?: boolean;
      spaceId?: string | null;
    }
  ): Promise<FileItem> {
    return request(`/api/files/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({
        name: payload.name ?? null,
        move: payload.move ?? false,
        folderId: payload.folderId ?? null,
        starred: payload.starred ?? null,
        spaceId: payload.spaceId ?? null,
      }),
    });
  },

  deleteFile(id: string): Promise<void> {
    return request(`/api/files/${id}`, { method: 'DELETE' });
  },

  async downloadFile(file: FileItem): Promise<void> {
    const token = getStoredToken();
    const res = await fetch(`/api/files/${file.id}/download`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) throw new Error('Failed to download file');
    triggerBlobDownload(await res.blob(), file.originalName);
  },

  async fetchPreviewBlob(fileId: string): Promise<{ blob: Blob; contentType: string }> {
    const token = getStoredToken();
    const res = await fetch(`/api/files/${fileId}/preview`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) throw new Error('Could not load file preview');
    return {
      blob: await res.blob(),
      contentType: res.headers.get('Content-Type') || 'application/octet-stream',
    };
  },

  // Timeline, Search & Starred
  getTimeline(params: {
    granularity?: 'day' | 'month' | 'year';
    from?: string;
    to?: string;
    category?: string;
    q?: string;
  }): Promise<TimelineResponse> {
    const qs = new URLSearchParams();
    if (params.granularity) qs.set('granularity', params.granularity);
    if (params.from) qs.set('from', params.from);
    if (params.to) qs.set('to', params.to);
    if (params.category && params.category !== 'all') qs.set('category', params.category);
    if (params.q) qs.set('q', params.q);
    return request(`/api/items/timeline?${qs.toString()}`);
  },

  searchFiles(params: {
    spaceId?: string;
    q?: string;
    from?: string;
    to?: string;
    category?: string;
    sortBy?: string;
    sortDir?: string;
  }): Promise<FileItem[]> {
    const qs = new URLSearchParams();
    if (params.spaceId) qs.set('spaceId', params.spaceId);
    if (params.q) qs.set('q', params.q);
    if (params.from) qs.set('from', params.from);
    if (params.to) qs.set('to', params.to);
    if (params.category && params.category !== 'all') qs.set('category', params.category);
    if (params.sortBy) qs.set('sortBy', params.sortBy);
    if (params.sortDir) qs.set('sortDir', params.sortDir);
    return request(`/api/items/search?${qs.toString()}`);
  },

  getStarred(): Promise<FileItem[]> {
    return request('/api/items/starred');
  },

  // Trash
  getTrash(): Promise<TrashResponse> {
    return request('/api/trash');
  },

  restoreFile(id: string): Promise<void> {
    return request(`/api/trash/file/${id}/restore`, { method: 'POST' });
  },

  restoreFolder(id: string): Promise<void> {
    return request(`/api/trash/folder/${id}/restore`, { method: 'POST' });
  },

  purgeFile(id: string): Promise<void> {
    return request(`/api/trash/file/${id}`, { method: 'DELETE' });
  },

  purgeFolder(id: string): Promise<void> {
    return request(`/api/trash/folder/${id}`, { method: 'DELETE' });
  },

  emptyTrash(): Promise<void> {
    return request('/api/trash', { method: 'DELETE' });
  },

  // ---- Folder Sharing Management (Owner) ----

  getFolderShares(folderId: string): Promise<FolderSharingSummary> {
    return request(`/api/folders/${folderId}/shares`);
  },

  createShareLink(
    folderId: string,
    payload: {
      permission: SharePermission;
      password?: string;
      requireAuth: boolean;
      allowDownload: boolean;
      expiresInHours?: number | null;
      maxUses?: number | null;
      label?: string;
    }
  ): Promise<ShareLinkItem> {
    return request(`/api/folders/${folderId}/shares/links`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateShareLink(
    folderId: string,
    linkId: string,
    payload: {
      permission?: SharePermission;
      requireAuth?: boolean;
      allowDownload?: boolean;
      newPassword?: string;
      clearPassword?: boolean;
      expiresInHours?: number | null;
      clearExpiry?: boolean;
      revoked?: boolean;
      label?: string;
    }
  ): Promise<ShareLinkItem> {
    return request(`/api/folders/${folderId}/shares/links/${linkId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  deleteShareLink(folderId: string, linkId: string): Promise<void> {
    return request(`/api/folders/${folderId}/shares/links/${linkId}`, {
      method: 'DELETE',
    });
  },

  inviteFolderMember(
    folderId: string,
    email: string,
    permission: SharePermission
  ): Promise<FolderMemberItem> {
    return request(`/api/folders/${folderId}/shares/invite`, {
      method: 'POST',
      body: JSON.stringify({ email, permission }),
    });
  },

  updateFolderMember(
    folderId: string,
    memberId: string,
    permission: SharePermission
  ): Promise<FolderMemberItem> {
    return request(`/api/folders/${folderId}/shares/members/${memberId}`, {
      method: 'PATCH',
      body: JSON.stringify({ permission }),
    });
  },

  removeFolderMember(folderId: string, memberId: string): Promise<void> {
    return request(`/api/folders/${folderId}/shares/members/${memberId}`, {
      method: 'DELETE',
    });
  },

  // ---- Protected Link Access (/share/:token) ----

  getSharedLinkInfo(token: string): Promise<SharedLinkPublicInfo> {
    return request(`/api/shared/${encodeURIComponent(token)}/info`);
  },

  unlockSharedLink(token: string, password?: string): Promise<UnlockShareResponse> {
    return request(`/api/shared/${encodeURIComponent(token)}/unlock`, {
      method: 'POST',
      body: JSON.stringify({ password: password ?? '' }),
    });
  },

  getSharedLinkContents(
    token: string,
    shareJwt: string,
    subfolderId?: string | null
  ): Promise<SharedFolderContents> {
    const qs = subfolderId ? `?subfolderId=${encodeURIComponent(subfolderId)}` : '';
    return request(`/api/shared/${encodeURIComponent(token)}/contents${qs}`, {
      headers: { 'X-Share-Token': shareJwt },
    });
  },

  uploadToSharedLink(
    token: string,
    shareJwt: string,
    files: File[],
    subfolderId?: string | null,
    onProgress?: (percent: number) => void,
    relativePaths?: string[]
  ): Promise<FileItem[]> {
    const qs = subfolderId ? `?subfolderId=${encodeURIComponent(subfolderId)}` : '';
    return uploadWithProgress(
      `/api/shared/${encodeURIComponent(token)}/files/upload${qs}`,
      files,
      { 'X-Share-Token': shareJwt },
      onProgress,
      relativePaths
    );
  },

  createSubfolderOnSharedLink(
    token: string,
    shareJwt: string,
    name: string,
    parentId?: string | null
  ): Promise<FolderItem> {
    return request(`/api/shared/${encodeURIComponent(token)}/folders`, {
      method: 'POST',
      headers: { 'X-Share-Token': shareJwt },
      body: JSON.stringify({ name, parentId: parentId ?? null }),
    });
  },

  renameFileOnSharedLink(
    token: string,
    shareJwt: string,
    fileId: string,
    name: string
  ): Promise<FileItem> {
    return request(`/api/shared/${encodeURIComponent(token)}/files/${fileId}`, {
      method: 'PATCH',
      headers: { 'X-Share-Token': shareJwt },
      body: JSON.stringify({ name }),
    });
  },

  deleteFileOnSharedLink(token: string, shareJwt: string, fileId: string): Promise<void> {
    return request(`/api/shared/${encodeURIComponent(token)}/files/${fileId}`, {
      method: 'DELETE',
      headers: { 'X-Share-Token': shareJwt },
    });
  },

  deleteFolderOnSharedLink(token: string, shareJwt: string, folderId: string): Promise<void> {
    return request(`/api/shared/${encodeURIComponent(token)}/folders/${folderId}`, {
      method: 'DELETE',
      headers: { 'X-Share-Token': shareJwt },
    });
  },

  async downloadFromSharedLink(token: string, shareJwt: string, file: FileItem): Promise<void> {
    const authToken = getStoredToken();
    const headers: Record<string, string> = { 'X-Share-Token': shareJwt };
    if (authToken) headers['Authorization'] = `Bearer ${authToken}`;
    const res = await fetch(
      `/api/shared/${encodeURIComponent(token)}/files/${file.id}/download`,
      { headers }
    );
    if (!res.ok) {
      let msg = 'Download failed';
      try {
        const err = await res.json();
        if (err?.message) msg = err.message;
      } catch {
        // ignore
      }
      throw new Error(msg);
    }
    triggerBlobDownload(await res.blob(), file.originalName);
  },

  async fetchSharedPreviewBlob(
    token: string,
    shareJwt: string,
    fileId: string
  ): Promise<{ blob: Blob; contentType: string }> {
    const authToken = getStoredToken();
    const headers: Record<string, string> = { 'X-Share-Token': shareJwt };
    if (authToken) headers['Authorization'] = `Bearer ${authToken}`;
    const res = await fetch(
      `/api/shared/${encodeURIComponent(token)}/files/${fileId}/preview`,
      { headers }
    );
    if (!res.ok) throw new Error('Could not load file preview');
    return {
      blob: await res.blob(),
      contentType: res.headers.get('Content-Type') || 'application/octet-stream',
    };
  },

  // ---- Shared With Me (Invited Members) ----

  listSharedWithMe(): Promise<SharedWithMeItem[]> {
    return request('/api/shared-with-me');
  },

  getMemberSharedContents(
    rootFolderId: string,
    subfolderId?: string | null
  ): Promise<SharedFolderContents> {
    const qs = subfolderId ? `?subfolderId=${encodeURIComponent(subfolderId)}` : '';
    return request(`/api/shared-with-me/${rootFolderId}/contents${qs}`);
  },

  uploadToMemberFolder(
    rootFolderId: string,
    files: File[],
    subfolderId?: string | null,
    onProgress?: (percent: number) => void,
    relativePaths?: string[]
  ): Promise<FileItem[]> {
    const qs = subfolderId ? `?subfolderId=${encodeURIComponent(subfolderId)}` : '';
    return uploadWithProgress(
      `/api/shared-with-me/${rootFolderId}/files/upload${qs}`,
      files,
      {},
      onProgress,
      relativePaths
    );
  },

  createSubfolderInMemberFolder(
    rootFolderId: string,
    name: string,
    parentId?: string | null
  ): Promise<FolderItem> {
    return request(`/api/shared-with-me/${rootFolderId}/folders`, {
      method: 'POST',
      body: JSON.stringify({ name, parentId: parentId ?? null }),
    });
  },

  renameFileInMemberFolder(
    rootFolderId: string,
    fileId: string,
    name: string
  ): Promise<FileItem> {
    return request(`/api/shared-with-me/${rootFolderId}/files/${fileId}`, {
      method: 'PATCH',
      body: JSON.stringify({ name }),
    });
  },

  deleteFileInMemberFolder(rootFolderId: string, fileId: string): Promise<void> {
    return request(`/api/shared-with-me/${rootFolderId}/files/${fileId}`, {
      method: 'DELETE',
    });
  },

  deleteFolderInMemberFolder(rootFolderId: string, folderId: string): Promise<void> {
    return request(`/api/shared-with-me/${rootFolderId}/folders/${folderId}`, {
      method: 'DELETE',
    });
  },

  async downloadFromMemberFolder(rootFolderId: string, file: FileItem): Promise<void> {
    const authToken = getStoredToken();
    const res = await fetch(
      `/api/shared-with-me/${rootFolderId}/files/${file.id}/download`,
      { headers: authToken ? { Authorization: `Bearer ${authToken}` } : {} }
    );
    if (!res.ok) throw new Error('Download failed');
    triggerBlobDownload(await res.blob(), file.originalName);
  },

  async fetchMemberPreviewBlob(
    rootFolderId: string,
    fileId: string
  ): Promise<{ blob: Blob; contentType: string }> {
    const authToken = getStoredToken();
    const res = await fetch(
      `/api/shared-with-me/${rootFolderId}/files/${fileId}/preview`,
      { headers: authToken ? { Authorization: `Bearer ${authToken}` } : {} }
    );
    if (!res.ok) throw new Error('Could not load file preview');
    return {
      blob: await res.blob(),
      contentType: res.headers.get('Content-Type') || 'application/octet-stream',
    };
  },
};

function uploadWithProgress(
  url: string,
  files: File[],
  extraHeaders: Record<string, string>,
  onProgress?: (percent: number) => void,
  relativePaths?: string[]
): Promise<FileItem[]> {
  return new Promise((resolve, reject) => {
    const formData = new FormData();
    files.forEach((f, idx) => {
      formData.append('files', f);
      if (relativePaths && relativePaths[idx]) {
        formData.append('relativePaths', relativePaths[idx]);
      }
    });

    const xhr = new XMLHttpRequest();
    xhr.open('POST', url);

    const token = getStoredToken();
    if (token) {
      xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    }
    Object.entries(extraHeaders).forEach(([k, v]) => xhr.setRequestHeader(k, v));

    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable && onProgress) {
        onProgress(Math.round((evt.loaded / evt.total) * 100));
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          resolve(JSON.parse(xhr.responseText) as FileItem[]);
        } catch {
          reject(new Error('Invalid upload response'));
        }
      } else {
        try {
          const err = JSON.parse(xhr.responseText);
          reject(new Error(err?.message || `Upload failed (${xhr.status})`));
        } catch {
          reject(new Error(`Upload failed (${xhr.status})`));
        }
      }
    };

    xhr.onerror = () => reject(new Error('Network error during file upload'));
    xhr.send(formData);
  });
}

export const api: typeof httpApi = IS_DEMO_SANDBOX ? demoApi : httpApi;

