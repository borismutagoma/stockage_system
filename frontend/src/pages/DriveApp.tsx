import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDownAZ,
  Calendar,
  ChevronRight,
  Download,
  Eye,
  FolderInput,
  FolderPlus,
  FolderUp,
  Home,
  LayoutGrid,
  List,
  Loader2,
  LogOut,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Settings,
  Share2,
  SlidersHorizontal,
  Star,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import { resetDemoSandbox } from '../api/demoSandbox';
import {
  FileCardThumbnail,
  FileTypeIcon,
  FolderBadgeIcon,
  getFileVisualInfo,
} from '../components/FileIcon';
import { ImportFolderModal } from '../components/ImportFolderModal';
import { MoveModal, SettingsModal, SpaceModal, TextPromptModal } from '../components/Modals';
import { PreviewModal } from '../components/PreviewModal';
import { ShareFolderModal } from '../components/ShareFolderModal';
import { useAuth } from '../context/AuthContext';
import type {
  FileItem,
  FolderContents,
  FolderItem,
  SharedFolderContents,
  SharedWithMeItem,
  SpaceColor,
  SpaceItem,
  TrashResponse,
} from '../types';
import {
  extractFromDataTransfer,
  extractFromFolderInput,
  type ExtractedUploadPayload,
} from '../utils/folderDrop';
import { formatBytes, formatDateTime, formatShortDate } from '../utils/format';
import { assetUrl, IS_DEMO_SANDBOX } from '../utils/env';
import { getSpaceDotClass } from '../utils/spaceColors';

type NavTab = 'drive' | 'shared' | 'starred' | 'trash';
type ViewMode = 'grid' | 'list';

const CATEGORIES = [
  { id: 'all', label: 'All Types' },
  { id: 'image', label: 'Images' },
  { id: 'document', label: 'Documents' },
  { id: 'video', label: 'Videos' },
  { id: 'audio', label: 'Audio' },
  { id: 'archive', label: 'Archives' },
];

