import { useEffect, useState } from 'react';
import { api } from '../api/client';
import type { FileCategory, FileItem } from '../types';
import { assetUrl } from '../utils/env';

export interface FileVisualInfo {
  iconSrc: string;
  badge: string;
  bannerBg: string;
  badgeClass: string;
  isPdf: boolean;
  isRenderableImage: boolean;
}

const thumbnailCache = new Map<string, string>();

export function getFileVisualInfo(file: {
  originalName: string;
  mimeType: string;
  category: FileCategory;
}): FileVisualInfo {
  const name = (file.originalName || '').toLowerCase();
  const mime = (file.mimeType || '').toLowerCase();
  const extMatch = name.match(/\.([a-z0-9]+)$/);
  const ext = extMatch ? extMatch[1] : '';

  if (mime === 'application/pdf' || ext === 'pdf') {
    return {
      iconSrc: assetUrl('icons/pdf.svg'),
      badge: 'PDF',
      bannerBg: 'bg-gradient-to-br from-rose-50 to-red-100/70 dark:from-rose-950/50 dark:to-red-900/30',
      badgeClass: 'bg-red-600 text-white',
      isPdf: true,
      isRenderableImage: false,
    };
  }

  if (ext === 'doc' || ext === 'docx' || mime.includes('wordprocessingml') || mime.includes('msword')) {
    return {
      iconSrc: assetUrl('icons/word.svg'),
      badge: ext ? ext.toUpperCase() : 'DOC',
      bannerBg: 'bg-gradient-to-br from-blue-50 to-sky-100/70 dark:from-blue-950/50 dark:to-sky-900/30',
      badgeClass: 'bg-blue-600 text-white',
      isPdf: false,
      isRenderableImage: false,
    };
  }

  if (ext === 'xls' || ext === 'xlsx' || ext === 'csv' || mime.includes('spreadsheet') || mime.includes('excel')) {
    return {
      iconSrc: assetUrl('icons/excel.svg'),
      badge: ext ? ext.toUpperCase() : 'XLS',
      bannerBg: 'bg-gradient-to-br from-emerald-50 to-green-100/70 dark:from-emerald-950/50 dark:to-green-900/30',
      badgeClass: 'bg-emerald-600 text-white',
      isPdf: false,
      isRenderableImage: false,
    };
  }

  if (ext === 'ppt' || ext === 'pptx' || mime.includes('presentation') || mime.includes('powerpoint')) {
    return {
      iconSrc: assetUrl('icons/powerpoint.svg'),
      badge: ext ? ext.toUpperCase() : 'PPT',
      bannerBg: 'bg-gradient-to-br from-orange-50 to-amber-100/70 dark:from-orange-950/50 dark:to-amber-900/30',
      badgeClass: 'bg-orange-600 text-white',
      isPdf: false,
      isRenderableImage: false,
    };
  }

  if (mime.startsWith('image/') || ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg'].includes(ext)) {
    const isRaster = mime !== 'image/svg+xml' && ext !== 'svg';
    return {
      iconSrc: assetUrl('icons/image.svg'),
      badge: ext ? ext.toUpperCase() : 'IMG',
      bannerBg: 'bg-gradient-to-br from-pink-50 to-rose-100/70 dark:from-pink-950/40 dark:to-rose-900/30',
      badgeClass: 'bg-pink-600 text-white',
      isPdf: false,
      isRenderableImage: isRaster,
    };
  }

  if (mime.startsWith('video/') || ['mp4', 'mov', 'avi', 'mkv', 'webm'].includes(ext)) {
    return {
      iconSrc: assetUrl('icons/video.svg'),
      badge: ext ? ext.toUpperCase() : 'VIDEO',
      bannerBg: 'bg-gradient-to-br from-purple-50 to-violet-100/70 dark:from-purple-950/50 dark:to-violet-900/30',
      badgeClass: 'bg-purple-600 text-white',
      isPdf: false,
      isRenderableImage: false,
    };
  }

  if (mime.startsWith('audio/') || ['mp3', 'wav', 'flac', 'ogg', 'm4a'].includes(ext)) {
    return {
      iconSrc: assetUrl('icons/audio.svg'),
      badge: ext ? ext.toUpperCase() : 'AUDIO',
      bannerBg: 'bg-gradient-to-br from-teal-50 to-cyan-100/70 dark:from-teal-950/50 dark:to-cyan-900/30',
      badgeClass: 'bg-teal-600 text-white',
      isPdf: false,
      isRenderableImage: false,
    };
  }

  if (file.category === 'archive' || ['zip', 'rar', '7z', 'tar', 'gz'].includes(ext)) {
    return {
      iconSrc: assetUrl('icons/zip.svg'),
      badge: ext ? ext.toUpperCase() : 'ZIP',
      bannerBg: 'bg-gradient-to-br from-amber-50 to-yellow-100/70 dark:from-amber-950/50 dark:to-yellow-900/30',
      badgeClass: 'bg-amber-600 text-white',
      isPdf: false,
      isRenderableImage: false,
    };
  }

  if (ext === 'java') {
    return {
      iconSrc: assetUrl('icons/java.svg'),
      badge: 'JAVA',
      bannerBg: 'bg-gradient-to-br from-orange-50 to-red-100/60 dark:from-orange-950/40 dark:to-red-900/30',
      badgeClass: 'bg-orange-600 text-white',
      isPdf: false,
      isRenderableImage: false,
    };
  }

  if (ext === 'py') {
    return {
      iconSrc: assetUrl('icons/python.svg'),
      badge: 'PY',
      bannerBg: 'bg-gradient-to-br from-sky-50 to-amber-100/60 dark:from-sky-950/50 dark:to-amber-900/20',
      badgeClass: 'bg-sky-600 text-white',
      isPdf: false,
      isRenderableImage: false,
    };
  }

  if (ext === 'ts' || ext === 'tsx') {
    return {
      iconSrc: assetUrl('icons/code.svg'),
      badge: ext.toUpperCase(),
      bannerBg: 'bg-gradient-to-br from-blue-50 to-indigo-100/70 dark:from-blue-950/50 dark:to-indigo-900/30',
      badgeClass: 'bg-blue-600 text-white',
      isPdf: false,
      isRenderableImage: false,
    };
  }

  if (ext === 'js' || ext === 'jsx') {
    return {
      iconSrc: assetUrl('icons/js.svg'),
      badge: ext.toUpperCase(),
      bannerBg: 'bg-gradient-to-br from-yellow-50 to-amber-100/70 dark:from-yellow-950/40 dark:to-amber-900/30',
      badgeClass: 'bg-amber-500 text-slate-950',
      isPdf: false,
      isRenderableImage: false,
    };
  }

  if (ext === 'json' || mime === 'application/json') {
    return {
      iconSrc: assetUrl('icons/json.svg'),
      badge: 'JSON',
      bannerBg: 'bg-gradient-to-br from-slate-100 to-amber-50 dark:from-slate-800/80 dark:to-amber-950/30',
      badgeClass: 'bg-slate-700 text-white',
      isPdf: false,
      isRenderableImage: false,
    };
  }

  if (ext === 'md') {
    return {
      iconSrc: assetUrl('icons/markdown.svg'),
      badge: 'MD',
      bannerBg: 'bg-gradient-to-br from-indigo-50 to-slate-100 dark:from-indigo-950/50 dark:to-slate-800/60',
      badgeClass: 'bg-indigo-600 text-white',
      isPdf: false,
      isRenderableImage: false,
    };
  }

  if (ext === 'html' || ext === 'htm') {
    return {
      iconSrc: assetUrl('icons/html.svg'),
      badge: 'HTML',
      bannerBg: 'bg-gradient-to-br from-orange-50 to-rose-100/60 dark:from-orange-950/50 dark:to-rose-900/30',
      badgeClass: 'bg-orange-600 text-white',
      isPdf: false,
      isRenderableImage: false,
    };
  }

  if (ext === 'css') {
    return {
      iconSrc: assetUrl('icons/css.svg'),
      badge: 'CSS',
      bannerBg: 'bg-gradient-to-br from-sky-50 to-blue-100/70 dark:from-sky-950/50 dark:to-blue-900/30',
      badgeClass: 'bg-sky-600 text-white',
      isPdf: false,
      isRenderableImage: false,
    };
  }

  if (mime.startsWith('text/') || ext === 'txt' || ext === 'log') {
    return {
      iconSrc: assetUrl('icons/text.svg'),
      badge: ext ? ext.toUpperCase() : 'TXT',
      bannerBg: 'bg-gradient-to-br from-slate-100 to-slate-200/60 dark:from-slate-800/80 dark:to-slate-900/80',
      badgeClass: 'bg-slate-600 text-white',
      isPdf: false,
      isRenderableImage: false,
    };
  }

  return {
    iconSrc: assetUrl('icons/file.svg'),
    badge: ext ? ext.toUpperCase().slice(0, 5) : 'FILE',
    bannerBg: 'bg-gradient-to-br from-slate-100 to-slate-200/70 dark:from-slate-800/80 dark:to-slate-900/70',
    badgeClass: 'bg-slate-600 text-white',
    isPdf: false,
    isRenderableImage: false,
  };
}

