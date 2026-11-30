export interface ExtractedUploadPayload {
  files: File[];
  relativePaths: string[];
  rootFolderName?: string;
}

interface WebkitFileSystemEntry {
  isFile: boolean;
  isDirectory: boolean;
  name: string;
  fullPath: string;
}

interface WebkitFileEntry extends WebkitFileSystemEntry {
  file: (success: (file: File) => void, error?: (err: unknown) => void) => void;
}

interface WebkitDirectoryReader {
  readEntries: (
    success: (entries: WebkitFileSystemEntry[]) => void,
    error?: (err: unknown) => void
  ) => void;
}

interface WebkitDirectoryEntry extends WebkitFileSystemEntry {
  createReader: () => WebkitDirectoryReader;
}

export function extractFromFolderInput(fileList: FileList | null): ExtractedUploadPayload {
  if (!fileList || fileList.length === 0) {
    return { files: [], relativePaths: [] };
  }
  const files: File[] = [];
  const relativePaths: string[] = [];
  let rootFolderName: string | undefined;

  for (let i = 0; i < fileList.length; i++) {
    const file = fileList[i];
    const rel = (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
    if (!rootFolderName && rel.includes('/')) {
      rootFolderName = rel.split('/')[0];
    }
    files.push(file);
    relativePaths.push(rel);
  }

  return { files, relativePaths, rootFolderName };
}

async function readAllDirectoryEntries(
  reader: WebkitDirectoryReader
): Promise<WebkitFileSystemEntry[]> {
  const results: WebkitFileSystemEntry[] = [];
  while (true) {
    const batch = await new Promise<WebkitFileSystemEntry[]>((resolve, reject) => {
      reader.readEntries(resolve, reject);
    });
    if (batch.length === 0) break;
    results.push(...batch);
  }
  return results;
}

async function walkEntry(
  entry: WebkitFileSystemEntry,
  prefix: string,
  files: File[],
  relativePaths: string[]
): Promise<void> {
  if (entry.isFile) {
    const fileEntry = entry as WebkitFileEntry;
    const file = await new Promise<File>((resolve, reject) => {
      fileEntry.file(resolve, reject);
    });
    const relPath = prefix ? `${prefix}/${file.name}` : file.name;
    files.push(file);
    relativePaths.push(relPath);
  } else if (entry.isDirectory) {
    const dirEntry = entry as WebkitDirectoryEntry;
    const nextPrefix = prefix ? `${prefix}/${entry.name}` : entry.name;
    const entries = await readAllDirectoryEntries(dirEntry.createReader());
    for (const child of entries) {
      await walkEntry(child, nextPrefix, files, relativePaths);
    }
  }
}

export async function extractFromDataTransfer(
  dataTransfer: DataTransfer
): Promise<ExtractedUploadPayload> {
  const files: File[] = [];
  const relativePaths: string[] = [];
  let rootFolderName: string | undefined;

  const items = dataTransfer.items;
  if (items && items.length > 0) {
    const entries: WebkitFileSystemEntry[] = [];
    for (let i = 0; i < items.length; i++) {
      const item = items[i] as DataTransferItem & {
        webkitGetAsEntry?: () => WebkitFileSystemEntry | null;
      };
      if (item.kind === 'file' && typeof item.webkitGetAsEntry === 'function') {
        const entry = item.webkitGetAsEntry();
        if (entry) {
          if (entry.isDirectory && !rootFolderName) {
            rootFolderName = entry.name;
          }
          entries.push(entry);
        }
      }
    }

    if (entries.length > 0) {
      for (const entry of entries) {
        await walkEntry(entry, '', files, relativePaths);
      }
      return { files, relativePaths, rootFolderName };
    }
  }

  // Fallback for plain file drops
  if (dataTransfer.files?.length) {
    for (let i = 0; i < dataTransfer.files.length; i++) {
      const f = dataTransfer.files[i];
      files.push(f);
      relativePaths.push(f.name);
    }
  }

  return { files, relativePaths, rootFolderName };
}
