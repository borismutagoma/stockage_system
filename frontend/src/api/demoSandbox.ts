import type {
  AuthConfig,
  AuthResponse,
  BreadcrumbItem,
  FileCategory,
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

const STATE_KEY = 'myspace_demo_state_v1';
const TOKEN_KEY = 'stockage_access_token';
const IDB_NAME = 'myspace_demo_blobs_v1';
const IDB_STORE = 'blobs';
const DEFAULT_QUOTA = 5 * 1024 * 1024 * 1024; // 5 GB

interface DemoUser extends UserProfile {
  password: string;
}

interface DemoSpace {
  id: string;
  ownerId: string;
  name: string;
  color: SpaceColor;
  defaultSpace: boolean;
  createdAt: string;
}

interface DemoFolder extends FolderItem {
  ownerId: string;
}

interface DemoFile extends FileItem {
  ownerId: string;
}

interface DemoShareLink extends ShareLinkItem {
  ownerId: string;
  password: string | null;
}

interface DemoMember {
  id: string;
  folderId: string;
  ownerId: string;
  userId: string;
  permission: SharePermission;
  createdAt: string;
}

interface DemoState {
  seeded: boolean;
  users: DemoUser[];
  spaces: DemoSpace[];
  folders: DemoFolder[];
  files: DemoFile[];
  shareLinks: DemoShareLink[];
  members: DemoMember[];
}

// In-memory fallback if IndexedDB is blocked in private mode
const memoryBlobs = new Map<string, Blob>();

function openBlobDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function putBlob(id: string, blob: Blob): Promise<void> {
  memoryBlobs.set(id, blob);
  const db = await openBlobDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(blob, id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function getBlob(id: string): Promise<Blob | null> {
  if (memoryBlobs.has(id)) return memoryBlobs.get(id)!;
  const db = await openBlobDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(id);
      req.onsuccess = () => {
        const result = req.result instanceof Blob ? req.result : null;
        if (result) memoryBlobs.set(id, result);
        resolve(result);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function deleteBlob(id: string): Promise<void> {
  memoryBlobs.delete(id);
  const db = await openBlobDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function clearAllBlobs(): Promise<void> {
  memoryBlobs.clear();
  const db = await openBlobDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

function uid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function randomToken(): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  let out = '';
  for (let i = 0; i < 24; i++) {
    out += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return out;
}

function classifyMime(mimeType: string, filename: string): FileCategory {
  const m = (mimeType || '').toLowerCase();
  const n = (filename || '').toLowerCase();
  if (m.startsWith('image/')) return 'image';
  if (m.startsWith('video/')) return 'video';
  if (m.startsWith('audio/')) return 'audio';
  if (
    m === 'application/pdf' ||
    m.startsWith('text/') ||
    m.includes('word') ||
    m.includes('document') ||
    m.includes('spreadsheet') ||
    m.includes('excel') ||
    m.includes('presentation') ||
    m.includes('powerpoint') ||
    m === 'application/json' ||
    m === 'application/xml' ||
    n.endsWith('.md') ||
    n.endsWith('.csv') ||
    n.endsWith('.txt') ||
    n.endsWith('.pdf')
  ) {
    return 'document';
  }
  if (
    m.includes('zip') ||
    m.includes('tar') ||
    m.includes('rar') ||
    m.includes('7z') ||
    n.endsWith('.zip') ||
    n.endsWith('.rar') ||
    n.endsWith('.7z')
  ) {
    return 'archive';
  }
  return 'other';
}

function buildSamplePdfBlob(title: string, line1: string, line2: string): Blob {
  const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
  const stream =
    `BT\n/F1 20 Tf 56 720 Td (${esc(title)}) Tj\n` +
    `/F1 12 Tf 0 -32 Td (${esc(line1)}) Tj\n` +
    `0 -22 Td (${esc(line2)}) Tj\nET\n`;

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [];
  offsets.push(pdf.length);
  pdf += '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n';
  offsets.push(pdf.length);
  pdf += '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n';
  offsets.push(pdf.length);
  pdf +=
    '3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj\n';
  offsets.push(pdf.length);
  pdf += `4 0 obj << /Length ${stream.length} >> stream\n${stream}endstream endobj\n`;
  offsets.push(pdf.length);
  pdf += '5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n';

  const xrefPos = pdf.length;
  pdf += 'xref\n0 6\n0000000000 65535 f \n';
  for (const off of offsets) {
    pdf += `${String(off).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer << /Size 6 /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;

  return new Blob([pdf], { type: 'application/pdf' });
}

async function buildSamplePngBlob(): Promise<Blob> {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 640;
    canvas.height = 360;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const grad = ctx.createLinearGradient(0, 0, 640, 360);
      grad.addColorStop(0, '#4f46e5');
      grad.addColorStop(1, '#0f172a');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 640, 360);

      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.beginPath();
      ctx.arc(540, 60, 140, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(40, 310, 120, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 36px Inter, sans-serif';
      ctx.fillText('My Space', 54, 158);

      ctx.fillStyle = '#c7d2fe';
      ctx.font = '18px Inter, sans-serif';
      ctx.fillText('Interactive Browser Demo • Spaces • Protected Sharing', 54, 200);

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/png')
      );
      if (blob) return blob;
    }
  } catch {
    // Fallback below
  }
  return new Blob([], { type: 'image/png' });
}

function loadRawState(): DemoState | null {
  try {
    const raw = localStorage.getItem(STATE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as DemoState;
  } catch {
    return null;
  }
}

function saveState(state: DemoState): void {
  localStorage.setItem(STATE_KEY, JSON.stringify(state));
}

let seedPromise: Promise<DemoState> | null = null;

async function ensureState(): Promise<DemoState> {
  const existing = loadRawState();
  if (existing && existing.seeded) {
    return existing;
  }
  if (seedPromise) return seedPromise;

  seedPromise = (async () => {
    const now = new Date().toISOString();
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

    const alexId = uid();
    const samId = uid();

    const homeSpaceId = uid();
    const workSpaceId = uid();
    const schoolSpaceId = uid();
    const samHomeSpaceId = uid();

    const personalFolderId = uid();
    const clientFolderId = uid();
    const semFolderId = uid();
    const mathFolderId = uid();

    const welcomePdfBlob = buildSamplePdfBlob(
      'Welcome to My Space',
      'This is a live sample PDF inside your Home space.',
      'Try switching Spaces, importing a whole folder, or sharing a folder with a password!'
    );
    const previewPngBlob = await buildSamplePngBlob();
    const roadmapBlob = new Blob(
      [
        '# Q4 Launch Roadmap\n\n## Highlights\n- [x] Multi-user authentication & isolation\n- [x] Multiple Spaces (Home, Work, School)\n- [x] Whole-folder import preserving nested structure\n- [x] Password-protected folder share links (Viewer / Contributor / Editor)\n- [x] Light & Dark mode\n',
      ],
      { type: 'text/markdown' }
    );
    const configBlob = new Blob(
      [
        JSON.stringify(
          {
            app: 'My Space',
            mode: 'interactive-browser-demo',
            storage: 'IndexedDB + localStorage',
            features: ['spaces', 'protected-sharing', 'folder-import', 'dark-mode'],
          },
          null,
          2
        ),
      ],
      { type: 'application/json' }
    );
    const algebraPdfBlob = buildSamplePdfBlob(
      'Linear Algebra - Week 1',
      'Vectors, Matrices, and Eigenvalues.',
      'Organized inside School -> Semester 1 -> Math.'
    );

    const f1Id = uid();
    const f2Id = uid();
    const f3Id = uid();
    const f4Id = uid();
    const f5Id = uid();

    await Promise.all([
      putBlob(f1Id, welcomePdfBlob),
      putBlob(f2Id, previewPngBlob),
      putBlob(f3Id, roadmapBlob),
      putBlob(f4Id, configBlob),
      putBlob(f5Id, algebraPdfBlob),
    ]);

    const alexUsed =
      welcomePdfBlob.size +
      previewPngBlob.size +
      roadmapBlob.size +
      configBlob.size +
      algebraPdfBlob.size;

    const state: DemoState = {
      seeded: true,
      users: [
        {
          id: alexId,
          email: 'alex@myspace.demo',
          username: 'Alex Rivera',
          password: 'demo1234',
          storageQuotaBytes: DEFAULT_QUOTA,
          storageUsedBytes: alexUsed,
          createdAt: yesterday,
        },
        {
          id: samId,
          email: 'sam@myspace.demo',
          username: 'Sam Chen',
          password: 'demo1234',
          storageQuotaBytes: DEFAULT_QUOTA,
          storageUsedBytes: 0,
          createdAt: yesterday,
        },
      ],
      spaces: [
        { id: homeSpaceId, ownerId: alexId, name: 'Home', color: 'indigo', defaultSpace: true, createdAt: yesterday },
        { id: workSpaceId, ownerId: alexId, name: 'Work', color: 'emerald', defaultSpace: false, createdAt: yesterday },
        { id: schoolSpaceId, ownerId: alexId, name: 'School', color: 'amber', defaultSpace: false, createdAt: yesterday },
        { id: samHomeSpaceId, ownerId: samId, name: 'Home', color: 'indigo', defaultSpace: true, createdAt: yesterday },
      ],
      folders: [
        { id: personalFolderId, ownerId: alexId, spaceId: homeSpaceId, parentId: null, name: 'Personal Docs', createdAt: yesterday, updatedAt: yesterday, deletedAt: null },
        { id: clientFolderId, ownerId: alexId, spaceId: workSpaceId, parentId: null, name: 'Client Proposal', createdAt: yesterday, updatedAt: now, deletedAt: null },
        { id: semFolderId, ownerId: alexId, spaceId: schoolSpaceId, parentId: null, name: 'Semester 1', createdAt: yesterday, updatedAt: yesterday, deletedAt: null },
        { id: mathFolderId, ownerId: alexId, spaceId: schoolSpaceId, parentId: semFolderId, name: 'Math', createdAt: yesterday, updatedAt: yesterday, deletedAt: null },
      ],
      files: [
        {
          id: f1Id,
          ownerId: alexId,
          spaceId: homeSpaceId,
          folderId: null,
          originalName: 'Welcome-to-My-Space.pdf',
          mimeType: 'application/pdf',
          category: 'document',
          sizeBytes: welcomePdfBlob.size,
          sha256Checksum: 'd4e5f6a7b8c90123',
          starred: true,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        },
        {
          id: f2Id,
          ownerId: alexId,
          spaceId: homeSpaceId,
          folderId: null,
          originalName: 'My-Space-Preview.png',
          mimeType: 'image/png',
          category: 'image',
          sizeBytes: previewPngBlob.size,
          sha256Checksum: 'a1b2c3d4e5f60987',
          starred: false,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        },
        {
          id: f3Id,
          ownerId: alexId,
          spaceId: workSpaceId,
          folderId: clientFolderId,
          originalName: 'Project-Roadmap.md',
          mimeType: 'text/markdown',
          category: 'document',
          sizeBytes: roadmapBlob.size,
          sha256Checksum: '9876543210abcdef',
          starred: true,
          createdAt: yesterday,
          updatedAt: now,
          deletedAt: null,
        },
        {
          id: f4Id,
          ownerId: alexId,
          spaceId: workSpaceId,
          folderId: clientFolderId,
          originalName: 'workspace-config.json',
          mimeType: 'application/json',
          category: 'document',
          sizeBytes: configBlob.size,
          sha256Checksum: '1234567890fedcba',
          starred: false,
          createdAt: yesterday,
          updatedAt: yesterday,
          deletedAt: null,
        },
        {
          id: f5Id,
          ownerId: alexId,
          spaceId: schoolSpaceId,
          folderId: mathFolderId,
          originalName: 'Linear-Algebra-Notes.pdf',
          mimeType: 'application/pdf',
          category: 'document',
          sizeBytes: algebraPdfBlob.size,
          sha256Checksum: 'abcdef1234567890',
          starred: false,
          createdAt: yesterday,
          updatedAt: yesterday,
          deletedAt: null,
        },
      ],
      shareLinks: [
        {
          id: uid(),
          folderId: clientFolderId,
          ownerId: alexId,
          token: 'demo-client-proposal',
          label: 'Demo Protected Link (password: demo1234)',
          permission: 'VIEW',
          password: 'demo1234',
          passwordProtected: true,
          requireAuth: false,
          allowDownload: true,
          expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
          maxUses: null,
          useCount: 0,
          revoked: false,
          expired: false,
          createdAt: yesterday,
        },
      ],
      members: [
        {
          id: uid(),
          folderId: clientFolderId,
          ownerId: alexId,
          userId: samId,
          permission: 'EDIT',
          createdAt: yesterday,
        },
      ],
    };

    saveState(state);
    seedPromise = null;
    return state;
  })();

  return seedPromise;
}

export async function resetDemoSandbox(): Promise<void> {
  localStorage.removeItem(STATE_KEY);
  localStorage.removeItem(TOKEN_KEY);
  await clearAllBlobs();
  await ensureState();
}

function toProfile(u: DemoUser): UserProfile {
  return {
    id: u.id,
    email: u.email,
    username: u.username,
    storageQuotaBytes: u.storageQuotaBytes,
    storageUsedBytes: u.storageUsedBytes,
    createdAt: u.createdAt,
  };
}

function getCurrentUser(state: DemoState, required = true): DemoUser | null {
  const token = localStorage.getItem(TOKEN_KEY);
  if (!token || !token.startsWith('demo-jwt:')) {
    if (required) throw new Error('Authentication required');
    return null;
  }
  const userId = token.slice('demo-jwt:'.length);
  const user = state.users.find((u) => u.id === userId) ?? null;
  if (!user && required) throw new Error('Session expired');
  return user;
}

function getDefaultSpace(state: DemoState, ownerId: string): DemoSpace {
  let home = state.spaces.find((s) => s.ownerId === ownerId && s.defaultSpace);
  if (!home) {
    home = {
      id: uid(),
      ownerId,
      name: 'Home',
      color: 'indigo',
      defaultSpace: true,
      createdAt: new Date().toISOString(),
    };
    state.spaces.push(home);
    saveState(state);
  }
  return home;
}

function toSpaceDto(state: DemoState, s: DemoSpace): SpaceItem {
  const files = state.files.filter(
    (f) => f.ownerId === s.ownerId && f.spaceId === s.id && !f.deletedAt
  );
  return {
    id: s.id,
    name: s.name,
    color: s.color,
    defaultSpace: s.defaultSpace,
    fileCount: files.length,
    totalSizeBytes: files.reduce((acc, f) => acc + f.sizeBytes, 0),
    createdAt: s.createdAt,
  };
}

function buildBreadcrumbs(state: DemoState, ownerId: string, folder: DemoFolder, stopAtId?: string): BreadcrumbItem[] {
  const trail: BreadcrumbItem[] = [];
  let cursor: DemoFolder | undefined = folder;
  let guard = 0;
  while (cursor && guard++ < 100) {
    trail.unshift({ id: cursor.id, name: cursor.name });
    if (stopAtId && cursor.id === stopAtId) break;
    const pid: string | null = cursor.parentId;
    cursor = pid
      ? state.folders.find((f) => f.id === pid && f.ownerId === ownerId && !f.deletedAt)
      : undefined;
  }
  return trail;
}

function sortFolders(list: DemoFolder[], sortBy: string, sortDir: string): DemoFolder[] {
  const dir = sortDir === 'asc' ? 1 : -1;
  return [...list].sort((a, b) => {
    if (sortBy === 'name') return a.name.localeCompare(b.name) * dir;
    return a.createdAt.localeCompare(b.createdAt) * dir;
  });
}

function sortFiles(list: DemoFile[], sortBy: string, sortDir: string): DemoFile[] {
  const dir = sortDir === 'asc' ? 1 : -1;
  return [...list].sort((a, b) => {
    if (sortBy === 'name') return a.originalName.localeCompare(b.originalName) * dir;
    if (sortBy === 'size') return (a.sizeBytes - b.sizeBytes) * dir;
    return a.createdAt.localeCompare(b.createdAt) * dir;
  });
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function isLinkExpired(link: DemoShareLink): boolean {
  return Boolean(link.expiresAt && new Date(link.expiresAt).getTime() < Date.now());
}

function toShareLinkDto(l: DemoShareLink): ShareLinkItem {
  return {
    id: l.id,
    folderId: l.folderId,
    token: l.token,
    label: l.label,
    permission: l.permission,
    passwordProtected: Boolean(l.password),
    requireAuth: l.requireAuth,
    allowDownload: l.allowDownload,
    expiresAt: l.expiresAt,
    maxUses: l.maxUses,
    useCount: l.useCount,
    revoked: l.revoked,
    expired: isLinkExpired(l),
    createdAt: l.createdAt,
  };
}

function resolveSubtreeFolder(
  state: DemoState,
  ownerId: string,
  rootFolderId: string,
  candidateId?: string | null
): DemoFolder {
  if (!candidateId || candidateId === rootFolderId) {
    const root = state.folders.find(
      (f) => f.id === rootFolderId && f.ownerId === ownerId && !f.deletedAt
    );
    if (!root) throw new Error('Shared folder is no longer available');
    return root;
  }
  const target = state.folders.find(
    (f) => f.id === candidateId && f.ownerId === ownerId && !f.deletedAt
  );
  if (!target) throw new Error('Folder not found');
  let cursor: DemoFolder | undefined = target;
  let guard = 0;
  while (cursor && guard++ < 100) {
    if (cursor.id === rootFolderId) return target;
    cursor = cursor.parentId
      ? state.folders.find((f) => f.id === cursor!.parentId && f.ownerId === ownerId && !f.deletedAt)
      : undefined;
  }
  throw new Error('Access denied outside shared folder');
}

async function performUpload(
  state: DemoState,
  owner: DemoUser,
  spaceId: string,
  baseFolderId: string | null,
  files: File[],
  relativePaths?: string[],
  onProgress?: (pct: number) => void
): Promise<FileItem[]> {
  const incomingSize = files.reduce((acc, f) => acc + f.size, 0);
  if (owner.storageUsedBytes + incomingSize > owner.storageQuotaBytes) {
    throw new Error('Storage quota exceeded');
  }

  const created: FileItem[] = [];
  const now = new Date().toISOString();

  for (let i = 0; i < files.length; i++) {
    const f = files[i];
    const rel = relativePaths && relativePaths[i] ? relativePaths[i] : f.name;
    const normalized = rel.replace(/\\/g, '/').replace(/^\/+/, '');
    const parts = normalized.split('/').filter((p) => p && p !== '.' && p !== '..');
    const fileName = parts.pop() || f.name || 'untitled';

    let targetFolderId = baseFolderId;
    for (const seg of parts) {
      let existing = state.folders.find(
        (fld) =>
          fld.ownerId === owner.id &&
          fld.spaceId === spaceId &&
          fld.parentId === targetFolderId &&
          !fld.deletedAt &&
          fld.name.toLowerCase() === seg.toLowerCase()
      );
      if (!existing) {
        existing = {
          id: uid(),
          ownerId: owner.id,
          spaceId,
          parentId: targetFolderId,
          name: seg,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        };
        state.folders.push(existing);
      }
      targetFolderId = existing.id;
    }

    const fileId = uid();
    await putBlob(fileId, f);

    const item: DemoFile = {
      id: fileId,
      ownerId: owner.id,
      spaceId,
      folderId: targetFolderId,
      originalName: fileName,
      mimeType: f.type || 'application/octet-stream',
      category: classifyMime(f.type || '', fileName),
      sizeBytes: f.size,
      sha256Checksum: fileId.replace(/-/g, '').slice(0, 16),
      starred: false,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    };
    state.files.push(item);
    owner.storageUsedBytes += f.size;
    created.push(item);

    if (onProgress) {
      onProgress(Math.round(((i + 1) / files.length) * 100));
    }
  }

  saveState(state);
  return created;
}

function resolveShareLinkFromJwt(state: DemoState, token: string, shareJwt: string): DemoShareLink {
  if (!shareJwt || !shareJwt.startsWith('demo-share:')) {
    throw new Error('Share session required. Unlock this link first.');
  }
  const linkId = shareJwt.slice('demo-share:'.length);
  const link = state.shareLinks.find((l) => l.id === linkId && l.token === token);
  if (!link) throw new Error('Share link no longer exists');
  if (link.revoked) throw new Error('This share link has been revoked');
  if (isLinkExpired(link)) throw new Error('This share link has expired');
  if (link.requireAuth && !getCurrentUser(state, false)) {
    throw new Error('Sign in to My Space to access this shared folder');
  }
  return link;
}

export const demoApi = {
  async authConfig(): Promise<AuthConfig> {
    await ensureState();
    return {
      demoMode: true,
      demoAccounts: [
        { label: 'Alex (Owner)', email: 'alex@myspace.demo', password: 'demo1234' },
        { label: 'Sam (Teammate)', email: 'sam@myspace.demo', password: 'demo1234' },
      ],
    };
  },

  async register(email: string, username: string, password: string): Promise<AuthResponse> {
    const state = await ensureState();
    const norm = email.trim().toLowerCase();
    if (state.users.some((u) => u.email.toLowerCase() === norm)) {
      throw new Error('An account with this email already exists');
    }
    const now = new Date().toISOString();
    const user: DemoUser = {
      id: uid(),
      email: norm,
      username: username.trim(),
      password,
      storageQuotaBytes: DEFAULT_QUOTA,
      storageUsedBytes: 0,
      createdAt: now,
    };
    state.users.push(user);
    state.spaces.push({
      id: uid(),
      ownerId: user.id,
      name: 'Home',
      color: 'indigo',
      defaultSpace: true,
      createdAt: now,
    });
    saveState(state);
    return {
      accessToken: `demo-jwt:${user.id}`,
      tokenType: 'Bearer',
      user: toProfile(user),
    };
  },

  async login(email: string, password: string): Promise<AuthResponse> {
    const state = await ensureState();
    const norm = email.trim().toLowerCase();
    const user = state.users.find((u) => u.email.toLowerCase() === norm);
    if (!user || user.password !== password) {
      throw new Error('Invalid email or password');
    }
    getDefaultSpace(state, user.id);
    return {
      accessToken: `demo-jwt:${user.id}`,
      tokenType: 'Bearer',
      user: toProfile(user),
    };
  },

  async me(): Promise<UserProfile> {
    const state = await ensureState();
    const user = getCurrentUser(state, true)!;
    return toProfile(user);
  },

  // Spaces
  async listSpaces(): Promise<SpaceItem[]> {
    const state = await ensureState();
    const user = getCurrentUser(state, true)!;
    getDefaultSpace(state, user.id);
    return state.spaces
      .filter((s) => s.ownerId === user.id)
      .sort((a, b) => Number(b.defaultSpace) - Number(a.defaultSpace) || a.createdAt.localeCompare(b.createdAt))
      .map((s) => toSpaceDto(state, s));
  },

  async createSpace(name: string, color: SpaceColor = 'indigo'): Promise<SpaceItem> {
    const state = await ensureState();
    const user = getCurrentUser(state, true)!;
    const clean = name.trim();
    if (!clean) throw new Error('Space name cannot be empty');
    if (state.spaces.some((s) => s.ownerId === user.id && s.name.toLowerCase() === clean.toLowerCase())) {
      throw new Error(`You already have a space named "${clean}"`);
    }
    const created: DemoSpace = {
      id: uid(),
      ownerId: user.id,
      name: clean,
      color,
      defaultSpace: false,
      createdAt: new Date().toISOString(),
    };
    state.spaces.push(created);
    saveState(state);
    return toSpaceDto(state, created);
  },

  async updateSpace(id: string, payload: { name?: string; color?: SpaceColor }): Promise<SpaceItem> {
    const state = await ensureState();
    const user = getCurrentUser(state, true)!;
    const space = state.spaces.find((s) => s.id === id && s.ownerId === user.id);
    if (!space) throw new Error('Space not found');
    if (payload.name && payload.name.trim()) {
      const clean = payload.name.trim();
      if (
        clean.toLowerCase() !== space.name.toLowerCase() &&
        state.spaces.some((s) => s.ownerId === user.id && s.name.toLowerCase() === clean.toLowerCase())
      ) {
        throw new Error(`You already have a space named "${clean}"`);
      }
      space.name = clean;
    }
    if (payload.color) space.color = payload.color;
    saveState(state);
    return toSpaceDto(state, space);
  },

  async deleteSpace(id: string): Promise<void> {
    const state = await ensureState();
    const user = getCurrentUser(state, true)!;
    const space = state.spaces.find((s) => s.id === id && s.ownerId === user.id);
    if (!space) throw new Error('Space not found');
    if (space.defaultSpace) throw new Error('The default Home space cannot be deleted');
    const home = getDefaultSpace(state, user.id);
    const now = new Date().toISOString();
    state.files.forEach((f) => {
      if (f.ownerId === user.id && f.spaceId === id && !f.deletedAt) {
        f.deletedAt = now;
        f.spaceId = home.id;
        f.folderId = null;
      }
    });
    state.folders.forEach((f) => {
      if (f.ownerId === user.id && f.spaceId === id && !f.deletedAt) {
        f.deletedAt = now;
        f.spaceId = home.id;
        f.parentId = null;
      }
    });
    state.spaces = state.spaces.filter((s) => s.id !== id);
    saveState(state);
  },

  // Folders
  async getFolderContents(
    folderId: string | null,
    sortBy = 'createdAt',
    sortDir = 'desc',
    spaceId?: string | null
  ): Promise<FolderContents> {
    const state = await ensureState();
    const user = getCurrentUser(state, true)!;
    const home = getDefaultSpace(state, user.id);

    let currentFolder: DemoFolder | null = null;
    let activeSpace = home;
    let breadcrumbs: BreadcrumbItem[] = [];

    if (folderId) {
      currentFolder =
        state.folders.find((f) => f.id === folderId && f.ownerId === user.id && !f.deletedAt) ?? null;
      if (!currentFolder) throw new Error('Folder not found');
      activeSpace = state.spaces.find((s) => s.id === currentFolder!.spaceId) ?? home;
      breadcrumbs = buildBreadcrumbs(state, user.id, currentFolder);
    } else if (spaceId) {
      activeSpace = state.spaces.find((s) => s.id === spaceId && s.ownerId === user.id) ?? home;
    }

    const folders = sortFolders(
      state.folders.filter(
        (f) =>
          f.ownerId === user.id &&
          !f.deletedAt &&
          (folderId ? f.parentId === folderId : f.spaceId === activeSpace.id && f.parentId === null)
      ),
      sortBy,
      sortDir
    );

    const files = sortFiles(
      state.files.filter(
        (f) =>
          f.ownerId === user.id &&
          !f.deletedAt &&
          (folderId ? f.folderId === folderId : f.spaceId === activeSpace.id && f.folderId === null)
      ),
      sortBy,
      sortDir
    );

    return {
      spaceId: activeSpace.id,
      spaceName: activeSpace.name,
      currentFolder,
      breadcrumbs,
      folders,
      files,
    };
  },

  async listAllFolders(spaceId?: string | null): Promise<FolderItem[]> {
    const state = await ensureState();
    const user = getCurrentUser(state, true)!;
    return state.folders
      .filter((f) => f.ownerId === user.id && !f.deletedAt && (!spaceId || f.spaceId === spaceId))
      .sort((a, b) => a.name.localeCompare(b.name));
  },

  async createFolder(name: string, parentId: string | null, spaceId?: string | null): Promise<FolderItem> {
    const state = await ensureState();
    const user = getCurrentUser(state, true)!;
    const clean = name.trim();
    if (!clean) throw new Error('Folder name cannot be empty');

    let targetSpaceId = getDefaultSpace(state, user.id).id;
    if (parentId) {
      const parent = state.folders.find((f) => f.id === parentId && f.ownerId === user.id && !f.deletedAt);
      if (!parent) throw new Error('Parent folder not found');
      targetSpaceId = parent.spaceId || targetSpaceId;
    } else if (spaceId) {
      const sp = state.spaces.find((s) => s.id === spaceId && s.ownerId === user.id);
      if (!sp) throw new Error('Space not found');
      targetSpaceId = sp.id;
    }

    const dup = state.folders.some(
      (f) =>
        f.ownerId === user.id &&
        f.spaceId === targetSpaceId &&
        f.parentId === parentId &&
        !f.deletedAt &&
        f.name.toLowerCase() === clean.toLowerCase()
    );
    if (dup) throw new Error('A folder with this name already exists here');

    const now = new Date().toISOString();
    const folder: DemoFolder = {
      id: uid(),
      ownerId: user.id,
      spaceId: targetSpaceId,
      parentId,
      name: clean,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    };
    state.folders.push(folder);
    saveState(state);
    return folder;
  },

  async updateFolder(
    id: string,
    payload: { name?: string; move?: boolean; parentId?: string | null; spaceId?: string | null }
  ): Promise<FolderItem> {
    const state = await ensureState();
    const user = getCurrentUser(state, true)!;
    const folder = state.folders.find((f) => f.id === id && f.ownerId === user.id && !f.deletedAt);
    if (!folder) throw new Error('Folder not found');

    if (payload.name && payload.name.trim()) {
      folder.name = payload.name.trim();
    }
    if (payload.move) {
      const newParentId = payload.parentId ?? null;
      let newSpaceId = payload.spaceId ?? folder.spaceId ?? getDefaultSpace(state, user.id).id;
      if (newParentId) {
        if (newParentId === id) throw new Error('Cannot move a folder into itself');
        const dest = state.folders.find((f) => f.id === newParentId && f.ownerId === user.id && !f.deletedAt);
        if (!dest) throw new Error('Destination folder not found');
        // Cycle guard
        let cur: DemoFolder | undefined = dest;
        while (cur) {
          if (cur.parentId === id) throw new Error('Cannot move a folder into its own subfolder');
          cur = cur.parentId
            ? state.folders.find((f) => f.id === cur!.parentId && f.ownerId === user.id)
            : undefined;
        }
        newSpaceId = dest.spaceId || newSpaceId;
      }
      folder.parentId = newParentId;
      const propagate = (fid: string) => {
        const fObj = state.folders.find((x) => x.id === fid);
        if (fObj) fObj.spaceId = newSpaceId;
        state.files.forEach((fl) => {
          if (fl.folderId === fid) fl.spaceId = newSpaceId;
        });
        state.folders.filter((c) => c.parentId === fid).forEach((c) => propagate(c.id));
      };
      propagate(folder.id);
    }
    folder.updatedAt = new Date().toISOString();
    saveState(state);
    return folder;
  },

  async deleteFolder(id: string): Promise<void> {
    const state = await ensureState();
    const user = getCurrentUser(state, true)!;
    const folder = state.folders.find((f) => f.id === id && f.ownerId === user.id && !f.deletedAt);
    if (!folder) throw new Error('Folder not found');
    const now = new Date().toISOString();
    const mark = (fid: string) => {
      const f = state.folders.find((x) => x.id === fid);
      if (f && !f.deletedAt) f.deletedAt = now;
      state.files.forEach((fl) => {
        if (fl.folderId === fid && !fl.deletedAt) fl.deletedAt = now;
      });
      state.folders.filter((c) => c.parentId === fid).forEach((c) => mark(c.id));
    };
    mark(id);
    saveState(state);
  },

  // Files
  async uploadFiles(
    files: File[],
    folderId: string | null,
    onProgress?: (percent: number) => void,
    relativePaths?: string[],
    spaceId?: string | null
  ): Promise<FileItem[]> {
    const state = await ensureState();
    const user = getCurrentUser(state, true)!;
    let resolvedSpaceId = getDefaultSpace(state, user.id).id;
    if (folderId) {
      const fld = state.folders.find((f) => f.id === folderId && f.ownerId === user.id && !f.deletedAt);
      if (!fld) throw new Error('Target folder not found');
      resolvedSpaceId = fld.spaceId || resolvedSpaceId;
    } else if (spaceId) {
      const sp = state.spaces.find((s) => s.id === spaceId && s.ownerId === user.id);
      if (!sp) throw new Error('Space not found');
      resolvedSpaceId = sp.id;
    }
    return performUpload(state, user, resolvedSpaceId, folderId, files, relativePaths, onProgress);
  },

  async updateFile(
    id: string,
    payload: {
      name?: string;
      move?: boolean;
      folderId?: string | null;
      starred?: boolean;
      spaceId?: string | null;
    }
  ): Promise<FileItem> {
    const state = await ensureState();
    const user = getCurrentUser(state, true)!;
    const file = state.files.find((f) => f.id === id && f.ownerId === user.id && !f.deletedAt);
    if (!file) throw new Error('File not found');

    if (payload.name && payload.name.trim()) {
      file.originalName = payload.name.trim();
      file.category = classifyMime(file.mimeType, file.originalName);
    }
    if (payload.move) {
      if (payload.folderId) {
        const dest = state.folders.find(
          (f) => f.id === payload.folderId && f.ownerId === user.id && !f.deletedAt
        );
        if (!dest) throw new Error('Destination folder not found');
        file.folderId = dest.id;
        file.spaceId = dest.spaceId || getDefaultSpace(state, user.id).id;
      } else {
        file.folderId = null;
        if (payload.spaceId) file.spaceId = payload.spaceId;
      }
    }
    if (typeof payload.starred === 'boolean') {
      file.starred = payload.starred;
    }
    file.updatedAt = new Date().toISOString();
    saveState(state);
    return file;
  },

  async deleteFile(id: string): Promise<void> {
    const state = await ensureState();
    const user = getCurrentUser(state, true)!;
    const file = state.files.find((f) => f.id === id && f.ownerId === user.id && !f.deletedAt);
    if (!file) throw new Error('File not found');
    file.deletedAt = new Date().toISOString();
    saveState(state);
  },

  async downloadFile(file: FileItem): Promise<void> {
    const blob = await getBlob(file.id);
    if (!blob) throw new Error('File content not found in browser storage');
    triggerDownload(blob, file.originalName);
  },

  async fetchPreviewBlob(fileId: string): Promise<{ blob: Blob; contentType: string }> {
    const state = await ensureState();
    const file = state.files.find((f) => f.id === fileId);
    const blob = await getBlob(fileId);
    if (!blob) throw new Error('Preview unavailable');
    return { blob, contentType: file?.mimeType || blob.type || 'application/octet-stream' };
  },

  async getTimeline(): Promise<TimelineResponse> {
    return { granularity: 'day', totalFiles: 0, totalSizeBytes: 0, buckets: [] };
  },

  async searchFiles(params: {
    spaceId?: string;
    q?: string;
    from?: string;
    to?: string;
    category?: string;
    sortBy?: string;
    sortDir?: string;
  }): Promise<FileItem[]> {
    const state = await ensureState();
    const user = getCurrentUser(state, true)!;
    const q = params.q?.trim().toLowerCase() || '';
    const fromMs = params.from ? new Date(params.from + 'T00:00:00').getTime() : null;
    const toMs = params.to ? new Date(params.to + 'T23:59:59.999').getTime() : null;

    const matched = state.files.filter((f) => {
      if (f.ownerId !== user.id || f.deletedAt) return false;
      if (params.spaceId && f.spaceId !== params.spaceId) return false;
      if (q && !f.originalName.toLowerCase().includes(q)) return false;
      if (params.category && params.category !== 'all' && f.category !== params.category) return false;
      const t = new Date(f.createdAt).getTime();
      if (fromMs !== null && t < fromMs) return false;
      if (toMs !== null && t > toMs) return false;
      return true;
    });

    return sortFiles(matched, params.sortBy || 'createdAt', params.sortDir || 'desc');
  },

  async getStarred(): Promise<FileItem[]> {
    const state = await ensureState();
    const user = getCurrentUser(state, true)!;
    return state.files
      .filter((f) => f.ownerId === user.id && !f.deletedAt && f.starred)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  },

  // Trash
  async getTrash(): Promise<TrashResponse> {
    const state = await ensureState();
    const user = getCurrentUser(state, true)!;
    const delFolders = state.folders.filter((f) => f.ownerId === user.id && f.deletedAt);
    const delIds = new Set(delFolders.map((f) => f.id));
    return {
      folders: delFolders.filter((f) => !f.parentId || !delIds.has(f.parentId)),
      files: state.files.filter(
        (f) => f.ownerId === user.id && f.deletedAt && (!f.folderId || !delIds.has(f.folderId))
      ),
    };
  },

  async restoreFile(id: string): Promise<void> {
    const state = await ensureState();
    const user = getCurrentUser(state, true)!;
    const file = state.files.find((f) => f.id === id && f.ownerId === user.id);
    if (!file) throw new Error('File not found');
    if (file.folderId) {
      const parentOk = state.folders.some(
        (f) => f.id === file.folderId && f.ownerId === user.id && !f.deletedAt
      );
      if (!parentOk) file.folderId = null;
    }
    file.deletedAt = null;
    saveState(state);
  },

  async restoreFolder(id: string): Promise<void> {
    const state = await ensureState();
    const user = getCurrentUser(state, true)!;
    const folder = state.folders.find((f) => f.id === id && f.ownerId === user.id);
    if (!folder) throw new Error('Folder not found');
    if (folder.parentId) {
      const parentOk = state.folders.some(
        (f) => f.id === folder.parentId && f.ownerId === user.id && !f.deletedAt
      );
      if (!parentOk) folder.parentId = null;
    }
    const restoreTree = (fid: string) => {
      const fld = state.folders.find((x) => x.id === fid);
      if (fld) fld.deletedAt = null;
      state.files.forEach((fl) => {
        if (fl.folderId === fid) fl.deletedAt = null;
      });
      state.folders.filter((c) => c.parentId === fid).forEach((c) => restoreTree(c.id));
    };
    restoreTree(id);
    saveState(state);
  },

  async purgeFile(id: string): Promise<void> {
    const state = await ensureState();
    const user = getCurrentUser(state, true)!;
    const idx = state.files.findIndex((f) => f.id === id && f.ownerId === user.id);
    if (idx === -1) return;
    const [removed] = state.files.splice(idx, 1);
    user.storageUsedBytes = Math.max(0, user.storageUsedBytes - removed.sizeBytes);
    await deleteBlob(removed.id);
    saveState(state);
  },

  async purgeFolder(id: string): Promise<void> {
    const state = await ensureState();
    const user = getCurrentUser(state, true)!;
    const collect = (fid: string, folderIds: Set<string>) => {
      folderIds.add(fid);
      state.folders.filter((c) => c.parentId === fid).forEach((c) => collect(c.id, folderIds));
    };
    const toRemove = new Set<string>();
    collect(id, toRemove);

    let freed = 0;
    const keptFiles: DemoFile[] = [];
    for (const f of state.files) {
      if (f.ownerId === user.id && f.folderId && toRemove.has(f.folderId)) {
        freed += f.sizeBytes;
        await deleteBlob(f.id);
      } else {
        keptFiles.push(f);
      }
    }
    state.files = keptFiles;
    state.folders = state.folders.filter((f) => !(f.ownerId === user.id && toRemove.has(f.id)));
    user.storageUsedBytes = Math.max(0, user.storageUsedBytes - freed);
    saveState(state);
  },

  async emptyTrash(): Promise<void> {
    const state = await ensureState();
    const user = getCurrentUser(state, true)!;
    let freed = 0;
    const kept: DemoFile[] = [];
    for (const f of state.files) {
      if (f.ownerId === user.id && f.deletedAt) {
        freed += f.sizeBytes;
        await deleteBlob(f.id);
      } else {
        kept.push(f);
      }
    }
    state.files = kept;
    state.folders = state.folders.filter((f) => !(f.ownerId === user.id && f.deletedAt));
    user.storageUsedBytes = Math.max(0, user.storageUsedBytes - freed);
    saveState(state);
  },

  // ---- Sharing Management ----
  async getFolderShares(folderId: string): Promise<FolderSharingSummary> {
    const state = await ensureState();
    const user = getCurrentUser(state, true)!;
    const folder = state.folders.find((f) => f.id === folderId && f.ownerId === user.id && !f.deletedAt);
    if (!folder) throw new Error('Folder not found');

    const links = state.shareLinks
      .filter((l) => l.folderId === folderId && l.ownerId === user.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(toShareLinkDto);

    const members: FolderMemberItem[] = state.members
      .filter((m) => m.folderId === folderId && m.ownerId === user.id)
      .map((m) => {
        const u = state.users.find((x) => x.id === m.userId);
        return u
          ? {
              id: m.id,
              folderId: m.folderId,
              userId: u.id,
              username: u.username,
              email: u.email,
              permission: m.permission,
              createdAt: m.createdAt,
            }
          : null;
      })
      .filter((x): x is FolderMemberItem => x !== null);

    return { folderId, folderName: folder.name, links, members };
  },

  async createShareLink(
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
    const state = await ensureState();
    const user = getCurrentUser(state, true)!;
    const folder = state.folders.find((f) => f.id === folderId && f.ownerId === user.id && !f.deletedAt);
    if (!folder) throw new Error('Folder not found');

    const expiresAt =
      payload.expiresInHours && payload.expiresInHours > 0
        ? new Date(Date.now() + payload.expiresInHours * 3600 * 1000).toISOString()
        : null;

    const link: DemoShareLink = {
      id: uid(),
      folderId,
      ownerId: user.id,
      token: randomToken(),
      label: payload.label?.trim() || null,
      permission: payload.permission,
      password: payload.password?.trim() || null,
      passwordProtected: Boolean(payload.password?.trim()),
      requireAuth: payload.requireAuth,
      allowDownload: payload.allowDownload,
      expiresAt,
      maxUses: payload.maxUses ?? null,
      useCount: 0,
      revoked: false,
      expired: false,
      createdAt: new Date().toISOString(),
    };
    state.shareLinks.push(link);
    saveState(state);
    return toShareLinkDto(link);
  },

  async updateShareLink(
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
    const state = await ensureState();
    const user = getCurrentUser(state, true)!;
    const link = state.shareLinks.find(
      (l) => l.id === linkId && l.folderId === folderId && l.ownerId === user.id
    );
    if (!link) throw new Error('Share link not found');

    if (payload.permission) link.permission = payload.permission;
    if (typeof payload.requireAuth === 'boolean') link.requireAuth = payload.requireAuth;
    if (typeof payload.allowDownload === 'boolean') link.allowDownload = payload.allowDownload;
    if (typeof payload.revoked === 'boolean') link.revoked = payload.revoked;
    if (payload.label !== undefined) link.label = payload.label.trim() || null;
    if (payload.clearPassword) {
      link.password = null;
      link.passwordProtected = false;
    } else if (payload.newPassword?.trim()) {
      link.password = payload.newPassword.trim();
      link.passwordProtected = true;
    }
    if (payload.clearExpiry) {
      link.expiresAt = null;
    } else if (payload.expiresInHours && payload.expiresInHours > 0) {
      link.expiresAt = new Date(Date.now() + payload.expiresInHours * 3600 * 1000).toISOString();
    }

    saveState(state);
    return toShareLinkDto(link);
  },

  async deleteShareLink(folderId: string, linkId: string): Promise<void> {
    const state = await ensureState();
    const user = getCurrentUser(state, true)!;
    state.shareLinks = state.shareLinks.filter(
      (l) => !(l.id === linkId && l.folderId === folderId && l.ownerId === user.id)
    );
    saveState(state);
  },

  async inviteFolderMember(
    folderId: string,
    email: string,
    permission: SharePermission
  ): Promise<FolderMemberItem> {
    const state = await ensureState();
    const user = getCurrentUser(state, true)!;
    const target = state.users.find((u) => u.email.toLowerCase() === email.trim().toLowerCase());
    if (!target) throw new Error(`No My Space account found with email: ${email.trim()}`);
    if (target.id === user.id) throw new Error('You already own this folder');

    let member = state.members.find((m) => m.folderId === folderId && m.userId === target.id);
    if (member) {
      member.permission = permission;
    } else {
      member = {
        id: uid(),
        folderId,
        ownerId: user.id,
        userId: target.id,
        permission,
        createdAt: new Date().toISOString(),
      };
      state.members.push(member);
    }
    saveState(state);
    return {
      id: member.id,
      folderId,
      userId: target.id,
      username: target.username,
      email: target.email,
      permission: member.permission,
      createdAt: member.createdAt,
    };
  },

  async updateFolderMember(
    folderId: string,
    memberId: string,
    permission: SharePermission
  ): Promise<FolderMemberItem> {
    const state = await ensureState();
    const user = getCurrentUser(state, true)!;
    const m = state.members.find(
      (x) => x.id === memberId && x.folderId === folderId && x.ownerId === user.id
    );
    if (!m) throw new Error('Member not found');
    m.permission = permission;
    saveState(state);
    const target = state.users.find((u) => u.id === m.userId)!;
    return {
      id: m.id,
      folderId: m.folderId,
      userId: target.id,
      username: target.username,
      email: target.email,
      permission: m.permission,
      createdAt: m.createdAt,
    };
  },

  async removeFolderMember(folderId: string, memberId: string): Promise<void> {
    const state = await ensureState();
    const user = getCurrentUser(state, true)!;
    state.members = state.members.filter(
      (m) => !(m.id === memberId && m.folderId === folderId && m.ownerId === user.id)
    );
    saveState(state);
  },

  // ---- Protected Link Access ----
  async getSharedLinkInfo(token: string): Promise<SharedLinkPublicInfo> {
    const state = await ensureState();
    const link = state.shareLinks.find((l) => l.token === token);
    if (!link) throw new Error('Share link not found');
    const folder = state.folders.find(
      (f) => f.id === link.folderId && f.ownerId === link.ownerId && !f.deletedAt
    );
    const owner = state.users.find((u) => u.id === link.ownerId);
    const expired = isLinkExpired(link);
    const revoked = link.revoked || !folder;
    const limitReached = link.maxUses !== null && link.useCount >= link.maxUses;
    return {
      token: link.token,
      folderName: folder?.name || 'Unavailable folder',
      ownerName: owner?.username || 'My Space User',
      permission: link.permission,
      passwordProtected: Boolean(link.password),
      requireAuth: link.requireAuth,
      allowDownload: link.allowDownload,
      expiresAt: link.expiresAt,
      expired,
      revoked,
      usageLimitReached: limitReached,
      accessible: !expired && !revoked && !limitReached,
    };
  },

  async unlockSharedLink(token: string, password?: string): Promise<UnlockShareResponse> {
    const state = await ensureState();
    const link = state.shareLinks.find((l) => l.token === token);
    if (!link) throw new Error('Share link not found');
    if (link.revoked) throw new Error('This share link has been revoked by the owner');
    if (isLinkExpired(link)) throw new Error('This share link has expired');
    if (link.requireAuth && !getCurrentUser(state, false)) {
      throw new Error('You must sign in to My Space to access this link');
    }
    if (link.password && link.password !== (password || '')) {
      throw new Error('Incorrect password for this shared link');
    }
    link.useCount += 1;
    saveState(state);
    return {
      shareAccessToken: `demo-share:${link.id}`,
      info: await demoApi.getSharedLinkInfo(token),
    };
  },

  async getSharedLinkContents(
    token: string,
    shareJwt: string,
    subfolderId?: string | null
  ): Promise<SharedFolderContents> {
    const state = await ensureState();
    const link = resolveShareLinkFromJwt(state, token, shareJwt);
    const rootFolder = resolveSubtreeFolder(state, link.ownerId, link.folderId, null);
    const activeFolder = resolveSubtreeFolder(state, link.ownerId, link.folderId, subfolderId);
    const owner = state.users.find((u) => u.id === link.ownerId);

    return {
      rootFolderId: rootFolder.id,
      rootFolderName: rootFolder.name,
      ownerName: owner?.username || 'My Space User',
      permission: link.permission,
      allowDownload: link.allowDownload,
      currentFolder: activeFolder,
      breadcrumbs: buildBreadcrumbs(state, link.ownerId, activeFolder, rootFolder.id),
      folders: sortFolders(
        state.folders.filter(
          (f) => f.ownerId === link.ownerId && f.parentId === activeFolder.id && !f.deletedAt
        ),
        'name',
        'asc'
      ),
      files: sortFiles(
        state.files.filter(
          (f) => f.ownerId === link.ownerId && f.folderId === activeFolder.id && !f.deletedAt
        ),
        'createdAt',
        'desc'
      ),
    };
  },

  async uploadToSharedLink(
    token: string,
    shareJwt: string,
    files: File[],
    subfolderId?: string | null,
    onProgress?: (percent: number) => void,
    relativePaths?: string[]
  ): Promise<FileItem[]> {
    const state = await ensureState();
    const link = resolveShareLinkFromJwt(state, token, shareJwt);
    if (link.permission === 'VIEW') throw new Error('This link does not allow uploading files');
    const targetFolder = resolveSubtreeFolder(state, link.ownerId, link.folderId, subfolderId);
    const owner = state.users.find((u) => u.id === link.ownerId)!;
    return performUpload(
      state,
      owner,
      targetFolder.spaceId || getDefaultSpace(state, owner.id).id,
      targetFolder.id,
      files,
      relativePaths,
      onProgress
    );
  },

  async createSubfolderOnSharedLink(
    token: string,
    shareJwt: string,
    name: string,
    parentId?: string | null
  ): Promise<FolderItem> {
    const state = await ensureState();
    const link = resolveShareLinkFromJwt(state, token, shareJwt);
    if (link.permission === 'VIEW') throw new Error('This link does not allow creating folders');
    const targetParent = resolveSubtreeFolder(state, link.ownerId, link.folderId, parentId);
    const now = new Date().toISOString();
    const folder: DemoFolder = {
      id: uid(),
      ownerId: link.ownerId,
      spaceId: targetParent.spaceId,
      parentId: targetParent.id,
      name: name.trim(),
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    };
    state.folders.push(folder);
    saveState(state);
    return folder;
  },

  async renameFileOnSharedLink(
    token: string,
    shareJwt: string,
    fileId: string,
    name: string
  ): Promise<FileItem> {
    const state = await ensureState();
    const link = resolveShareLinkFromJwt(state, token, shareJwt);
    if (link.permission !== 'EDIT') throw new Error('Editing is not permitted on this link');
    const file = state.files.find((f) => f.id === fileId && f.ownerId === link.ownerId && !f.deletedAt);
    if (!file) throw new Error('File not found');
    resolveSubtreeFolder(state, link.ownerId, link.folderId, file.folderId);
    file.originalName = name.trim();
    file.updatedAt = new Date().toISOString();
    saveState(state);
    return file;
  },

  async deleteFileOnSharedLink(token: string, shareJwt: string, fileId: string): Promise<void> {
    const state = await ensureState();
    const link = resolveShareLinkFromJwt(state, token, shareJwt);
    if (link.permission !== 'EDIT') throw new Error('Deleting is not permitted on this link');
    const file = state.files.find((f) => f.id === fileId && f.ownerId === link.ownerId && !f.deletedAt);
    if (!file) throw new Error('File not found');
    resolveSubtreeFolder(state, link.ownerId, link.folderId, file.folderId);
    file.deletedAt = new Date().toISOString();
    saveState(state);
  },

  async deleteFolderOnSharedLink(token: string, shareJwt: string, folderId: string): Promise<void> {
    const state = await ensureState();
    const link = resolveShareLinkFromJwt(state, token, shareJwt);
    if (link.permission !== 'EDIT') throw new Error('Deleting folders is not permitted on this link');
    if (folderId === link.folderId) throw new Error('Cannot delete root shared folder');
    const target = resolveSubtreeFolder(state, link.ownerId, link.folderId, folderId);
    target.deletedAt = new Date().toISOString();
    saveState(state);
  },

  async downloadFromSharedLink(token: string, shareJwt: string, file: FileItem): Promise<void> {
    const state = await ensureState();
    const link = resolveShareLinkFromJwt(state, token, shareJwt);
    if (!link.allowDownload) throw new Error('Downloads are disabled for this shared link');
    const blob = await getBlob(file.id);
    if (!blob) throw new Error('File not found');
    triggerDownload(blob, file.originalName);
  },

  async fetchSharedPreviewBlob(
    token: string,
    shareJwt: string,
    fileId: string
  ): Promise<{ blob: Blob; contentType: string }> {
    const state = await ensureState();
    resolveShareLinkFromJwt(state, token, shareJwt);
    return demoApi.fetchPreviewBlob(fileId);
  },

  // ---- Shared With Me (Invited Members) ----
  async listSharedWithMe(): Promise<SharedWithMeItem[]> {
    const state = await ensureState();
    const user = getCurrentUser(state, true)!;
    return state.members
      .filter((m) => m.userId === user.id)
      .map((m) => {
        const folder = state.folders.find(
          (f) => f.id === m.folderId && f.ownerId === m.ownerId && !f.deletedAt
        );
        if (!folder) return null;
        const owner = state.users.find((u) => u.id === m.ownerId);
        return {
          folderId: folder.id,
          folderName: folder.name,
          ownerName: owner?.username || 'My Space User',
          ownerEmail: owner?.email || '',
          permission: m.permission,
          sharedAt: m.createdAt,
        };
      })
      .filter((x): x is SharedWithMeItem => x !== null);
  },

  async getMemberSharedContents(
    rootFolderId: string,
    subfolderId?: string | null
  ): Promise<SharedFolderContents> {
    const state = await ensureState();
    const user = getCurrentUser(state, true)!;
    const member = state.members.find((m) => m.folderId === rootFolderId && m.userId === user.id);
    if (!member) throw new Error('Access denied');
    const rootFolder = resolveSubtreeFolder(state, member.ownerId, member.folderId, null);
    const activeFolder = resolveSubtreeFolder(state, member.ownerId, member.folderId, subfolderId);
    const owner = state.users.find((u) => u.id === member.ownerId);
    return {
      rootFolderId: rootFolder.id,
      rootFolderName: rootFolder.name,
      ownerName: owner?.username || 'My Space User',
      permission: member.permission,
      allowDownload: true,
      currentFolder: activeFolder,
      breadcrumbs: buildBreadcrumbs(state, member.ownerId, activeFolder, rootFolder.id),
      folders: sortFolders(
        state.folders.filter(
          (f) => f.ownerId === member.ownerId && f.parentId === activeFolder.id && !f.deletedAt
        ),
        'name',
        'asc'
      ),
      files: sortFiles(
        state.files.filter(
          (f) => f.ownerId === member.ownerId && f.folderId === activeFolder.id && !f.deletedAt
        ),
        'createdAt',
        'desc'
      ),
    };
  },

  async uploadToMemberFolder(
    rootFolderId: string,
    files: File[],
    subfolderId?: string | null,
    onProgress?: (percent: number) => void,
    relativePaths?: string[]
  ): Promise<FileItem[]> {
    const state = await ensureState();
    const user = getCurrentUser(state, true)!;
    const member = state.members.find((m) => m.folderId === rootFolderId && m.userId === user.id);
    if (!member || member.permission === 'VIEW') throw new Error('Upload not permitted');
    const targetFolder = resolveSubtreeFolder(state, member.ownerId, member.folderId, subfolderId);
    const owner = state.users.find((u) => u.id === member.ownerId)!;
    return performUpload(
      state,
      owner,
      targetFolder.spaceId || getDefaultSpace(state, owner.id).id,
      targetFolder.id,
      files,
      relativePaths,
      onProgress
    );
  },

  async createSubfolderInMemberFolder(
    rootFolderId: string,
    name: string,
    parentId?: string | null
  ): Promise<FolderItem> {
    const state = await ensureState();
    const user = getCurrentUser(state, true)!;
    const member = state.members.find((m) => m.folderId === rootFolderId && m.userId === user.id);
    if (!member || member.permission === 'VIEW') throw new Error('Not permitted');
    const targetParent = resolveSubtreeFolder(state, member.ownerId, member.folderId, parentId);
    const now = new Date().toISOString();
    const folder: DemoFolder = {
      id: uid(),
      ownerId: member.ownerId,
      spaceId: targetParent.spaceId,
      parentId: targetParent.id,
      name: name.trim(),
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    };
    state.folders.push(folder);
    saveState(state);
    return folder;
  },

  async renameFileInMemberFolder(
    rootFolderId: string,
    fileId: string,
    name: string
  ): Promise<FileItem> {
    const state = await ensureState();
    const user = getCurrentUser(state, true)!;
    const member = state.members.find((m) => m.folderId === rootFolderId && m.userId === user.id);
    if (!member || member.permission !== 'EDIT') throw new Error('Editing not permitted');
    const file = state.files.find((f) => f.id === fileId && f.ownerId === member.ownerId && !f.deletedAt);
    if (!file) throw new Error('File not found');
    file.originalName = name.trim();
    file.updatedAt = new Date().toISOString();
    saveState(state);
    return file;
  },

  async deleteFileInMemberFolder(rootFolderId: string, fileId: string): Promise<void> {
    const state = await ensureState();
    const user = getCurrentUser(state, true)!;
    const member = state.members.find((m) => m.folderId === rootFolderId && m.userId === user.id);
    if (!member || member.permission !== 'EDIT') throw new Error('Deleting not permitted');
    const file = state.files.find((f) => f.id === fileId && f.ownerId === member.ownerId && !f.deletedAt);
    if (!file) throw new Error('File not found');
    file.deletedAt = new Date().toISOString();
    saveState(state);
  },

  async deleteFolderInMemberFolder(rootFolderId: string, folderId: string): Promise<void> {
    const state = await ensureState();
    const user = getCurrentUser(state, true)!;
    const member = state.members.find((m) => m.folderId === rootFolderId && m.userId === user.id);
    if (!member || member.permission !== 'EDIT') throw new Error('Deleting not permitted');
    const folder = resolveSubtreeFolder(state, member.ownerId, member.folderId, folderId);
    folder.deletedAt = new Date().toISOString();
    saveState(state);
  },

  async downloadFromMemberFolder(_rootFolderId: string, file: FileItem): Promise<void> {
    return demoApi.downloadFile(file);
  },

  async fetchMemberPreviewBlob(
    _rootFolderId: string,
    fileId: string
  ): Promise<{ blob: Blob; contentType: string }> {
    return demoApi.fetchPreviewBlob(fileId);
  },
};