export function FolderBadgeIcon({ size = 26 }: { size?: number }) {
  return (
    <div className="flex items-center justify-center rounded-xl bg-amber-50 dark:bg-amber-500/15 p-2 shrink-0">
      <img
        src={assetUrl('icons/folder.svg')}
        alt="Folder"
        style={{ width: size, height: size }}
        className="object-contain select-none"
      />
    </div>
  );
}

export function FileTypeIcon({
  file,
  size = 24,
}: {
  file: { originalName: string; mimeType: string; category: FileCategory };
  size?: number;
}) {
  const info = getFileVisualInfo(file);
  return (
    <div className="flex items-center justify-center rounded-xl bg-slate-100/80 dark:bg-slate-800/80 p-2 shrink-0">
      <img
        src={info.iconSrc}
        alt={info.badge}
        style={{ width: size, height: size }}
        className="object-contain select-none"
      />
    </div>
  );
}

export function FileCardThumbnail({
  file,
  fetchPreview,
  cachePrefix = 'own',
}: {
  file: FileItem;
  fetchPreview?: (fileId: string) => Promise<{ blob: Blob; contentType: string }>;
  cachePrefix?: string;
}) {
  const info = getFileVisualInfo(file);
  const cacheKey = `${cachePrefix}:${file.id}`;
  const [thumbUrl, setThumbUrl] = useState<string | null>(() =>
    info.isRenderableImage ? thumbnailCache.get(cacheKey) ?? null : null
  );

  useEffect(() => {
    if (!info.isRenderableImage) return;
    if (thumbnailCache.has(cacheKey)) {
      setThumbUrl(thumbnailCache.get(cacheKey)!);
      return;
    }

    let cancelled = false;
    const loader = fetchPreview ?? api.fetchPreviewBlob;
    loader(file.id)
      .then(({ blob }) => {
        if (cancelled) return;
        const url = URL.createObjectURL(blob);
        thumbnailCache.set(cacheKey, url);
        setThumbUrl(url);
      })
      .catch(() => {
        // Fallback to vector icon
      });

    return () => {
      cancelled = true;
    };
  }, [file.id, cacheKey, fetchPreview, info.isRenderableImage]);

  if (info.isRenderableImage && thumbUrl) {
    return (
      <div className="relative h-32 w-full rounded-xl overflow-hidden bg-slate-100 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700/70">
        <img
          src={thumbUrl}
          alt={file.originalName}
          className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-300"
        />
        <span
          className={`absolute bottom-2 left-2 px-2 py-0.5 rounded-md text-[10px] font-bold tracking-wide shadow-xs ${info.badgeClass}`}
        >
          {info.badge}
        </span>
      </div>
    );
  }

  return (
    <div
      className={`relative h-32 w-full rounded-xl flex flex-col items-center justify-center border border-slate-200/60 dark:border-slate-700/60 overflow-hidden ${info.bannerBg}`}
    >
      {info.isPdf ? (
        <div className="flex flex-col items-center justify-center gap-1.5">
          <div className="bg-white dark:bg-slate-900 rounded-xl p-2.5 shadow-sm border border-red-200/70 dark:border-red-900/50 group-hover:scale-105 transition-transform">
            <img src={info.iconSrc} alt="PDF" className="w-11 h-11 object-contain select-none" />
          </div>
          <span className="text-[10px] font-bold tracking-wider uppercase text-red-700 dark:text-red-300">
            PDF Document
          </span>
        </div>
      ) : (
        <img
          src={info.iconSrc}
          alt={info.badge}
          className="w-12 h-12 object-contain drop-shadow-xs group-hover:scale-110 transition-transform select-none"
        />
      )}

      <span
        className={`absolute bottom-2 left-2 px-2 py-0.5 rounded-md text-[10px] font-bold tracking-wide shadow-xs ${info.badgeClass}`}
      >
        {info.badge}
      </span>
    </div>
  );
}
