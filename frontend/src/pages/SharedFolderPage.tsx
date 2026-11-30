import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  ChevronRight,
  Download,
  Eye,
  FolderPlus,
  FolderUp,
  KeyRound,
  Loader2,
  Lock,
  Moon,
  Pencil,
  ShieldAlert,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react';
import { api } from '../api/client';
import { FileCardThumbnail, FolderBadgeIcon } from '../components/FileIcon';
import { TextPromptModal } from '../components/Modals';
import { PreviewModal } from '../components/PreviewModal';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import type { FileItem, SharedFolderContents, SharedLinkPublicInfo } from '../types';
import { extractFromFolderInput } from '../utils/folderDrop';
import { assetUrl } from '../utils/env';
import { formatBytes, formatDateTime, formatShortDate } from '../utils/format';

export function SharedFolderPage() {
  const { token } = useParams<{ token: string }>();
  const { user } = useAuth();
  const { resolvedTheme, setTheme } = useTheme();

  const [info, setInfo] = useState<SharedLinkPublicInfo | null>(null);
  const [shareJwt, setShareJwt] = useState<string | null>(null);
  const [contents, setContents] = useState<SharedFolderContents | null>(null);
  const [activeSubfolderId, setActiveSubfolderId] = useState<string | null>(null);

  const [password, setPassword] = useState('');
  const [loadingInfo, setLoadingInfo] = useState(true);
  const [unlocking, setUnlocking] = useState(false);
  const [loadingContents, setLoadingContents] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [previewFile, setPreviewFile] = useState<FileItem | null>(null);
  const [showNewFolder, setShowNewFolder] = useState(false);
  const [renameFile, setRenameFile] = useState<FileItem | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const el = folderInputRef.current;
    if (el) {
      el.setAttribute('webkitdirectory', '');
      el.setAttribute('directory', '');
    }
  }, [shareJwt]);

  const notify = useCallback((type: 'success' | 'error', text: string) => {
    setToast({ type, text });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  const loadContents = useCallback(
    async (jwt: string, subfolderId: string | null) => {
      if (!token) return;
      setLoadingContents(true);
      try {
        const data = await api.getSharedLinkContents(token, jwt, subfolderId);
        setContents(data);
      } catch (err) {
        notify('error', err instanceof Error ? err.message : 'Failed to load shared folder');
      } finally {
        setLoadingContents(false);
      }
    },
    [token, notify]
  );

  // Step 1: Load public link metadata; auto-unlock if no password & accessible
  useEffect(() => {
    if (!token) return;
    let cancelled = false;

    setLoadingInfo(true);
    setError(null);

    api
      .getSharedLinkInfo(token)
      .then(async (linkInfo) => {
        if (cancelled) return;
        setInfo(linkInfo);

        if (linkInfo.accessible && !linkInfo.passwordProtected && (!linkInfo.requireAuth || user)) {
          try {
            const unlocked = await api.unlockSharedLink(token);
            if (!cancelled) {
              setShareJwt(unlocked.shareAccessToken);
              setInfo(unlocked.info);
              await loadContents(unlocked.shareAccessToken, null);
            }
          } catch (err) {
            if (!cancelled) {
              setError(err instanceof Error ? err.message : 'Could not open shared link');
            }
          }
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Share link not found');
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingInfo(false);
      });

    return () => {
      cancelled = true;
    };
  }, [token, user, loadContents]);

  useEffect(() => {
    if (shareJwt) {
      loadContents(shareJwt, activeSubfolderId);
    }
  }, [shareJwt, activeSubfolderId, loadContents]);

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setUnlocking(true);
    setError(null);
    try {
      const res = await api.unlockSharedLink(token, password);
      setShareJwt(res.shareAccessToken);
      setInfo(res.info);
      setPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not unlock folder');
    } finally {
      setUnlocking(false);
    }
  };

  const handleUpload = async (fileList: FileList | null) => {
    if (!token || !shareJwt || !fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    setUploadProgress(0);
    try {
      await api.uploadToSharedLink(token, shareJwt, files, activeSubfolderId, (pct) =>
        setUploadProgress(pct)
      );
      notify('success', `Uploaded ${files.length} file${files.length > 1 ? 's' : ''}`);
      await loadContents(shareJwt, activeSubfolderId);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploadProgress(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleImportFolder = async (fileList: FileList | null) => {
    if (!token || !shareJwt) return;
    const extracted = extractFromFolderInput(fileList);
    if (extracted.files.length === 0) return;
    setUploadProgress(0);
    try {
      await api.uploadToSharedLink(
        token,
        shareJwt,
        extracted.files,
        activeSubfolderId,
        (pct) => setUploadProgress(pct),
        extracted.relativePaths
      );
      notify(
        'success',
        `Imported folder “${extracted.rootFolderName || 'Folder'}” (${extracted.files.length} files)`
      );
      await loadContents(shareJwt, activeSubfolderId);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Folder import failed');
    } finally {
      setUploadProgress(null);
      if (folderInputRef.current) folderInputRef.current.value = '';
    }
  };

  const fetchSharedPreview = useCallback(
    (fileId: string) => {
      if (!token || !shareJwt) return Promise.reject(new Error('Not unlocked'));
      return api.fetchSharedPreviewBlob(token, shareJwt, fileId);
    },
    [token, shareJwt]
  );

  const toggleTheme = () => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark');

  // Loading state
  if (loadingInfo) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f6f6f7] dark:bg-slate-950 text-slate-500 gap-2">
        <Loader2 size={22} className="animate-spin text-indigo-600" />
        <span className="text-sm font-medium">Checking shared link...</span>
      </div>
    );
  }

  // Not found / Revoked / Expired state
  if (!info || !info.accessible) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-between bg-[#f6f6f7] dark:bg-slate-950 px-4 py-8">
        <div className="h-8" />
        <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-8 text-center space-y-4">
          <div className="mx-auto w-12 h-12 rounded-2xl bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400 flex items-center justify-center">
            <AlertTriangle size={24} />
          </div>
          <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">
            {info?.revoked
              ? 'This share link was revoked'
              : info?.expired
              ? 'This share link has expired'
              : info?.usageLimitReached
              ? 'Usage limit reached'
              : 'Link not available'}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {error || 'Ask the folder owner to generate a new protected share link.'}
          </p>
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#6172d4] text-white text-sm font-medium hover:bg-[#5263c7] transition"
          >
            Go to My Space
            <ArrowRight size={15} />
          </Link>
        </div>
        <ThemeFooterButton resolvedTheme={resolvedTheme} onToggle={toggleTheme} />
      </div>
    );
  }

  // Sign-in required gate
  if (info.requireAuth && !user) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-between bg-[#f6f6f7] dark:bg-slate-950 px-4 py-8">
        <div className="h-8" />
        <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-8 text-center space-y-4">
          <div className="flex items-center justify-center gap-2 mb-2">
            <img src={assetUrl('logo.png')} alt="My Space" className="w-8 h-8 object-contain" />
            <span className="text-lg font-bold text-slate-900 dark:text-white">My Space</span>
          </div>
          <div className="mx-auto w-12 h-12 rounded-2xl bg-indigo-50 dark:bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
            <ShieldAlert size={24} />
          </div>
          <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">
            Sign in required
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            <span className="font-medium text-slate-800 dark:text-slate-200">{info.ownerName}</span>{' '}
            shared <span className="font-medium text-slate-800 dark:text-slate-200">“{info.folderName}”</span>{' '}
            and requires a My Space account to view it.
          </p>
          <Link
            to="/"
            className="inline-flex items-center justify-center gap-1.5 w-full py-2.5 px-4 rounded-md bg-[#6172d4] hover:bg-[#5263c7] text-white text-sm font-medium transition"
          >
            Sign in to My Space
            <ArrowRight size={15} />
          </Link>
        </div>
        <ThemeFooterButton resolvedTheme={resolvedTheme} onToggle={toggleTheme} />
      </div>
    );
  }

  // Password Unlock Gate
  if (!shareJwt) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-between bg-[#f6f6f7] dark:bg-slate-950 px-4 py-8">
        <div className="h-8" />
        <div className="w-full max-w-[440px] bg-white dark:bg-slate-900 rounded-xl border border-slate-200/90 dark:border-slate-800 shadow-xs px-8 py-9 space-y-6">
          <div className="flex items-center gap-2.5">
            <img src={assetUrl('logo.png')} alt="My Space" className="w-9 h-9 object-contain" />
            <span className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
              My Space
            </span>
          </div>

          <div className="flex items-start gap-3 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800">
            <img src={assetUrl('icons/folder.svg')} alt="" className="w-9 h-9 shrink-0" />
            <div className="min-w-0">
              <p className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                {info.folderName}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Shared by {info.ownerName} • <PermissionLabel permission={info.permission} />
              </p>
              {info.expiresAt && (
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Expires {formatDateTime(info.expiresAt)}
                </p>
              )}
            </div>
          </div>

          <form onSubmit={handleUnlock} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Link Password
              </label>
              <div className="relative">
                <KeyRound
                  size={15}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                />
                <input
                  type="password"
                  required
                  autoFocus
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password to unlock folder"
                  className="w-full pl-9 pr-3 py-2 rounded-md border border-slate-300/90 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-[#6172d4]/25 focus:border-[#6172d4]"
                />
              </div>
            </div>

            {error && (
              <div className="p-2.5 rounded-md bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 text-xs text-rose-700 dark:text-rose-300">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={unlocking}
              className="w-full flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-md bg-[#6172d4] hover:bg-[#5263c7] text-white text-sm font-medium disabled:opacity-50 transition cursor-pointer"
            >
              <Lock size={15} />
              {unlocking ? 'Unlocking...' : 'Unlock Shared Folder'}
            </button>
          </form>
        </div>

        <ThemeFooterButton resolvedTheme={resolvedTheme} onToggle={toggleTheme} />
      </div>
    );
  }

  // Unlocked Shared Folder Workspace
  const canUpload = contents?.permission === 'UPLOAD' || contents?.permission === 'EDIT';
  const canEdit = contents?.permission === 'EDIT';
  const canDownload = contents?.allowDownload ?? info.allowDownload;

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 transition-colors">
      <input
        ref={fileInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => handleUpload(e.target.files)}
      />
      <input
        ref={folderInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => handleImportFolder(e.target.files)}
      />

      {/* Top Shared Bar */}
      <header className="sticky top-0 z-20 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-6 py-3.5">
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Link to="/" className="flex items-center gap-2 shrink-0">
              <img src={assetUrl('logo.png')} alt="My Space" className="w-8 h-8 object-contain" />
              <span className="text-base font-bold text-slate-900 dark:text-white hidden sm:inline">
                My Space
              </span>
            </Link>
            <span className="text-slate-300 dark:text-slate-700">/</span>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                  {contents?.rootFolderName ?? info.folderName}
                </h1>
                <span className="px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 text-[11px] font-semibold shrink-0">
                  <PermissionLabel permission={contents?.permission ?? info.permission} />
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Shared by {contents?.ownerName ?? info.ownerName}
                {!canDownload ? ' • Downloads disabled' : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {canUpload && (
              <>
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 transition cursor-pointer"
                >
                  <Upload size={14} />
                  Upload Files
                </button>
                <button
                  onClick={() => folderInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-medium hover:bg-slate-200 dark:hover:bg-slate-700 transition cursor-pointer"
                >
                  <FolderUp size={14} />
                  Import Folder
                </button>
                <button
                  onClick={() => setShowNewFolder(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-medium hover:bg-slate-200 dark:hover:bg-slate-700 transition cursor-pointer"
                >
                  <FolderPlus size={14} />
                  New Folder
                </button>
              </>
            )}

            <button
              type="button"
              onClick={toggleTheme}
              title={resolvedTheme === 'dark' ? 'Light mode' : 'Dark mode'}
              className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-500 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              {resolvedTheme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
            </button>

            <Link
              to="/"
              className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              {user ? 'Open My Space' : 'Sign In'}
            </Link>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-6xl w-full mx-auto p-6 space-y-6">
        {/* Scoped Breadcrumbs */}
        {contents && (
          <div className="flex items-center flex-wrap gap-1 text-sm">
            {contents.breadcrumbs.map((bc, idx) => {
              const isLast = idx === contents.breadcrumbs.length - 1;
              return (
                <React.Fragment key={bc.id}>
                  {idx > 0 && <ChevronRight size={15} className="text-slate-400" />}
                  <button
                    onClick={() =>
                      setActiveSubfolderId(bc.id === contents.rootFolderId ? null : bc.id)
                    }
                    className={`px-2.5 py-1 rounded-lg font-medium transition cursor-pointer ${
                      isLast
                        ? 'text-slate-900 dark:text-slate-100 bg-slate-200/70 dark:bg-slate-800'
                        : 'text-slate-500 dark:text-slate-400 hover:bg-slate-200/50 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    {bc.name}
                  </button>
                </React.Fragment>
              );
            })}
          </div>
        )}

        {loadingContents ? (
          <div className="flex items-center justify-center py-20 text-slate-400 gap-2">
            <Loader2 size={22} className="animate-spin text-indigo-600" />
            <span className="text-sm">Loading shared contents...</span>
          </div>
        ) : contents ? (
          <div className="space-y-6">
            {/* Subfolders */}
            {contents.folders.length > 0 && (
              <section className="space-y-3">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Folders ({contents.folders.length})
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3.5">
                  {contents.folders.map((folder) => (
                    <div
                      key={folder.id}
                      onClick={() => setActiveSubfolderId(folder.id)}
                      className="group flex items-center justify-between gap-3 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 px-4 py-3.5 hover:border-indigo-300 dark:hover:border-indigo-500/60 transition cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <FolderBadgeIcon size={24} />
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-800 dark:text-slate-100 truncate">
                            {folder.name}
                          </p>
                          <p className="text-[11px] text-slate-400">
                            {formatShortDate(folder.createdAt)}
                          </p>
                        </div>
                      </div>
                      {canEdit && (
                        <button
                          onClick={async (e) => {
                            e.stopPropagation();
                            if (!token || !shareJwt) return;
                            try {
                              await api.deleteFolderOnSharedLink(token, shareJwt, folder.id);
                              notify('success', `Removed folder “${folder.name}”`);
                              await loadContents(shareJwt, activeSubfolderId);
                            } catch (err) {
                              notify('error', err instanceof Error ? err.message : 'Delete failed');
                            }
                          }}
                          title="Delete folder"
                          className="p-1.5 rounded-lg text-slate-400 opacity-0 group-hover:opacity-100 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/15 cursor-pointer"
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Files */}
            {contents.files.length > 0 && (
              <section className="space-y-3">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Files ({contents.files.length})
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                  {contents.files.map((file) => (
                    <div
                      key={file.id}
                      onClick={() => setPreviewFile(file)}
                      className="group flex flex-col justify-between bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-3 hover:border-indigo-300 dark:hover:border-indigo-500/60 transition cursor-pointer"
                    >
                      <div className="mb-3">
                        <FileCardThumbnail
                          file={file}
                          fetchPreview={fetchSharedPreview}
                          cachePrefix={`share-${token}`}
                        />
                      </div>
                      <div className="min-w-0 px-1 mb-2.5">
                        <p className="text-sm font-semibold text-slate-800 dark:text-slate-100 truncate">
                          {file.originalName}
                        </p>
                        <p className="text-xs text-slate-400 mt-0.5">
                          {formatBytes(file.sizeBytes)} • {formatShortDate(file.createdAt)}
                        </p>
                      </div>
                      <div
                        className="flex items-center justify-end gap-1 pt-2 border-t border-slate-100 dark:border-slate-800"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          onClick={() => setPreviewFile(file)}
                          title="Preview"
                          className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-500/15 cursor-pointer"
                        >
                          <Eye size={15} />
                        </button>
                        {canDownload && (
                          <button
                            onClick={async () => {
                              if (!token || !shareJwt) return;
                              try {
                                await api.downloadFromSharedLink(token, shareJwt, file);
                              } catch (err) {
                                notify(
                                  'error',
                                  err instanceof Error ? err.message : 'Download failed'
                                );
                              }
                            }}
                            title="Download"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-500/15 cursor-pointer"
                          >
                            <Download size={15} />
                          </button>
                        )}
                        {canEdit && (
                          <>
                            <button
                              onClick={() => setRenameFile(file)}
                              title="Rename"
                              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              <Pencil size={15} />
                            </button>
                            <button
                              onClick={async () => {
                                if (!token || !shareJwt) return;
                                try {
                                  await api.deleteFileOnSharedLink(token, shareJwt, file.id);
                                  notify('success', `Deleted “${file.originalName}”`);
                                  await loadContents(shareJwt, activeSubfolderId);
                                } catch (err) {
                                  notify(
                                    'error',
                                    err instanceof Error ? err.message : 'Delete failed'
                                  );
                                }
                              }}
                              title="Delete"
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/15 cursor-pointer"
                            >
                              <Trash2 size={15} />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {contents.folders.length === 0 && contents.files.length === 0 && (
              <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/60 p-12 text-center space-y-2">
                <h3 className="text-base font-semibold text-slate-800 dark:text-slate-100">
                  This shared folder is empty
                </h3>
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  {canUpload
                    ? 'Use the Upload Files or New Folder buttons above to contribute.'
                    : 'No files have been added to this folder yet.'}
                </p>
              </div>
            )}
          </div>
        ) : null}
      </main>

      {/* Upload Progress */}
      {uploadProgress !== null && (
        <div className="fixed bottom-5 right-5 z-40 w-72 bg-white dark:bg-slate-900 rounded-2xl shadow-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold">
            <span>Uploading...</span>
            <span className="text-indigo-600 dark:text-indigo-400">{uploadProgress}%</span>
          </div>
          <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div className="h-full bg-indigo-600" style={{ width: `${uploadProgress}%` }} />
          </div>
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div
          className={`fixed bottom-5 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl shadow-lg text-sm font-medium ${
            toast.type === 'success'
              ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
              : 'bg-rose-600 text-white'
          }`}
        >
          {toast.text}
        </div>
      )}

      {/* Modals */}
      <PreviewModal
        file={previewFile}
        onClose={() => setPreviewFile(null)}
        canDownload={canDownload}
        fetchPreview={fetchSharedPreview}
        onDownload={async (file) => {
          if (!token || !shareJwt) return;
          await api.downloadFromSharedLink(token, shareJwt, file);
        }}
      />

      <TextPromptModal
        open={showNewFolder}
        title="New Subfolder"
        placeholder="Folder name"
        confirmLabel="Create"
        onClose={() => setShowNewFolder(false)}
        onSubmit={async (name) => {
          if (!token || !shareJwt) return;
          await api.createSubfolderOnSharedLink(token, shareJwt, name, activeSubfolderId);
          notify('success', `Folder “${name}” created`);
          await loadContents(shareJwt, activeSubfolderId);
        }}
      />

      <TextPromptModal
        open={renameFile !== null}
        title="Rename File"
        placeholder="New file name"
        confirmLabel="Save"
        initialValue={renameFile?.originalName ?? ''}
        onClose={() => setRenameFile(null)}
        onSubmit={async (name) => {
          if (!token || !shareJwt || !renameFile) return;
          await api.renameFileOnSharedLink(token, shareJwt, renameFile.id, name);
          notify('success', 'Renamed successfully');
          await loadContents(shareJwt, activeSubfolderId);
        }}
      />
    </div>
  );
}

function PermissionLabel({ permission }: { permission: string }) {
  if (permission === 'EDIT') return <>Editor</>;
  if (permission === 'UPLOAD') return <>Contributor (Can Upload)</>;
  return <>View Only</>;
}

function ThemeFooterButton({
  resolvedTheme,
  onToggle,
}: {
  resolvedTheme: 'light' | 'dark';
  onToggle: () => void;
}) {
  return (
    <div className="pt-6">
      <button
        type="button"
        onClick={onToggle}
        className="inline-flex items-center gap-2 px-3.5 py-2 rounded-full border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white shadow-xs transition cursor-pointer"
      >
        {resolvedTheme === 'dark' ? (
          <>
            <Sun size={14} className="text-amber-400" />
            <span>Light mode</span>
          </>
        ) : (
          <>
            <Moon size={14} className="text-indigo-500" />
            <span>Dark mode</span>
          </>
        )}
      </button>
    </div>
  );
}
