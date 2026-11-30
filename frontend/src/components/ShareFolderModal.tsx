import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Eye,
  KeyRound,
  Link2,
  Loader2,
  Lock,
  Pencil,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import type {
  FolderItem,
  FolderSharingSummary,
  ShareLinkItem,
  SharePermission,
} from '../types';
import { formatDateTime } from '../utils/format';
import { assetUrl, buildShareUrl } from '../utils/env';

interface ShareFolderModalProps {
  folder: FolderItem | null;
  onClose: () => void;
}

const PERMISSION_OPTIONS: {
  id: SharePermission;
  title: string;
  desc: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
}[] = [
  {
    id: 'VIEW',
    title: 'Viewer',
    desc: 'View & preview only',
    icon: Eye,
  },
  {
    id: 'UPLOAD',
    title: 'Contributor',
    desc: 'View + upload files',
    icon: Upload,
  },
  {
    id: 'EDIT',
    title: 'Editor',
    desc: 'Upload, rename & delete',
    icon: Pencil,
  },
];

const EXPIRY_OPTIONS = [
  { label: 'Never expires', hours: 0 },
  { label: '1 hour', hours: 1 },
  { label: '24 hours', hours: 24 },
  { label: '7 days', hours: 168 },
  { label: '30 days', hours: 720 },
];

function generatePasscode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  let result = '';
  for (let i = 0; i < 10; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
}

