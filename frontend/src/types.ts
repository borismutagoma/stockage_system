export type SpaceColor = 'indigo' | 'emerald' | 'amber' | 'rose' | 'sky' | 'violet' | 'slate';

export interface SpaceItem {
  id: string;
  name: string;
  color: SpaceColor;
  defaultSpace: boolean;
  fileCount: number;
  totalSizeBytes: number;
  createdAt: string;
}

export interface UserProfile {
  id: string;
  email: string;
  username: string;
  storageQuotaBytes: number;
  storageUsedBytes: number;
  createdAt: string;
}

export interface AuthResponse {
  accessToken: string;
  tokenType: string;
  user: UserProfile;
}

export interface DemoAccountHint {
  label: string;
  email: string;
  password: string;
}

export interface AuthConfig {
  demoMode: boolean;
  demoAccounts: DemoAccountHint[];
}

export interface FolderItem {
  id: string;
  spaceId: string | null;
  parentId: string | null;
  name: string;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export type FileCategory = 'image' | 'document' | 'video' | 'audio' | 'archive' | 'other';

export interface FileItem {
  id: string;
  spaceId: string | null;
  folderId: string | null;
  originalName: string;
  mimeType: string;
  category: FileCategory;
  sizeBytes: number;
  sha256Checksum: string | null;
  starred: boolean;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface BreadcrumbItem {
  id: string;
  name: string;
}

export interface FolderContents {
  spaceId: string;
  spaceName: string;
  currentFolder: FolderItem | null;
  breadcrumbs: BreadcrumbItem[];
  folders: FolderItem[];
  files: FileItem[];
}

export interface TimelineBucket {
  key: string;
  label: string;
  fileCount: number;
  totalSizeBytes: number;
  files: FileItem[];
}

export interface TimelineResponse {
  granularity: 'day' | 'month' | 'year';
  totalFiles: number;
  totalSizeBytes: number;
  buckets: TimelineBucket[];
}

export interface TrashResponse {
  folders: FolderItem[];
  files: FileItem[];
}

// ---- Sharing Types ----

export type SharePermission = 'VIEW' | 'UPLOAD' | 'EDIT';

export interface ShareLinkItem {
  id: string;
  folderId: string;
  token: string;
  label: string | null;
  permission: SharePermission;
  passwordProtected: boolean;
  requireAuth: boolean;
  allowDownload: boolean;
  expiresAt: string | null;
  maxUses: number | null;
  useCount: number;
  revoked: boolean;
  expired: boolean;
  createdAt: string;
}

export interface FolderMemberItem {
  id: string;
  folderId: string;
  userId: string;
  username: string;
  email: string;
  permission: SharePermission;
  createdAt: string;
}

export interface FolderSharingSummary {
  folderId: string;
  folderName: string;
  links: ShareLinkItem[];
  members: FolderMemberItem[];
}

export interface SharedLinkPublicInfo {
  token: string;
  folderName: string;
  ownerName: string;
  permission: SharePermission;
  passwordProtected: boolean;
  requireAuth: boolean;
  allowDownload: boolean;
  expiresAt: string | null;
  expired: boolean;
  revoked: boolean;
  usageLimitReached: boolean;
  accessible: boolean;
}

export interface UnlockShareResponse {
  shareAccessToken: string;
  info: SharedLinkPublicInfo;
}

export interface SharedFolderContents {
  rootFolderId: string;
  rootFolderName: string;
  ownerName: string;
  permission: SharePermission;
  allowDownload: boolean;
  currentFolder: FolderItem;
  breadcrumbs: BreadcrumbItem[];
  folders: FolderItem[];
  files: FileItem[];
}

export interface SharedWithMeItem {
  folderId: string;
  folderName: string;
  ownerName: string;
  ownerEmail: string;
  permission: SharePermission;
  sharedAt: string;
}