export function DriveApp() {
  const { user, logout, refreshProfile } = useAuth();

  // Spaces & Navigation state
  const [spaces, setSpaces] = useState<SpaceItem[]>([]);
  const [activeSpaceId, setActiveSpaceId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<NavTab>('drive');
  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [sortBy, setSortBy] = useState<'createdAt' | 'name' | 'size'>('createdAt');
  const [sortDir, setSortDir] = useState<'desc' | 'asc'>('desc');

  // Search & Date filters
  const [searchQuery, setSearchQuery] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [category, setCategory] = useState('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  // Data state
  const [folderData, setFolderData] = useState<FolderContents | null>(null);
  const [starredFiles, setStarredFiles] = useState<FileItem[]>([]);
  const [searchResults, setSearchResults] = useState<FileItem[] | null>(null);
  const [trashData, setTrashData] = useState<TrashResponse>({ folders: [], files: [] });
  const [sharedWithMe, setSharedWithMe] = useState<SharedWithMeItem[]>([]);
  const [activeSharedRootId, setActiveSharedRootId] = useState<string | null>(null);
  const [activeSharedSubId, setActiveSharedSubId] = useState<string | null>(null);
  const [sharedContents, setSharedContents] = useState<SharedFolderContents | null>(null);
  const [loading, setLoading] = useState(false);

  // Upload & Drag-and-Drop state
  const [isDragging, setIsDragging] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [uploadLabel, setUploadLabel] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);

  // Enable directory picker attributes cleanly without TS JSX warnings
  useEffect(() => {
    const el = folderInputRef.current;
    if (el) {
      el.setAttribute('webkitdirectory', '');
      el.setAttribute('directory', '');
    }
  }, []);

  // Modals & Toasts
  const [previewFile, setPreviewFile] = useState<FileItem | null>(null);
  const [previewSharedRootId, setPreviewSharedRootId] = useState<string | null>(null);
  const [showNewFolder, setShowNewFolder] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [shareTarget, setShareTarget] = useState<FolderItem | null>(null);
  const [showSpaceModal, setShowSpaceModal] = useState(false);
  const [editingSpace, setEditingSpace] = useState<SpaceItem | null>(null);
  const [pendingFolderImport, setPendingFolderImport] = useState<ExtractedUploadPayload | null>(null);
  const [renameTarget, setRenameTarget] = useState<
    { type: 'folder'; item: FolderItem } | { type: 'file'; item: FileItem } | null
  >(null);
  const [moveTarget, setMoveTarget] = useState<
    { type: 'folder'; item: FolderItem } | { type: 'file'; item: FileItem } | null
  >(null);
  const [allFolders, setAllFolders] = useState<FolderItem[]>([]);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const notify = useCallback((type: 'success' | 'error', text: string) => {
    setToast({ type, text });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  const loadSpaces = useCallback(async () => {
    try {
      const list = await api.listSpaces();
      setSpaces(list);
      setActiveSpaceId((curr) => {
        if (curr && list.some((s) => s.id === curr)) return curr;
        const home = list.find((s) => s.defaultSpace) ?? list[0];
        return home ? home.id : null;
      });
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to load spaces');
    }
  }, [notify]);

  useEffect(() => {
    loadSpaces();
  }, [loadSpaces]);

  const activeSpace = spaces.find((s) => s.id === activeSpaceId) ?? spaces[0] ?? null;

  const hasActiveSearchOrFilters =
    activeTab === 'drive' &&
    (searchQuery.trim() !== '' || category !== 'all' || fromDate !== '' || toDate !== '');

  const loadData = useCallback(async () => {
    if (activeTab === 'drive' && !activeSpaceId && !currentFolderId) {
      return;
    }
    setLoading(true);
    try {
      if (activeTab === 'drive') {
        if (hasActiveSearchOrFilters) {
          const results = await api.searchFiles({
            spaceId: activeSpaceId ?? undefined,
            q: searchQuery.trim() || undefined,
            from: fromDate || undefined,
            to: toDate || undefined,
            category,
            sortBy,
            sortDir,
          });
          setSearchResults(results);
        } else {
          setSearchResults(null);
          const data = await api.getFolderContents(
            currentFolderId,
            sortBy,
            sortDir,
            activeSpaceId
          );
          setFolderData(data);
        }
      } else if (activeTab === 'shared') {
        if (activeSharedRootId) {
          setSharedContents(await api.getMemberSharedContents(activeSharedRootId, activeSharedSubId));
        } else {
          setSharedContents(null);
          setSharedWithMe(await api.listSharedWithMe());
        }
      } else if (activeTab === 'starred') {
        setStarredFiles(await api.getStarred());
      } else if (activeTab === 'trash') {
        setTrashData(await api.getTrash());
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to load files');
    } finally {
      setLoading(false);
    }
  }, [
    activeTab,
    activeSpaceId,
    currentFolderId,
    activeSharedRootId,
    activeSharedSubId,
    sortBy,
    sortDir,
    fromDate,
    toDate,
    category,
    searchQuery,
    hasActiveSearchOrFilters,
    notify,
  ]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadData();
    }, searchQuery ? 200 : 0);
    return () => clearTimeout(timer);
  }, [loadData, searchQuery]);

  // Actions
  const uploadPayload = async (
    files: File[],
    relativePaths?: string[],
    rootFolderName?: string,
    targetOverride?: { spaceId: string | null; folderId: string | null }
  ) => {
    if (files.length === 0) return;

    const batchSize = 25;
    const total = files.length;
    const isFolderImport = Boolean(
      rootFolderName || relativePaths?.some((p) => p.includes('/'))
    );
    const labelBase = isFolderImport
      ? `folder “${rootFolderName || 'Imported Folder'}” (${total} file${total > 1 ? 's' : ''})`
      : total === 1
      ? files[0].name
      : `${total} files`;

    setUploadLabel(labelBase);
    setUploadProgress(0);
    try {
      for (let start = 0; start < total; start += batchSize) {
        const batchFiles = files.slice(start, start + batchSize);
        const batchPaths = relativePaths ? relativePaths.slice(start, start + batchSize) : undefined;
        const onBatchProgress = (pct: number) => {
          const completedBefore = start / total;
          const batchWeight = batchFiles.length / total;
          setUploadProgress(
            Math.min(100, Math.round((completedBefore + (pct / 100) * batchWeight) * 100))
          );
        };

        if (!targetOverride && activeTab === 'shared' && activeSharedRootId) {
          await api.uploadToMemberFolder(
            activeSharedRootId,
            batchFiles,
            activeSharedSubId,
            onBatchProgress,
            batchPaths
          );
        } else {
          const targetSpace = targetOverride ? targetOverride.spaceId : activeSpaceId;
          const targetFolder = targetOverride
            ? targetOverride.folderId
            : activeTab === 'drive'
            ? currentFolderId
            : null;
          await api.uploadFiles(batchFiles, targetFolder, onBatchProgress, batchPaths, targetSpace);
        }
      }

      notify(
        'success',
        isFolderImport
          ? `Imported ${labelBase}`
          : `Uploaded ${total} file${total > 1 ? 's' : ''}`
      );
      if (targetOverride && targetOverride.spaceId) {
        setActiveTab('drive');
        setActiveSpaceId(targetOverride.spaceId);
        setCurrentFolderId(targetOverride.folderId);
      }
      await Promise.all([loadData(), loadSpaces(), refreshProfile()]);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploadProgress(null);
      setUploadLabel('');
      if (fileInputRef.current) fileInputRef.current.value = '';
      if (folderInputRef.current) folderInputRef.current.value = '';
    }
  };

  const handleUpload = async (fileList: File[] | FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    await uploadPayload(Array.from(fileList));
  };

  const handleImportFolder = (fileList: FileList | null) => {
    const extracted = extractFromFolderInput(fileList);
    if (folderInputRef.current) folderInputRef.current.value = '';
    if (extracted.files.length === 0) {
      notify('error', 'The selected folder has no files to import');
      return;
    }
    // Ask the user which Space (and optional subfolder) to place the imported folder into
    setPendingFolderImport(extracted);
  };

  const handleSaveSpace = async (name: string, color: SpaceColor) => {
    if (editingSpace) {
      await api.updateSpace(editingSpace.id, { name, color });
      notify('success', `Space “${name}” updated`);
    } else {
      const created = await api.createSpace(name, color);
      setActiveSpaceId(created.id);
      setActiveTab('drive');
      setCurrentFolderId(null);
      notify('success', `Space “${name}” created`);
    }
    await loadSpaces();
  };

  const handleDeleteSpace = async (space: SpaceItem) => {
    if (space.defaultSpace) return;
    try {
      await api.deleteSpace(space.id);
      notify('success', `Space “${space.name}” removed (items moved to Trash)`);
      if (activeSpaceId === space.id) {
        const home = spaces.find((s) => s.defaultSpace);
        setActiveSpaceId(home ? home.id : null);
        setCurrentFolderId(null);
      }
      await Promise.all([loadSpaces(), loadData()]);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not delete space');
    }
  };

  const handleCreateFolder = async (name: string) => {
    if (activeTab === 'shared' && activeSharedRootId) {
      await api.createSubfolderInMemberFolder(activeSharedRootId, name, activeSharedSubId);
      notify('success', `Folder “${name}” created`);
      await loadData();
      return;
    }
    const parentId = activeTab === 'drive' ? currentFolderId : null;
    await api.createFolder(name, parentId, activeSpaceId);
    notify('success', `Folder “${name}” created`);
    if (activeTab !== 'drive') {
      setActiveTab('drive');
      setCurrentFolderId(null);
    } else {
      await loadData();
    }
  };

  const handleRename = async (newName: string) => {
    if (!renameTarget) return;
    if (activeTab === 'shared' && activeSharedRootId && renameTarget.type === 'file') {
      await api.renameFileInMemberFolder(activeSharedRootId, renameTarget.item.id, newName);
    } else if (renameTarget.type === 'folder') {
      await api.updateFolder(renameTarget.item.id, { name: newName });
    } else {
      await api.updateFile(renameTarget.item.id, { name: newName });
    }
    notify('success', 'Renamed successfully');
    await loadData();
  };

  const openMoveModal = async (
    target: { type: 'folder'; item: FolderItem } | { type: 'file'; item: FileItem }
  ) => {
    try {
      const folders = await api.listAllFolders();
      setAllFolders(folders);
      setMoveTarget(target);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not load folders');
    }
  };

  const handleMove = async (targetSpaceId: string | null, targetFolderId: string | null) => {
    if (!moveTarget) return;
    if (moveTarget.type === 'folder') {
      await api.updateFolder(moveTarget.item.id, {
        move: true,
        parentId: targetFolderId,
        spaceId: targetSpaceId,
      });
    } else {
      await api.updateFile(moveTarget.item.id, {
        move: true,
        folderId: targetFolderId,
        spaceId: targetSpaceId,
      });
    }
    notify('success', 'Moved successfully');
    await Promise.all([loadData(), loadSpaces()]);
  };

  const handleToggleStar = async (file: FileItem) => {
    try {
      await api.updateFile(file.id, { starred: !file.starred });
      await loadData();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to update star');
    }
  };

  const handleDeleteFile = async (file: FileItem) => {
    try {
      await api.deleteFile(file.id);
      notify('success', `Moved “${file.originalName}” to Trash`);
      await loadData();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to delete file');
    }
  };

  const handleDeleteFolder = async (folder: FolderItem) => {
    try {
      await api.deleteFolder(folder.id);
      notify('success', `Moved folder “${folder.name}” to Trash`);
      await loadData();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to delete folder');
    }
  };

  const handleDownload = async (file: FileItem) => {
    try {
      await api.downloadFile(file);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Download failed');
    }
  };

  const applyDatePreset = (days: number | 'today' | 'clear') => {
    if (days === 'clear') {
      setFromDate('');
      setToDate('');
      return;
    }
    const now = new Date();
    const toStr = now.toISOString().slice(0, 10);
    if (days === 'today') {
      setFromDate(toStr);
      setToDate(toStr);
    } else {
      const from = new Date(now);
      from.setDate(from.getDate() - days);
      setFromDate(from.toISOString().slice(0, 10));
      setToDate(toStr);
    }
  };

  // Drag & Drop Handlers
  const onDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    if (!isDragging) setIsDragging(true);
  };
  const onDragLeave = (e: React.DragEvent) => {
    if (e.currentTarget === e.target) setIsDragging(false);
  };
  const onDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    try {
      const extracted = await extractFromDataTransfer(e.dataTransfer);
      if (extracted.files.length === 0) return;

      const droppedFolder = Boolean(
        extracted.rootFolderName || extracted.relativePaths.some((p) => p.includes('/'))
      );

      if (droppedFolder && activeTab !== 'shared') {
        // Ask the user which Space to place the dropped folder into
        setPendingFolderImport(extracted);
      } else {
        await uploadPayload(extracted.files, extracted.relativePaths, extracted.rootFolderName);
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not read dropped folder');
    }
  };

  const usedPercent = user
    ? Math.min(100, Math.round((user.storageUsedBytes / Math.max(1, user.storageQuotaBytes)) * 100))
    : 0;

  const renderFileCard = (file: FileItem) => (
    <div
      key={file.id}
      onClick={() => setPreviewFile(file)}
      className="group relative flex flex-col justify-between bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 p-3 hover:border-indigo-300 dark:hover:border-indigo-500/60 hover:shadow-md hover:shadow-indigo-500/5 transition cursor-pointer"
    >
      {/* Visual Artwork / Thumbnail Header */}
      <div className="relative mb-3">
        <FileCardThumbnail file={file} />
        <button
          onClick={(e) => {
            e.stopPropagation();
            handleToggleStar(file);
          }}
          title={file.starred ? 'Remove star' : 'Star file'}
          className={`absolute top-2 right-2 p-1.5 rounded-lg backdrop-blur-xs transition cursor-pointer ${
            file.starred
              ? 'text-amber-500 bg-white/90 dark:bg-slate-900/90 shadow-xs'
              : 'text-slate-400 bg-white/80 dark:bg-slate-900/80 opacity-0 group-hover:opacity-100 hover:text-amber-500'
          }`}
        >
          <Star size={14} className={file.starred ? 'fill-amber-400' : ''} />
        </button>
      </div>

      {/* File Info */}
      <div className="min-w-0 px-1 mb-2.5">
        <p
          className="text-sm font-semibold text-slate-800 dark:text-slate-100 truncate"
          title={file.originalName}
        >
          {file.originalName}
        </p>
        <p className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">
          {formatBytes(file.sizeBytes)} • {formatShortDate(file.createdAt)}
        </p>
      </div>

      {/* Quick Actions */}
      <div
        className="flex items-center justify-end gap-1 pt-2 border-t border-slate-100 dark:border-slate-800"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          onClick={() => setPreviewFile(file)}
          title="Preview"
          className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-500/15 transition cursor-pointer"
        >
          <Eye size={15} />
        </button>
        <button
          onClick={() => handleDownload(file)}
          title="Download"
          className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-500/15 transition cursor-pointer"
        >
          <Download size={15} />
        </button>
        <button
          onClick={() => setRenameTarget({ type: 'file', item: file })}
          title="Rename"
          className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
        >
          <Pencil size={15} />
        </button>
        <button
          onClick={() => openMoveModal({ type: 'file', item: file })}
          title="Move to folder"
          className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
        >
          <FolderInput size={15} />
        </button>
        <button
          onClick={() => handleDeleteFile(file)}
          title="Move to Trash"
          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/15 transition cursor-pointer"
        >
          <Trash2 size={15} />
        </button>
      </div>
    </div>
  );

  const renderFileRow = (file: FileItem) => {
    const visual = getFileVisualInfo(file);
    return (
      <tr
        key={file.id}
        onClick={() => setPreviewFile(file)}
        className="group hover:bg-indigo-50/40 dark:hover:bg-indigo-500/10 transition cursor-pointer"
      >
        <td className="py-3 pl-4 pr-3">
          <div className="flex items-center gap-3 min-w-0">
            <FileTypeIcon file={file} size={22} />
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-sm font-medium text-slate-800 dark:text-slate-100 truncate max-w-xs sm:max-w-md">
                {file.originalName}
              </span>
              <span
                className={`px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0 ${visual.badgeClass}`}
              >
                {visual.badge}
              </span>
            </div>
          </div>
        </td>
        <td className="py-3 px-3 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
          {formatDateTime(file.createdAt)}
        </td>
        <td className="py-3 px-3 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
          {formatBytes(file.sizeBytes)}
        </td>
        <td className="py-3 pl-3 pr-4 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
          <div className="inline-flex items-center gap-1">
            <button
              onClick={() => handleToggleStar(file)}
              title={file.starred ? 'Unstar' : 'Star'}
              className={`p-1.5 rounded-lg cursor-pointer ${
                file.starred
                  ? 'text-amber-500'
                  : 'text-slate-400 hover:text-amber-500 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Star size={15} className={file.starred ? 'fill-amber-400' : ''} />
            </button>
            <button
              onClick={() => handleDownload(file)}
              title="Download"
              className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-500/15 cursor-pointer"
            >
              <Download size={15} />
            </button>
            <button
              onClick={() => setRenameTarget({ type: 'file', item: file })}
              title="Rename"
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Pencil size={15} />
            </button>
            <button
              onClick={() => openMoveModal({ type: 'file', item: file })}
              title="Move"
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <FolderInput size={15} />
            </button>
            <button
              onClick={() => handleDeleteFile(file)}
              title="Move to Trash"
              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/15 cursor-pointer"
            >
              <Trash2 size={15} />
            </button>
          </div>
        </td>
      </tr>
    );
  };

  const renderFilesCollection = (files: FileItem[]) => {
    if (viewMode === 'grid') {
      return (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-4">
          {files.map(renderFileCard)}
        </div>
      );
    }
    return (
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-100 dark:border-slate-800 text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              <th className="py-3 pl-4 pr-3">Name</th>
              <th className="py-3 px-3">Date Added</th>
              <th className="py-3 px-3">Size</th>
              <th className="py-3 pl-3 pr-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {files.map(renderFileRow)}
          </tbody>
        </table>
      </div>
    );
  };

  return (
    <div
      className="min-h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 transition-colors"
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      {/* Hidden multi-file & whole-folder pickers */}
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

      {/* Full-window drag overlay */}
      {isDragging && (
        <div className="fixed inset-0 z-50 bg-indigo-600/15 dark:bg-indigo-500/20 backdrop-blur-xs border-4 border-dashed border-indigo-500 flex items-center justify-center pointer-events-none">
          <div className="bg-white dark:bg-slate-900 px-8 py-6 rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 flex flex-col items-center gap-2">
            <div className="p-3.5 rounded-2xl bg-indigo-50 dark:bg-indigo-500/15 text-indigo-600 dark:text-indigo-400">
              <Upload size={30} />
            </div>
            <p className="text-lg font-bold text-slate-900 dark:text-slate-100">
              Drop files or a whole folder to import
            </p>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Saving into{' '}
              <span className="font-medium text-indigo-600 dark:text-indigo-400">
                {activeTab === 'drive' && folderData?.currentFolder
                  ? folderData.currentFolder.name
                  : activeTab === 'shared' && sharedContents
                  ? sharedContents.currentFolder.name
                  : 'My Space'}
              </span>
            </p>
          </div>
        </div>
      )}

      {/* Sidebar */}
      <aside className="w-64 shrink-0 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 flex flex-col justify-between p-4 transition-colors">
        <div className="space-y-6">
          {/* Brand */}
          <div className="flex items-center gap-2.5 px-2 pt-1">
            <img
              src={assetUrl('logo.png')}
              alt="My Space Logo"
              className="w-9 h-9 object-contain shrink-0 select-none"
            />
            <div>
              <h1 className="text-base font-bold tracking-tight text-slate-900 dark:text-slate-100 leading-none">
                My Space
              </h1>
              <span className="text-[11px] text-slate-400 dark:text-slate-500">Personal Cloud Drive</span>
            </div>
          </div>

          {/* Primary Actions */}
          <div className="space-y-2">
            <button
              onClick={() => fileInputRef.current?.click()}
              className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700 transition shadow-sm shadow-indigo-600/20 cursor-pointer"
            >
              <Upload size={17} />
              Upload Files
            </button>
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => folderInputRef.current?.click()}
                className="flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-medium hover:bg-slate-200/80 dark:hover:bg-slate-700/80 transition cursor-pointer"
              >
                <FolderUp size={15} />
                Import Folder
              </button>
              <button
                onClick={() => setShowNewFolder(true)}
                className="flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-medium hover:bg-slate-200/80 dark:hover:bg-slate-700/80 transition cursor-pointer"
              >
                <FolderPlus size={15} />
                New Folder
              </button>
            </div>
          </div>

          {/* Spaces Section (Minimalistic) */}
          <div className="space-y-1">
            <div className="flex items-center justify-between px-2.5 pb-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                Spaces
              </span>
              <button
                type="button"
                onClick={() => {
                  setEditingSpace(null);
                  setShowSpaceModal(true);
                }}
                title="Create new space"
                className="p-1 rounded-md text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
              >
                <Plus size={14} />
              </button>
            </div>

            <div className="space-y-0.5 max-h-48 overflow-y-auto pr-0.5">
              {spaces.map((space) => {
                const active = activeTab === 'drive' && activeSpaceId === space.id;
                return (
                  <div
                    key={space.id}
                    onClick={() => {
                      setActiveSpaceId(space.id);
                      setActiveTab('drive');
                      setCurrentFolderId(null);
                      setSearchResults(null);
                    }}
                    className={`group flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-sm font-medium transition cursor-pointer ${
                      active
                        ? 'bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300'
                        : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {space.defaultSpace ? (
                        <Home
                          size={16}
                          className={
                            active
                              ? 'text-indigo-600 dark:text-indigo-400 shrink-0'
                              : 'text-slate-400 dark:text-slate-500 shrink-0'
                          }
                        />
                      ) : (
                        <span
                          className={`w-2.5 h-2.5 rounded-full shrink-0 ml-0.5 ${getSpaceDotClass(
                            space.color
                          )}`}
                        />
                      )}
                      <span className="truncate">{space.name}</span>
                    </div>

                    {!space.defaultSpace && (
                      <div
                        className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setEditingSpace(space);
                            setShowSpaceModal(true);
                          }}
                          title="Edit space"
                          className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-white/70 dark:hover:bg-slate-700 cursor-pointer"
                        >
                          <Pencil size={12} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteSpace(space)}
                          title="Delete space"
                          className="p-1 rounded-md text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/15 cursor-pointer"
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Secondary Navigation */}
          <nav className="space-y-1 pt-2 border-t border-slate-100 dark:border-slate-800">
            {[
              { id: 'shared' as NavTab, label: 'Shared with me', icon: Users },
              { id: 'starred' as NavTab, label: 'Starred', icon: Star },
              { id: 'trash' as NavTab, label: 'Trash', icon: Trash2 },
            ].map(({ id, label, icon: Icon }) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  onClick={() => {
                    setActiveTab(id);
                    if (id !== 'drive') setSearchResults(null);
                    if (id === 'shared') {
                      setActiveSharedRootId(null);
                      setActiveSharedSubId(null);
                    }
                  }}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition cursor-pointer ${
                    active
                      ? 'bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  <Icon
                    size={18}
                    className={
                      active
                        ? 'text-indigo-600 dark:text-indigo-400'
                        : 'text-slate-400 dark:text-slate-500'
                    }
                  />
                  <span>{label}</span>
                </button>
              );
            })}

            <div className="pt-2 mt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                onClick={() => setShowSettings(true)}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 transition cursor-pointer"
              >
                <Settings size={18} className="text-slate-400 dark:text-slate-500" />
                <span>Settings</span>
              </button>
            </div>
          </nav>
        </div>

        {/* Storage & User Footer */}
        <div className="space-y-3.5 pt-4 border-t border-slate-100 dark:border-slate-800">
          {IS_DEMO_SANDBOX && (
            <div className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl bg-indigo-50/80 dark:bg-indigo-500/10 border border-indigo-200/70 dark:border-indigo-500/25 text-[11px]">
              <span className="font-medium text-indigo-700 dark:text-indigo-300">
                Browser Demo
              </span>
              <button
                type="button"
                onClick={async () => {
                  await resetDemoSandbox();
                  window.location.reload();
                }}
                className="font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
              >
                Reset
              </button>
            </div>
          )}

          {/* Quota */}
          {user && (
            <div className="px-2 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-600 dark:text-slate-300">Storage</span>
                <span className="text-slate-400 dark:text-slate-500">{usedPercent}%</span>
              </div>
              <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${
                    usedPercent > 90
                      ? 'bg-rose-500'
                      : usedPercent > 75
                      ? 'bg-amber-500'
                      : 'bg-indigo-600'
                  }`}
                  style={{ width: `${Math.max(usedPercent, user.storageUsedBytes > 0 ? 3 : 0)}%` }}
                />
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {formatBytes(user.storageUsedBytes)} of {formatBytes(user.storageQuotaBytes)} used
              </p>
            </div>
          )}

          {/* User Profile */}
          {user && (
            <div className="flex items-center justify-between gap-2 p-2 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-full bg-indigo-600 text-white text-xs font-bold flex items-center justify-center shrink-0 uppercase">
                  {user.username.slice(0, 2)}
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                    {user.username}
                  </p>
                  <p className="text-[11px] text-slate-400 dark:text-slate-500 truncate">
                    {user.email}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-0.5 shrink-0">
                <button
                  onClick={() => setShowSettings(true)}
                  title="Settings"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-500/15 transition cursor-pointer"
                >
                  <Settings size={15} />
                </button>
                <button
                  onClick={logout}
                  title="Sign out"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/15 transition cursor-pointer"
                >
                  <LogOut size={15} />
                </button>
              </div>
            </div>
          )}
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 flex flex-col min-w-0">
        {/* Top Toolbar */}
        <header className="sticky top-0 z-20 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-6 py-3.5 space-y-3 transition-colors">
          <div className="flex flex-wrap items-center justify-between gap-3">
            {/* Search Input */}
            {activeTab === 'drive' ? (
              <div className="relative flex-1 min-w-[220px] max-w-xl">
                <Search
                  size={16}
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
                />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search files by name..."
                  className="w-full pl-10 pr-9 py-2 rounded-xl bg-slate-100/90 dark:bg-slate-800/90 border border-transparent text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-950 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 transition"
                />
                {searchQuery && (
                  <button
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                  >
                    <X size={14} />
                  </button>
                )}
              </div>
            ) : (
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                {activeTab === 'starred'
                  ? 'Starred Files'
                  : activeTab === 'shared'
                  ? 'Shared with me'
                  : 'Trash'}
              </h2>
            )}

            {/* Right controls */}
            <div className="flex items-center gap-2">
              {activeTab === 'drive' && (
                <button
                  onClick={() => setShowFilters((s) => !s)}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium border transition cursor-pointer ${
                    showFilters || fromDate || toDate || category !== 'all'
                      ? 'bg-indigo-50 dark:bg-indigo-500/15 border-indigo-200 dark:border-indigo-500/40 text-indigo-700 dark:text-indigo-300'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <SlidersHorizontal size={14} />
                  Date & Filters
                  {(fromDate || toDate || category !== 'all') && (
                    <span className="w-1.5 h-1.5 rounded-full bg-indigo-600 dark:bg-indigo-400" />
                  )}
                </button>
              )}

              {activeTab === 'drive' && (
                <div className="inline-flex items-center gap-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-1.5 text-xs">
                  <ArrowDownAZ size={14} className="text-slate-400" />
                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as 'createdAt' | 'name' | 'size')}
                    className="bg-transparent text-slate-700 dark:text-slate-200 font-medium focus:outline-none cursor-pointer"
                  >
                    <option value="createdAt" className="dark:bg-slate-900">Date Added</option>
                    <option value="name" className="dark:bg-slate-900">Name</option>
                    <option value="size" className="dark:bg-slate-900">Size</option>
                  </select>
                  <button
                    onClick={() => setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'))}
                    className="px-1.5 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 font-semibold cursor-pointer"
                    title="Toggle sort direction"
                  >
                    {sortDir === 'desc' ? '↓' : '↑'}
                  </button>
                </div>
              )}

              {activeTab !== 'trash' && (
                <div className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
                  <button
                    onClick={() => setViewMode('grid')}
                    title="Grid view"
                    className={`p-1.5 rounded-lg transition cursor-pointer ${
                      viewMode === 'grid'
                        ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                  >
                    <LayoutGrid size={15} />
                  </button>
                  <button
                    onClick={() => setViewMode('list')}
                    title="List view"
                    className={`p-1.5 rounded-lg transition cursor-pointer ${
                      viewMode === 'list'
                        ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                  >
                    <List size={15} />
                  </button>
                </div>
              )}

              {activeTab === 'trash' &&
                (trashData.folders.length > 0 || trashData.files.length > 0) && (
                  <button
                    onClick={async () => {
                      await api.emptyTrash();
                      notify('success', 'Trash emptied & storage reclaimed');
                      await Promise.all([loadData(), refreshProfile()]);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 transition cursor-pointer"
                  >
                    <Trash2 size={14} />
                    Empty Trash
                  </button>
                )}
            </div>
          </div>

          {/* Expandable Date & Type Filters */}
          {showFilters && activeTab === 'drive' && (
            <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
              <div className="flex items-center gap-1.5">
                <Calendar size={14} className="text-slate-400" />
                <span className="text-slate-500 dark:text-slate-400 font-medium">From</span>
                <input
                  type="date"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                  className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 focus:outline-none focus:border-indigo-400"
                />
                <span className="text-slate-500 dark:text-slate-400 font-medium">To</span>
                <input
                  type="date"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                  className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 focus:outline-none focus:border-indigo-400"
                />
              </div>

              <div className="flex items-center gap-1">
                <button
                  onClick={() => applyDatePreset('today')}
                  className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
                >
                  Today
                </button>
                <button
                  onClick={() => applyDatePreset(7)}
                  className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
                >
                  Last 7d
                </button>
                <button
                  onClick={() => applyDatePreset(30)}
                  className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
                >
                  Last 30d
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-1 ml-auto">
                {CATEGORIES.map((c) => (
                  <button
                    key={c.id}
                    onClick={() => setCategory(c.id)}
                    className={`px-2.5 py-1 rounded-lg font-medium transition cursor-pointer ${
                      category === c.id
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                    }`}
                  >
                    {c.label}
                  </button>
                ))}
                {(fromDate || toDate || category !== 'all') && (
                  <button
                    onClick={() => {
                      applyDatePreset('clear');
                      setCategory('all');
                    }}
                    className="px-2.5 py-1 rounded-lg text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/15 font-medium cursor-pointer"
                  >
                    Reset
                  </button>
                )}
              </div>
            </div>
          )}
        </header>

        {/* Main Workspace Canvas */}
        <div className="flex-1 p-6 space-y-6">
          {loading ? (
            <div className="flex items-center justify-center py-24 text-slate-400 gap-2">
              <Loader2 size={22} className="animate-spin text-indigo-600 dark:text-indigo-400" />
              <span className="text-sm">Loading your files...</span>
            </div>
          ) : activeTab === 'drive' ? (
            hasActiveSearchOrFilters ? (
              /* Search / Filtered results */
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                    Filtered Results ({searchResults?.length ?? 0})
                  </h2>
                  <button
                    onClick={() => {
                      setSearchQuery('');
                      setCategory('all');
                      setFromDate('');
                      setToDate('');
                    }}
                    className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                  >
                    Clear filters & return to folder
                  </button>
                </div>
                {searchResults && searchResults.length > 0 ? (
                  renderFilesCollection(searchResults)
                ) : (
                  <EmptyState
                    title="No matching files"
                    subtitle="Try adjusting your search query, date range, or file type filter."
                  />
                )}
              </div>
            ) : (
              /* Standard Drive Folder View */
              <div className="space-y-6">
                {/* Breadcrumbs + Current Folder Share Button */}
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="flex items-center flex-wrap gap-1 text-sm">
                    <button
                      onClick={() => setCurrentFolderId(null)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-medium transition cursor-pointer ${
                        currentFolderId === null
                          ? 'text-slate-900 dark:text-slate-100 bg-slate-200/70 dark:bg-slate-800'
                          : 'text-slate-500 dark:text-slate-400 hover:bg-slate-200/50 dark:hover:bg-slate-800/60 hover:text-slate-800 dark:hover:text-slate-200'
                      }`}
                    >
                      {activeSpace && !activeSpace.defaultSpace ? (
                        <span
                          className={`w-2.5 h-2.5 rounded-full ${getSpaceDotClass(
                            activeSpace.color
                          )}`}
                        />
                      ) : (
                        <Home size={15} />
                      )}
                      {folderData?.spaceName || activeSpace?.name || 'Home'}
                    </button>
                    {folderData?.breadcrumbs.map((bc, idx) => {
                      const isLast = idx === folderData.breadcrumbs.length - 1;
                      return (
                        <React.Fragment key={bc.id}>
                          <ChevronRight size={15} className="text-slate-400" />
                          <button
                            onClick={() => setCurrentFolderId(bc.id)}
                            className={`px-2.5 py-1 rounded-lg font-medium transition cursor-pointer ${
                              isLast
                                ? 'text-slate-900 dark:text-slate-100 bg-slate-200/70 dark:bg-slate-800'
                                : 'text-slate-500 dark:text-slate-400 hover:bg-slate-200/50 dark:hover:bg-slate-800/60 hover:text-slate-800 dark:hover:text-slate-200'
                            }`}
                          >
                            {bc.name}
                          </button>
                        </React.Fragment>
                      );
                    })}
                  </div>

                  {folderData?.currentFolder && (
                    <button
                      onClick={() => setShareTarget(folderData.currentFolder)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-50 dark:bg-indigo-500/15 border border-indigo-200/80 dark:border-indigo-500/30 text-indigo-700 dark:text-indigo-300 text-xs font-semibold hover:bg-indigo-100 dark:hover:bg-indigo-500/25 transition cursor-pointer"
                    >
                      <Share2 size={14} />
                      Share Folder
                    </button>
                  )}
                </div>

                {/* Folders Section */}
                {folderData && folderData.folders.length > 0 && (
                  <section className="space-y-3">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                      Folders ({folderData.folders.length})
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3.5">
                      {folderData.folders.map((folder) => (
                        <div
                          key={folder.id}
                          onClick={() => setCurrentFolderId(folder.id)}
                          className="group flex items-center justify-between gap-3 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 px-4 py-3.5 hover:border-indigo-300 dark:hover:border-indigo-500/60 hover:shadow-md hover:shadow-indigo-500/5 transition cursor-pointer"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <FolderBadgeIcon size={26} />
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-slate-800 dark:text-slate-100 truncate">
                                {folder.name}
                              </p>
                              <p className="text-[11px] text-slate-400 dark:text-slate-500">
                                {formatShortDate(folder.createdAt)}
                              </p>
                            </div>
                          </div>
                          <div
                            className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition shrink-0"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              onClick={() => setShareTarget(folder)}
                              title="Share folder & protected links"
                              className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-500/15 cursor-pointer"
                            >
                              <Share2 size={14} />
                            </button>
                            <button
                              onClick={() => setRenameTarget({ type: 'folder', item: folder })}
                              title="Rename"
                              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              <Pencil size={14} />
                            </button>
                            <button
                              onClick={() => openMoveModal({ type: 'folder', item: folder })}
                              title="Move folder"
                              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              <FolderInput size={14} />
                            </button>
                            <button
                              onClick={() => handleDeleteFolder(folder)}
                              title="Move to Trash"
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/15 cursor-pointer"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                {/* Files Section */}
                {folderData && folderData.files.length > 0 && (
                  <section className="space-y-3">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                      Files ({folderData.files.length})
                    </h3>
                    {renderFilesCollection(folderData.files)}
                  </section>
                )}

                {/* Empty folder state */}
                {folderData &&
                  folderData.folders.length === 0 &&
                  folderData.files.length === 0 && (
                    <div className="border-2 border-dashed border-slate-200 dark:border-slate-800 rounded-3xl bg-white/70 dark:bg-slate-900/50 p-12 text-center space-y-4">
                      <div className="mx-auto w-14 h-14 rounded-2xl bg-indigo-50 dark:bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
                        <Upload size={26} />
                      </div>
                      <div className="space-y-1">
                        <h3 className="text-base font-semibold text-slate-800 dark:text-slate-100">
                          This folder is empty
                        </h3>
                        <p className="text-sm text-slate-500 dark:text-slate-400">
                          Drag & drop files anywhere on this page, or use the buttons below.
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                        <button
                          onClick={() => fileInputRef.current?.click()}
                          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 transition cursor-pointer"
                        >
                          <Upload size={16} />
                          Upload Files
                        </button>
                        <button
                          onClick={() => folderInputRef.current?.click()}
                          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-sm font-medium hover:bg-slate-200 dark:hover:bg-slate-700 transition cursor-pointer"
                        >
                          <FolderUp size={16} />
                          Import Folder
                        </button>
                        <button
                          onClick={() => setShowNewFolder(true)}
                          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-sm font-medium hover:bg-slate-200 dark:hover:bg-slate-700 transition cursor-pointer"
                        >
                          <FolderPlus size={16} />
                          New Folder
                        </button>
                      </div>
                    </div>
                  )}
              </div>
            )
          ) : activeTab === 'shared' ? (
            /* Shared With Me View */
            activeSharedRootId && sharedContents ? (
              <div className="space-y-6">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="flex items-center flex-wrap gap-1 text-sm">
                    <button
                      onClick={() => {
                        setActiveSharedRootId(null);
                        setActiveSharedSubId(null);
                      }}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-medium text-slate-500 dark:text-slate-400 hover:bg-slate-200/50 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <Users size={15} />
                      Shared with me
                    </button>
                    {sharedContents.breadcrumbs.map((bc, idx) => {
                      const isLast = idx === sharedContents.breadcrumbs.length - 1;
                      return (
                        <React.Fragment key={bc.id}>
                          <ChevronRight size={15} className="text-slate-400" />
                          <button
                            onClick={() =>
                              setActiveSharedSubId(
                                bc.id === sharedContents.rootFolderId ? null : bc.id
                              )
                            }
                            className={`px-2.5 py-1 rounded-lg font-medium transition cursor-pointer ${
                              isLast
                                ? 'text-slate-900 dark:text-slate-100 bg-slate-200/70 dark:bg-slate-800'
                                : 'text-slate-500 dark:text-slate-400 hover:bg-slate-200/50 dark:hover:bg-slate-800'
                            }`}
                          >
                            {bc.name}
                          </button>
                        </React.Fragment>
                      );
                    })}
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 text-xs font-semibold">
                    Shared by {sharedContents.ownerName} •{' '}
                    {sharedContents.permission === 'EDIT'
                      ? 'Editor'
                      : sharedContents.permission === 'UPLOAD'
                      ? 'Contributor'
                      : 'View Only'}
                  </span>
                </div>

                {sharedContents.folders.length > 0 && (
                  <section className="space-y-3">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                      Folders ({sharedContents.folders.length})
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3.5">
                      {sharedContents.folders.map((folder) => (
                        <div
                          key={folder.id}
                          onClick={() => setActiveSharedSubId(folder.id)}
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
                          {sharedContents.permission === 'EDIT' && (
                            <button
                              onClick={async (e) => {
                                e.stopPropagation();
                                await api.deleteFolderInMemberFolder(activeSharedRootId, folder.id);
                                notify('success', `Deleted folder “${folder.name}”`);
                                await loadData();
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

                {sharedContents.files.length > 0 && (
                  <section className="space-y-3">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                      Files ({sharedContents.files.length})
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-4">
                      {sharedContents.files.map((file) => (
                        <div
                          key={file.id}
                          onClick={() => {
                            setPreviewSharedRootId(activeSharedRootId);
                            setPreviewFile(file);
                          }}
                          className="group flex flex-col justify-between bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-3 hover:border-indigo-300 dark:hover:border-indigo-500/60 transition cursor-pointer"
                        >
                          <div className="mb-3">
                            <FileCardThumbnail
                              file={file}
                              fetchPreview={(fid) =>
                                api.fetchMemberPreviewBlob(activeSharedRootId, fid)
                              }
                              cachePrefix={`member-${activeSharedRootId}`}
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
                              onClick={() => {
                                setPreviewSharedRootId(activeSharedRootId);
                                setPreviewFile(file);
                              }}
                              title="Preview"
                              className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-500/15 cursor-pointer"
                            >
                              <Eye size={15} />
                            </button>
                            <button
                              onClick={() => api.downloadFromMemberFolder(activeSharedRootId, file)}
                              title="Download"
                              className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-500/15 cursor-pointer"
                            >
                              <Download size={15} />
                            </button>
                            {sharedContents.permission === 'EDIT' && (
                              <>
                                <button
                                  onClick={() => setRenameTarget({ type: 'file', item: file })}
                                  title="Rename"
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                                >
                                  <Pencil size={15} />
                                </button>
                                <button
                                  onClick={async () => {
                                    await api.deleteFileInMemberFolder(activeSharedRootId, file.id);
                                    notify('success', `Deleted “${file.originalName}”`);
                                    await loadData();
                                  }}
                                  title="Delete"
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/15 cursor-pointer"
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

                {sharedContents.folders.length === 0 && sharedContents.files.length === 0 && (
                  <EmptyState
                    title="This shared folder is empty"
                    subtitle={
                      sharedContents.permission === 'VIEW'
                        ? 'No files have been added yet.'
                        : 'Use Upload Files or New Folder in the sidebar to contribute.'
                    }
                  />
                )}
              </div>
            ) : sharedWithMe.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-4">
                {sharedWithMe.map((item) => (
                  <div
                    key={item.folderId}
                    onClick={() => {
                      setActiveSharedRootId(item.folderId);
                      setActiveSharedSubId(null);
                    }}
                    className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 hover:border-indigo-300 dark:hover:border-indigo-500/60 hover:shadow-md transition cursor-pointer space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <FolderBadgeIcon size={28} />
                      <span className="px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 text-[10px] font-semibold">
                        {item.permission === 'EDIT'
                          ? 'Editor'
                          : item.permission === 'UPLOAD'
                          ? 'Contributor'
                          : 'Viewer'}
                      </span>
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-800 dark:text-slate-100 truncate">
                        {item.folderName}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        Shared by {item.ownerName}
                      </p>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        {formatShortDate(item.sharedAt)}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState
                title="Nothing shared with you yet"
                subtitle="When another My Space user invites you to a folder, it will appear right here."
              />
            )
          ) : activeTab === 'starred' ? (
            starredFiles.length > 0 ? (
              renderFilesCollection(starredFiles)
            ) : (
              <EmptyState
                title="No starred files yet"
                subtitle="Click the star icon on any file to pin it here for quick access."
              />
            )
          ) : (
            /* Trash View */
            <div className="space-y-4">
              {trashData.folders.length === 0 && trashData.files.length === 0 ? (
                <EmptyState
                  title="Trash is empty"
                  subtitle="Deleted files and folders appear here so you can restore them or permanently free up storage."
                />
              ) : (
                <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
                  {trashData.folders.map((folder) => (
                    <div
                      key={folder.id}
                      className="flex items-center justify-between gap-4 px-4 py-3.5"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <FolderBadgeIcon size={22} />
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-800 dark:text-slate-100 truncate">
                            {folder.name}
                          </p>
                          <p className="text-xs text-slate-400 dark:text-slate-500">
                            Folder • Deleted {folder.deletedAt ? formatDateTime(folder.deletedAt) : ''}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          onClick={async () => {
                            await api.restoreFolder(folder.id);
                            notify('success', `Restored folder “${folder.name}”`);
                            await loadData();
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 text-xs font-medium hover:bg-indigo-100 dark:hover:bg-indigo-500/25 cursor-pointer"
                        >
                          <RotateCcw size={14} />
                          Restore
                        </button>
                        <button
                          onClick={async () => {
                            await api.purgeFolder(folder.id);
                            notify('success', 'Folder permanently deleted');
                            await Promise.all([loadData(), refreshProfile()]);
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 text-xs font-medium hover:bg-rose-100 dark:hover:bg-rose-500/25 cursor-pointer"
                        >
                          <Trash2 size={14} />
                          Delete Forever
                        </button>
                      </div>
                    </div>
                  ))}

                  {trashData.files.map((file) => (
                    <div
                      key={file.id}
                      className="flex items-center justify-between gap-4 px-4 py-3.5"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <FileTypeIcon file={file} size={22} />
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-800 dark:text-slate-100 truncate">
                            {file.originalName}
                          </p>
                          <p className="text-xs text-slate-400 dark:text-slate-500">
                            {formatBytes(file.sizeBytes)} • Deleted{' '}
                            {file.deletedAt ? formatDateTime(file.deletedAt) : ''}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          onClick={async () => {
                            await api.restoreFile(file.id);
                            notify('success', `Restored “${file.originalName}”`);
                            await loadData();
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 text-xs font-medium hover:bg-indigo-100 dark:hover:bg-indigo-500/25 cursor-pointer"
                        >
                          <RotateCcw size={14} />
                          Restore
                        </button>
                        <button
                          onClick={async () => {
                            await api.purgeFile(file.id);
                            notify('success', 'File permanently deleted');
                            await Promise.all([loadData(), refreshProfile()]);
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 text-xs font-medium hover:bg-rose-100 dark:hover:bg-rose-500/25 cursor-pointer"
                        >
                          <Trash2 size={14} />
                          Delete Forever
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </main>

      {/* Floating Upload Progress */}
      {uploadProgress !== null && (
        <div className="fixed bottom-5 right-5 z-40 w-80 bg-white dark:bg-slate-900 rounded-2xl shadow-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold">
            <span className="truncate text-slate-800 dark:text-slate-100">
              Uploading {uploadLabel}
            </span>
            <span className="text-indigo-600 dark:text-indigo-400">{uploadProgress}%</span>
          </div>
          <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-indigo-600 transition-all duration-150"
              style={{ width: `${uploadProgress}%` }}
            />
          </div>
        </div>
      )}

      {/* Toast Notification */}
      {toast && (
        <div
          className={`fixed bottom-5 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl shadow-lg text-sm font-medium flex items-center gap-2 ${
            toast.type === 'success'
              ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
              : 'bg-rose-600 text-white'
          }`}
        >
          <span>{toast.text}</span>
        </div>
      )}

      {/* Modals */}
      <PreviewModal
        file={previewFile}
        onClose={() => {
          setPreviewFile(null);
          setPreviewSharedRootId(null);
        }}
        fetchPreview={
          previewSharedRootId
            ? (fid) => api.fetchMemberPreviewBlob(previewSharedRootId, fid)
            : undefined
        }
        onDownload={(file) =>
          previewSharedRootId
            ? api.downloadFromMemberFolder(previewSharedRootId, file)
            : handleDownload(file)
        }
      />

      <ShareFolderModal
        folder={shareTarget}
        onClose={() => setShareTarget(null)}
      />

      <SpaceModal
        open={showSpaceModal}
        editingSpace={editingSpace}
        onClose={() => {
          setShowSpaceModal(false);
          setEditingSpace(null);
        }}
        onSubmit={handleSaveSpace}
      />

      <ImportFolderModal
        pendingImport={pendingFolderImport}
        spaces={spaces}
        defaultSpaceId={activeSpaceId}
        defaultFolderId={activeTab === 'drive' ? currentFolderId : null}
        onSpaceCreated={(created) => setSpaces((prev) => [...prev, created])}
        onClose={() => setPendingFolderImport(null)}
        onConfirm={async (spaceId, folderId) => {
          if (!pendingFolderImport) return;
          const payload = pendingFolderImport;
          await uploadPayload(payload.files, payload.relativePaths, payload.rootFolderName, {
            spaceId,
            folderId,
          });
        }}
      />

      <SettingsModal
        open={showSettings}
        user={user}
        onClose={() => setShowSettings(false)}
      />

      <TextPromptModal
        open={showNewFolder}
        title="Create New Folder"
        placeholder="e.g. Invoices 2026"
        confirmLabel="Create Folder"
        onClose={() => setShowNewFolder(false)}
        onSubmit={handleCreateFolder}
      />

      <TextPromptModal
        open={renameTarget !== null}
        title={renameTarget?.type === 'folder' ? 'Rename Folder' : 'Rename File'}
        placeholder="Enter new name"
        confirmLabel="Save Name"
        initialValue={
          renameTarget
            ? renameTarget.type === 'folder'
              ? renameTarget.item.name
              : renameTarget.item.originalName
            : ''
        }
        onClose={() => setRenameTarget(null)}
        onSubmit={handleRename}
      />

      <MoveModal
        open={moveTarget !== null}
        itemName={
          moveTarget
            ? moveTarget.type === 'folder'
              ? moveTarget.item.name
              : moveTarget.item.originalName
            : ''
        }
        spaces={spaces}
        folders={allFolders}
        excludeFolderId={moveTarget?.type === 'folder' ? moveTarget.item.id : undefined}
        currentSpaceId={moveTarget ? moveTarget.item.spaceId : activeSpaceId}
        currentParentId={
          moveTarget
            ? moveTarget.type === 'folder'
              ? moveTarget.item.parentId
              : moveTarget.item.folderId
            : null
        }
        onClose={() => setMoveTarget(null)}
        onMove={handleMove}
      />
    </div>
  );
}

function EmptyState({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/60 p-12 text-center space-y-1.5">
      <h3 className="text-base font-semibold text-slate-800 dark:text-slate-100">{title}</h3>
      <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">{subtitle}</p>
    </div>
  );
}