export function ShareFolderModal({ folder, onClose }: ShareFolderModalProps) {
  const [tab, setTab] = useState<'links' | 'people'>('links');
  const [summary, setSummary] = useState<FolderSharingSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Create Protected Link Form State
  const [permission, setPermission] = useState<SharePermission>('VIEW');
  const [usePassword, setUsePassword] = useState(true);
  const [password, setPassword] = useState('');
  const [requireAuth, setRequireAuth] = useState(false);
  const [allowDownload, setAllowDownload] = useState(true);
  const [expiresInHours, setExpiresInHours] = useState<number>(168); // default 7 days
  const [label, setLabel] = useState('');
  const [creatingLink, setCreatingLink] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [newlyCreatedLink, setNewlyCreatedLink] = useState<ShareLinkItem | null>(null);

  // Invite People Form State
  const [inviteEmail, setInviteEmail] = useState('');
  const [invitePermission, setInvitePermission] = useState<SharePermission>('VIEW');
  const [inviting, setInviting] = useState(false);

  const loadSummary = useCallback(async () => {
    if (!folder) return;
    setLoading(true);
    setError(null);
    try {
      const data = await api.getFolderShares(folder.id);
      setSummary(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load sharing settings');
    } finally {
      setLoading(false);
    }
  }, [folder]);

  useEffect(() => {
    if (folder) {
      setNewlyCreatedLink(null);
      setPassword('');
      setLabel('');
      setError(null);
      loadSummary();
    }
  }, [folder, loadSummary]);

  if (!folder) return null;

  const getShareUrl = (token: string) => buildShareUrl(token);

  const copyLink = async (link: ShareLinkItem) => {
    try {
      await navigator.clipboard.writeText(getShareUrl(link.token));
      setCopiedId(link.id);
      setTimeout(() => setCopiedId((curr) => (curr === link.id ? null : curr)), 2000);
    } catch {
      setError('Could not access clipboard. Please copy the link manually.');
    }
  };

  const handleCreateLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (usePassword && password.trim().length < 4) {
      setError('Please enter a link password of at least 4 characters (or disable password protection).');
      return;
    }
    setCreatingLink(true);
    setError(null);
    try {
      const created = await api.createShareLink(folder.id, {
        permission,
        password: usePassword ? password.trim() : undefined,
        requireAuth,
        allowDownload,
        expiresInHours: expiresInHours > 0 ? expiresInHours : null,
        label: label.trim() || undefined,
      });
      setNewlyCreatedLink(created);
      setPassword('');
      setLabel('');
      await loadSummary();
      await copyLink(created);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create share link');
    } finally {
      setCreatingLink(false);
    }
  };

  const handleUpdateLink = async (
    link: ShareLinkItem,
    patch: Parameters<typeof api.updateShareLink>[2]
  ) => {
    setError(null);
    try {
      await api.updateShareLink(folder.id, link.id, patch);
      await loadSummary();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update link');
    }
  };

  const handleDeleteLink = async (link: ShareLinkItem) => {
    setError(null);
    try {
      await api.deleteShareLink(folder.id, link.id);
      if (newlyCreatedLink?.id === link.id) setNewlyCreatedLink(null);
      await loadSummary();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove link');
    }
  };

  const handleInviteMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteEmail.trim()) return;
    setInviting(true);
    setError(null);
    try {
      await api.inviteFolderMember(folder.id, inviteEmail.trim(), invitePermission);
      setInviteEmail('');
      await loadSummary();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to invite user');
    } finally {
      setInviting(false);
    }
  };

  const activeLinkCount = summary?.links.filter((l) => !l.revoked && !l.expired).length ?? 0;
  const memberCount = summary?.members.length ?? 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[90vh] flex flex-col bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2 rounded-xl bg-amber-50 dark:bg-amber-500/15 shrink-0">
              <img src={assetUrl('icons/folder.svg')} alt="" className="w-6 h-6 object-contain" />
            </div>
            <div className="min-w-0">
              <h3 className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                Share “{folder.name}”
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Create protected share links or invite My Space users with custom permissions
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Popup Tabs */}
        <div className="flex items-center gap-2 px-6 pt-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40">
          <button
            type="button"
            onClick={() => setTab('links')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold border-b-2 transition cursor-pointer ${
              tab === 'links'
                ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <Link2 size={15} />
            Protected Links
            {activeLinkCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-indigo-100 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 text-[10px]">
                {activeLinkCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setTab('people')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold border-b-2 transition cursor-pointer ${
              tab === 'people'
                ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <Users size={15} />
            Invite People
            {memberCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-indigo-100 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 text-[10px]">
                {memberCount}
              </span>
            )}
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {error && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 text-xs text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}

          {tab === 'links' ? (
            <>
              {/* Newly Created Link Copy Banner */}
              {newlyCreatedLink && (
                <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                      <ShieldCheck size={15} />
                      Protected link created & copied to clipboard!
                    </span>
                    <button
                      type="button"
                      onClick={() => setNewlyCreatedLink(null)}
                      className="text-emerald-600 hover:text-emerald-800 dark:text-emerald-400 cursor-pointer"
                    >
                      <X size={14} />
                    </button>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      readOnly
                      value={getShareUrl(newlyCreatedLink.token)}
                      onFocus={(e) => e.target.select()}
                      className="flex-1 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800 text-xs font-mono text-slate-700 dark:text-slate-200"
                    />
                    <button
                      type="button"
                      onClick={() => copyLink(newlyCreatedLink)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-medium hover:bg-emerald-700 cursor-pointer shrink-0"
                    >
                      {copiedId === newlyCreatedLink.id ? <Check size={14} /> : <Copy size={14} />}
                      {copiedId === newlyCreatedLink.id ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                </div>
              )}

              {/* Sharing Options Form */}
              <form
                onSubmit={handleCreateLink}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4 space-y-4"
              >
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Create a Protected Share Link
                  </h4>
                  <span className="text-[11px] text-slate-400 dark:text-slate-500">
                    Sharing Options
                  </span>
                </div>

                {/* Permission Cards */}
                <div className="space-y-2">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                    Permission Level
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {PERMISSION_OPTIONS.map(({ id, title, desc, icon: Icon }) => {
                      const active = permission === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => setPermission(id)}
                          className={`flex flex-col items-start gap-1.5 p-3 rounded-xl border text-left transition cursor-pointer ${
                            active
                              ? 'border-indigo-500 bg-indigo-50/80 dark:bg-indigo-500/15 ring-2 ring-indigo-500/20'
                              : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-700'
                          }`}
                        >
                          <div className="flex items-center justify-between w-full">
                            <Icon
                              size={16}
                              className={
                                active
                                  ? 'text-indigo-600 dark:text-indigo-400'
                                  : 'text-slate-400'
                              }
                            />
                            {active && (
                              <span className="w-4 h-4 rounded-full bg-indigo-600 text-white flex items-center justify-center">
                                <Check size={10} />
                              </span>
                            )}
                          </div>
                          <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                            {title}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                            {desc}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Security & Access Controls */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  {/* Expiration */}
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                      Link Expiration
                    </label>
                    <div className="relative">
                      <Clock
                        size={14}
                        className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                      />
                      <select
                        value={expiresInHours}
                        onChange={(e) => setExpiresInHours(Number(e.target.value))}
                        className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:border-indigo-500 cursor-pointer"
                      >
                        {EXPIRY_OPTIONS.map((opt) => (
                          <option key={opt.hours} value={opt.hours}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Optional Label */}
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                      Link Label (optional)
                    </label>
                    <input
                      type="text"
                      value={label}
                      onChange={(e) => setLabel(e.target.value)}
                      placeholder="e.g. Design team, Client review"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                </div>

                {/* Password Protection */}
                <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <Lock size={15} className="text-indigo-500 shrink-0" />
                      <div>
                        <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                          Password protection
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          Recipients must enter this password to unlock the folder
                        </p>
                      </div>
                    </div>
                    <ToggleSwitch checked={usePassword} onChange={setUsePassword} />
                  </div>

                  {usePassword && (
                    <div className="flex items-center gap-2 pt-1">
                      <div className="relative flex-1">
                        <KeyRound
                          size={14}
                          className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                        />
                        <input
                          type="text"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="Enter link password (min 4 chars)"
                          className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-mono text-slate-800 dark:text-slate-100 focus:outline-none focus:border-indigo-500"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => setPassword(generatePasscode())}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-medium hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer shrink-0"
                      >
                        <Sparkles size={13} />
                        Generate
                      </button>
                    </div>
                  )}
                </div>

                {/* Extra Toggles Row */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="flex items-center justify-between gap-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-3 py-2.5">
                    <div className="flex items-center gap-2 min-w-0">
                      <Download size={14} className="text-slate-400 shrink-0" />
                      <span className="text-xs font-medium text-slate-700 dark:text-slate-200 truncate">
                        Allow downloads
                      </span>
                    </div>
                    <ToggleSwitch checked={allowDownload} onChange={setAllowDownload} />
                  </div>

                  <div className="flex items-center justify-between gap-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-3 py-2.5">
                    <div className="flex items-center gap-2 min-w-0">
                      <ShieldCheck size={14} className="text-slate-400 shrink-0" />
                      <span className="text-xs font-medium text-slate-700 dark:text-slate-200 truncate">
                        Require sign-in
                      </span>
                    </div>
                    <ToggleSwitch checked={requireAuth} onChange={setRequireAuth} />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={creatingLink}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 disabled:opacity-50 transition shadow-sm shadow-indigo-600/20 cursor-pointer"
                >
                  {creatingLink ? (
                    <Loader2 size={15} className="animate-spin" />
                  ) : (
                    <Link2 size={15} />
                  )}
                  {creatingLink ? 'Creating Protected Link...' : 'Create & Copy Protected Link'}
                </button>
              </form>

              {/* Active Share Links List */}
              <div className="space-y-3">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                  Existing Share Links ({summary?.links.length ?? 0})
                </h4>

                {loading ? (
                  <div className="flex items-center justify-center py-6 text-slate-400 gap-2 text-xs">
                    <Loader2 size={16} className="animate-spin" />
                    Loading links...
                  </div>
                ) : summary && summary.links.length > 0 ? (
                  <div className="space-y-2.5">
                    {summary.links.map((link) => {
                      const inactive = link.revoked || link.expired;
                      return (
                        <div
                          key={link.id}
                          className={`rounded-xl border p-3.5 space-y-2.5 transition ${
                            inactive
                              ? 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 opacity-70'
                              : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                                  {link.label || 'Protected Link'}
                                </span>
                                {link.passwordProtected && (
                                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[10px] font-medium">
                                    <Lock size={10} />
                                    Password
                                  </span>
                                )}
                                {link.requireAuth && (
                                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 text-[10px] font-medium">
                                    Sign-in required
                                  </span>
                                )}
                                {!link.allowDownload && (
                                  <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[10px] font-medium">
                                    No downloads
                                  </span>
                                )}
                                {link.revoked && (
                                  <span className="px-1.5 py-0.5 rounded bg-rose-100 dark:bg-rose-500/20 text-rose-700 dark:text-rose-300 text-[10px] font-semibold">
                                    Revoked
                                  </span>
                                )}
                                {link.expired && !link.revoked && (
                                  <span className="px-1.5 py-0.5 rounded bg-rose-100 dark:bg-rose-500/20 text-rose-700 dark:text-rose-300 text-[10px] font-semibold">
                                    Expired
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5 truncate font-mono">
                                {getShareUrl(link.token)}
                              </p>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <select
                                value={link.permission}
                                onChange={(e) =>
                                  handleUpdateLink(link, {
                                    permission: e.target.value as SharePermission,
                                  })
                                }
                                className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-[11px] font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                              >
                                <option value="VIEW">Viewer</option>
                                <option value="UPLOAD">Contributor</option>
                                <option value="EDIT">Editor</option>
                              </select>

                              <button
                                type="button"
                                onClick={() => copyLink(link)}
                                title="Copy share link"
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 text-[11px] font-medium hover:bg-indigo-100 dark:hover:bg-indigo-500/25 cursor-pointer"
                              >
                                {copiedId === link.id ? <Check size={12} /> : <Copy size={12} />}
                                {copiedId === link.id ? 'Copied' : 'Copy'}
                              </button>

                              <a
                                href={getShareUrl(link.token)}
                                target="_blank"
                                rel="noopener noreferrer"
                                title="Open link in new tab"
                                className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                              >
                                <ExternalLink size={14} />
                              </a>

                              <button
                                type="button"
                                onClick={() => handleDeleteLink(link)}
                                title="Delete link"
                                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/15 cursor-pointer"
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
                            <span>
                              {link.useCount} open{link.useCount === 1 ? '' : 's'}
                              {link.expiresAt
                                ? ` • Expires ${formatDateTime(link.expiresAt)}`
                                : ' • Never expires'}
                            </span>
                            <div className="flex items-center gap-3">
                              <button
                                type="button"
                                onClick={() =>
                                  handleUpdateLink(link, { allowDownload: !link.allowDownload })
                                }
                                className="hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer"
                              >
                                {link.allowDownload ? 'Disable downloads' : 'Enable downloads'}
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  handleUpdateLink(link, { revoked: !link.revoked })
                                }
                                className={`font-medium cursor-pointer ${
                                  link.revoked
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : 'text-rose-600 dark:text-rose-400'
                                }`}
                              >
                                {link.revoked ? 'Re-enable' : 'Revoke'}
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-xs text-slate-500 dark:text-slate-400 py-3 text-center">
                    No share links created for this folder yet.
                  </p>
                )}
              </div>
            </>
          ) : (
            /* Invite People by Email Tab */
            <div className="space-y-5">
              <form
                onSubmit={handleInviteMember}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4 space-y-3"
              >
                <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Invite a My Space User
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Invited users will immediately see this folder in their “Shared with me” section.
                </p>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="email"
                    required
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                    placeholder="colleague@example.com"
                    className="flex-1 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:border-indigo-500"
                  />
                  <select
                    value={invitePermission}
                    onChange={(e) => setInvitePermission(e.target.value as SharePermission)}
                    className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    <option value="VIEW">Viewer (Only view)</option>
                    <option value="UPLOAD">Contributor (Upload)</option>
                    <option value="EDIT">Editor (Full edit)</option>
                  </select>
                  <button
                    type="submit"
                    disabled={inviting}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 disabled:opacity-50 cursor-pointer shrink-0"
                  >
                    <UserPlus size={14} />
                    {inviting ? 'Inviting...' : 'Invite'}
                  </button>
                </div>
              </form>

              <div className="space-y-2.5">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                  People With Access ({summary?.members.length ?? 0})
                </h4>

                {summary && summary.members.length > 0 ? (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                    {summary.members.map((member) => (
                      <div
                        key={member.id}
                        className="flex items-center justify-between gap-3 px-4 py-3"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-8 h-8 rounded-full bg-indigo-100 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 text-xs font-bold flex items-center justify-center uppercase shrink-0">
                            {member.username.slice(0, 2)}
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                              {member.username}
                            </p>
                            <p className="text-[11px] text-slate-400 truncate">{member.email}</p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <select
                            value={member.permission}
                            onChange={async (e) => {
                              await api.updateFolderMember(
                                folder.id,
                                member.id,
                                e.target.value as SharePermission
                              );
                              await loadSummary();
                            }}
                            className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-[11px] font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                          >
                            <option value="VIEW">Viewer</option>
                            <option value="UPLOAD">Contributor</option>
                            <option value="EDIT">Editor</option>
                          </select>
                          <button
                            type="button"
                            onClick={async () => {
                              await api.removeFolderMember(folder.id, member.id);
                              await loadSummary();
                            }}
                            title="Remove access"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/15 cursor-pointer"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">
                    No one has been directly invited yet.
                  </p>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex justify-end px-6 py-3.5 bg-slate-50 dark:bg-slate-950/50 border-t border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-slate-800 text-white text-xs font-semibold hover:bg-slate-800 dark:hover:bg-slate-700 cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}

function ToggleSwitch({
  checked,
  onChange,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
        checked ? 'bg-indigo-600' : 'bg-slate-300 dark:bg-slate-700'
      }`}
    >
      <span
        className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-xs transition-transform ${
          checked ? 'translate-x-4.5' : 'translate-x-0.5'
        }`}
      />
    </button>
  );
}
