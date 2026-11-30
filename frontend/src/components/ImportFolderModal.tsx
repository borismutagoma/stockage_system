import React, { useEffect, useState } from 'react';
import { Check, Folder, Plus, X } from 'lucide-react';
import { api } from '../api/client';
import type { FolderItem, SpaceColor, SpaceItem } from '../types';
import type { ExtractedUploadPayload } from '../utils/folderDrop';
import { formatBytes } from '../utils/format';
import { assetUrl } from '../utils/env';
import { getSpaceDotClass, SPACE_COLORS } from '../utils/spaceColors';

interface ImportFolderModalProps {
  pendingImport: ExtractedUploadPayload | null;
  spaces: SpaceItem[];
  defaultSpaceId: string | null;
  defaultFolderId: string | null;
  onSpaceCreated: (space: SpaceItem) => void;
  onClose: () => void;
  onConfirm: (spaceId: string, folderId: string | null) => Promise<void>;
}

export function ImportFolderModal({
  pendingImport,
  spaces,
  defaultSpaceId,
  defaultFolderId,
  onSpaceCreated,
  onClose,
  onConfirm,
}: ImportFolderModalProps) {
  const [selectedSpaceId, setSelectedSpaceId] = useState<string>('');
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);
  const [spaceFolders, setSpaceFolders] = useState<FolderItem[]>([]);
  const [loadingFolders, setLoadingFolders] = useState(false);

  // Minimal inline "New Space" creator
  const [showNewSpace, setShowNewSpace] = useState(false);
  const [newSpaceName, setNewSpaceName] = useState('');
  const [newSpaceColor, setNewSpaceColor] = useState<SpaceColor>('emerald');
  const [creatingSpace, setCreatingSpace] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!pendingImport) return;
    const initialSpace = defaultSpaceId || spaces[0]?.id || '';
    setSelectedSpaceId(initialSpace);
    setSelectedFolderId(defaultSpaceId === initialSpace ? defaultFolderId : null);
    setShowNewSpace(false);
    setNewSpaceName('');
    setError(null);
  }, [pendingImport, defaultSpaceId, defaultFolderId, spaces]);

  useEffect(() => {
    if (!pendingImport || !selectedSpaceId) return;
    let cancelled = false;
    setLoadingFolders(true);
    api
      .listAllFolders(selectedSpaceId)
      .then((list) => {
        if (!cancelled) {
          setSpaceFolders(list);
          // Reset selectedFolderId if it doesn't belong to this space
          setSelectedFolderId((curr) =>
            curr && list.some((f) => f.id === curr) ? curr : null
          );
        }
      })
      .catch(() => {
        if (!cancelled) setSpaceFolders([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingFolders(false);
      });
    return () => {
      cancelled = true;
    };
  }, [pendingImport, selectedSpaceId]);

  if (!pendingImport) return null;

  const totalSize = pendingImport.files.reduce((acc, f) => acc + f.size, 0);
  const activeSpace = spaces.find((s) => s.id === selectedSpaceId);

  const handleQuickCreateSpace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSpaceName.trim()) return;
    setCreatingSpace(true);
    setError(null);
    try {
      const created = await api.createSpace(newSpaceName.trim(), newSpaceColor);
      onSpaceCreated(created);
      setSelectedSpaceId(created.id);
      setSelectedFolderId(null);
      setNewSpaceName('');
      setShowNewSpace(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create space');
    } finally {
      setCreatingSpace(false);
    }
  };

  const handleConfirm = async () => {
    if (!selectedSpaceId) return;
    onClose();
    await onConfirm(selectedSpaceId, selectedFolderId);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-3 min-w-0">
            <img src={assetUrl('icons/folder.svg')} alt="" className="w-7 h-7 shrink-0" />
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                Import “{pendingImport.rootFolderName || 'Folder'}”
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {pendingImport.files.length} file{pendingImport.files.length === 1 ? '' : 's'} •{' '}
                {formatBytes(totalSize)}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X size={17} />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-5">
          {/* Choose Space */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Choose space
              </label>
              <button
                type="button"
                onClick={() => {
                  setShowNewSpace((v) => !v);
                  setError(null);
                }}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
              >
                <Plus size={12} />
                New space
              </button>
            </div>

            <div className="flex flex-wrap gap-2">
              {spaces.map((space) => {
                const selected = space.id === selectedSpaceId;
                return (
                  <button
                    key={space.id}
                    type="button"
                    onClick={() => setSelectedSpaceId(space.id)}
                    className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-medium transition cursor-pointer ${
                      selected
                        ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700'
                    }`}
                  >
                    <span className={`w-2 h-2 rounded-full ${getSpaceDotClass(space.color)}`} />
                    <span>{space.name}</span>
                    {selected && <Check size={12} className="text-indigo-600 dark:text-indigo-400" />}
                  </button>
                );
              })}
            </div>

            {/* Inline Quick New Space */}
            {showNewSpace && (
              <form
                onSubmit={handleQuickCreateSpace}
                className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 space-y-2.5"
              >
                <div className="flex items-center gap-2">
                  <input
                    autoFocus
                    type="text"
                    value={newSpaceName}
                    onChange={(e) => setNewSpaceName(e.target.value)}
                    placeholder="e.g. Work, School, Personal"
                    className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-indigo-500"
                  />
                  <button
                    type="submit"
                    disabled={creatingSpace || !newSpaceName.trim()}
                    className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-medium hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
                  >
                    {creatingSpace ? '...' : 'Add'}
                  </button>
                </div>
                <div className="flex items-center gap-2">
                  {SPACE_COLORS.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setNewSpaceColor(c.id)}
                      title={c.label}
                      className={`w-4 h-4 rounded-full ${c.dot} transition cursor-pointer ${
                        newSpaceColor === c.id
                          ? 'ring-2 ring-offset-2 ring-slate-400 dark:ring-offset-slate-950'
                          : 'opacity-70 hover:opacity-100'
                      }`}
                    />
                  ))}
                </div>
              </form>
            )}
          </div>

          {/* Optional Folder Inside Chosen Space */}
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Location inside {activeSpace?.name || 'Space'}
            </label>
            <div className="relative">
              <Folder
                size={14}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
              />
              <select
                value={selectedFolderId ?? ''}
                disabled={loadingFolders}
                onChange={(e) => setSelectedFolderId(e.target.value || null)}
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:border-indigo-500 cursor-pointer"
              >
                <option value="">{activeSpace?.name || 'Space'} (Root)</option>
                {spaceFolders.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {error && <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}
        </div>

        {/* Footer */}
        <div className="flex justify-end gap-2 px-5 py-3.5 bg-slate-50 dark:bg-slate-950/50 border-t border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 rounded-xl text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!selectedSpaceId}
            onClick={handleConfirm}
            className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 disabled:opacity-50 transition cursor-pointer"
          >
            Import into {activeSpace?.name || 'Space'}
          </button>
        </div>
      </div>
    </div>
  );
}
