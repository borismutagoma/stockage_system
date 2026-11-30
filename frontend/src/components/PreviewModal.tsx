import { useEffect, useState } from 'react';
import { Download, Loader2, X, Calendar, HardDrive, FileType, Hash, ExternalLink } from 'lucide-react';
import { api } from '../api/client';
import type { FileItem } from '../types';
import { formatBytes, formatDateTime, isPreviewableInBrowser } from '../utils/format';
import { getFileVisualInfo } from './FileIcon';

interface PreviewModalProps {
  file: FileItem | null;
  onClose: () => void;
  onDownload?: (file: FileItem) => void;
  canDownload?: boolean;
  fetchPreview?: (fileId: string) => Promise<{ blob: Blob; contentType: string }>;
}

export function PreviewModal({
  file,
  onClose,
  onDownload,
  canDownload = true,
  fetchPreview,
}: PreviewModalProps) {
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [textContent, setTextContent] = useState<string | null>(null);
  const [contentType, setContentType] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!file) return;
    let revoked = false;
    let createdUrl: string | null = null;

    setObjectUrl(null);
    setTextContent(null);
    setError(null);

    if (!isPreviewableInBrowser(file.mimeType, file.originalName)) {
      setLoading(false);
      return;
    }

    setLoading(true);
    const loader = fetchPreview ?? api.fetchPreviewBlob;
    loader(file.id)
      .then(async ({ blob, contentType: ct }) => {
        if (revoked) return;
        setContentType(ct);
        const lower = ct.toLowerCase();
        const isTextLike =
          lower.startsWith('text/') ||
          lower.includes('json') ||
          lower.includes('xml') ||
          file.originalName.toLowerCase().endsWith('.md') ||
          file.originalName.toLowerCase().endsWith('.csv') ||
          file.originalName.toLowerCase().endsWith('.txt');

        if (isTextLike && blob.size < 2 * 1024 * 1024) {
          const text = await blob.text();
          if (!revoked) setTextContent(text);
        } else {
          // Ensure PDF blobs keep explicit application/pdf MIME so browser PDF viewer always renders
          const isPdf = lower === 'application/pdf' || file.originalName.toLowerCase().endsWith('.pdf');
          const typedBlob = isPdf ? new Blob([blob], { type: 'application/pdf' }) : blob;
          createdUrl = URL.createObjectURL(typedBlob);
          setObjectUrl(createdUrl);
        }
      })
      .catch((err) => {
        if (!revoked) setError(err instanceof Error ? err.message : 'Preview unavailable');
      })
      .finally(() => {
        if (!revoked) setLoading(false);
      });

    return () => {
      revoked = true;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [file, fetchPreview]);

  if (!file) return null;

  const mime = (contentType || file.mimeType || '').toLowerCase();
  const isPdf = mime === 'application/pdf' || file.originalName.toLowerCase().endsWith('.pdf');
  const visual = getFileVisualInfo(file);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <div
        className="relative flex flex-col w-full max-w-5xl max-h-[92vh] bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-3 min-w-0">
            <img src={visual.iconSrc} alt={visual.badge} className="w-8 h-8 object-contain shrink-0" />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h3 className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {file.originalName}
                </h3>
                <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0 ${visual.badgeClass}`}>
                  {visual.badge}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {formatBytes(file.sizeBytes)} • Uploaded {formatDateTime(file.createdAt)}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {isPdf && objectUrl && (
              <a
                href={objectUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 transition"
              >
                <ExternalLink size={14} />
                Open PDF Tab
              </a>
            )}
            {canDownload && onDownload && (
              <button
                onClick={() => onDownload(file)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 transition cursor-pointer"
              >
                <Download size={16} />
                Download
              </button>
            )}
            <button
              onClick={onClose}
              className="p-2 rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-800 dark:hover:text-slate-100 transition cursor-pointer"
              aria-label="Close preview"
            >
              <X size={20} />
            </button>
          </div>
        </div>

        {/* Preview Stage */}
        <div className="flex-1 overflow-auto bg-slate-100/80 dark:bg-slate-950/70 flex items-center justify-center p-6 min-h-[340px]">
          {loading ? (
            <div className="flex flex-col items-center gap-2 text-slate-500 dark:text-slate-400">
              <Loader2 size={28} className="animate-spin text-indigo-600 dark:text-indigo-400" />
              <span className="text-sm">Loading preview...</span>
            </div>
          ) : error ? (
            <div className="text-center text-slate-600 dark:text-slate-300 max-w-sm">
              <p className="font-medium text-rose-600 dark:text-rose-400 mb-1">Preview Error</p>
              <p className="text-sm">{error}</p>
            </div>
          ) : textContent !== null ? (
            <pre className="w-full h-full max-h-[64vh] overflow-auto rounded-xl bg-slate-900 text-slate-100 p-4 text-xs leading-relaxed font-mono whitespace-pre-wrap border border-slate-800">
              {textContent}
            </pre>
          ) : objectUrl && mime.startsWith('image/') ? (
            <img
              src={objectUrl}
              alt={file.originalName}
              className="max-h-[65vh] max-w-full rounded-xl shadow-md object-contain"
            />
          ) : objectUrl && mime.startsWith('video/') ? (
            <video src={objectUrl} controls className="max-h-[65vh] max-w-full rounded-xl shadow-md" />
          ) : objectUrl && mime.startsWith('audio/') ? (
            <div className="w-full max-w-md bg-white dark:bg-slate-900 p-6 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-800">
              <audio src={objectUrl} controls className="w-full" />
            </div>
          ) : objectUrl && isPdf ? (
            <iframe
              src={objectUrl}
              title={file.originalName}
              className="w-full h-[68vh] rounded-xl border border-slate-200 dark:border-slate-700 bg-white"
            />
          ) : (
            <div className="text-center py-8 max-w-sm">
              <img src={visual.iconSrc} alt={visual.badge} className="w-16 h-16 mx-auto mb-3 object-contain" />
              <p className="text-slate-700 dark:text-slate-200 font-medium mb-1">No inline preview available</p>
              <p className="text-sm text-slate-500 dark:text-slate-400 mb-4">
                Download this file to view it with a local application.
              </p>
              {canDownload && onDownload ? (
                <button
                  onClick={() => onDownload(file)}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900 dark:bg-indigo-600 text-white text-sm font-medium hover:bg-slate-800 dark:hover:bg-indigo-700 transition cursor-pointer"
                >
                  <Download size={16} />
                  Download {file.originalName}
                </button>
              ) : (
                <p className="text-xs text-slate-400">Downloads are disabled by the folder owner.</p>
              )}
            </div>
          )}
        </div>

        {/* Metadata Footer */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 px-5 py-3.5 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400">
          <div className="flex items-center gap-2 min-w-0">
            <FileType size={14} className="text-slate-400 shrink-0" />
            <span className="truncate" title={file.mimeType}>{file.mimeType}</span>
          </div>
          <div className="flex items-center gap-2">
            <HardDrive size={14} className="text-slate-400 shrink-0" />
            <span>{formatBytes(file.sizeBytes)}</span>
          </div>
          <div className="flex items-center gap-2">
            <Calendar size={14} className="text-slate-400 shrink-0" />
            <span className="truncate">{formatDateTime(file.createdAt)}</span>
          </div>
          <div className="flex items-center gap-2 min-w-0">
            <Hash size={14} className="text-slate-400 shrink-0" />
            <span className="truncate font-mono" title={file.sha256Checksum ?? ''}>
              {file.sha256Checksum ? file.sha256Checksum.slice(0, 12) + '…' : 'N/A'}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
