import { VirtualFile } from '../types/maia';

const TEXT_EXTENSIONS = new Set([
  'txt',
  'md',
  'py',
  'json',
  'csv',
  'log',
  'ts',
  'tsx',
  'js',
  'jsx',
  'html',
  'css',
  'yml',
  'yaml',
  'xml',
  'toml',
  'ini',
  'env',
]);

const MAX_HASH_BYTES = 10 * 1024 * 1024; // 10 Mo max pour le hash navigateur
const MAX_PREVIEW_BYTES = 64 * 1024; // 64 Ko max pour aperçu texte

function getExtension(name: string): string {
  const parts = name.split('.');
  if (parts.length < 2) return '';
  return parts[parts.length - 1].toLowerCase();
}

async function computeFileHash(file: File): Promise<string> {
  if (file.size <= MAX_HASH_BYTES && typeof crypto !== 'undefined' && crypto.subtle) {
    try {
      const buf = await file.arrayBuffer();
      const digest = await crypto.subtle.digest('SHA-256', buf);
      const hex = Array.from(new Uint8Array(digest))
        .slice(0, 4)
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
      return `sha256:${hex}`;
    } catch {
      // Fallback below
    }
  }
  return `size:${file.size}-${file.lastModified}`;
}

async function readSafePreview(file: File, ext: string): Promise<string> {
  if (!TEXT_EXTENSIONS.has(ext)) {
    return `[Fichier binaire .${ext || 'inconnu'} · ${(file.size / 1024).toFixed(1)} Ko — métadonnées uniquement, lecture brute désactivée par sécurité]`;
  }
  try {
    const slice = file.slice(0, MAX_PREVIEW_BYTES);
    const text = await slice.text();
    if (file.size > MAX_PREVIEW_BYTES) {
      return `${text.slice(0, 3000)}\n\n[… Aperçu tronqué à 3 000 caractères (Section 2.2) …]`;
    }
    return text.slice(0, 3000);
  } catch {
    return '[Impossible de lire l’aperçu textuel de ce fichier]';
  }
}

export interface ImportedFolderResult {
  rootFolder: string;
  importedFiles: VirtualFile[];
}

export async function loadFromFileList(fileList: FileList): Promise<ImportedFolderResult | null> {
  const all = Array.from(fileList);
  if (all.length === 0) return null;

  const firstRel = all[0].webkitRelativePath || all[0].name;
  const rootName = firstRel.includes('/') ? firstRel.split('/')[0] : 'DossierLocal';
  const rootFolder = `/${rootName}`;

  const importedFiles: VirtualFile[] = [];

  for (const file of all) {
    // Ignorer les fichiers cachés système très courants (.DS_Store, Thumbs.db)
    if (file.name === '.DS_Store' || file.name === 'Thumbs.db') continue;

    const rel = file.webkitRelativePath || `${rootName}/${file.name}`;
    const segments = rel.split('/');
    const parentSegments = segments.slice(0, -1);
    const folder = `/${parentSegments.join('/')}`;
    const ext = getExtension(file.name);
    const hash = await computeFileHash(file);
    const content = await readSafePreview(file, ext);

    importedFiles.push({
      id: `local-${Math.random().toString(36).slice(2, 9)}`,
      name: file.name,
      folder,
      extension: ext || 'bin',
      sizeBytes: file.size,
      modifiedAt: new Date(file.lastModified || Date.now()).toISOString(),
      hash,
      content,
      quarantined: false,
      source: 'local',
      relativePath: `/${rel}`,
    });
  }

  return { rootFolder, importedFiles };
}

interface DirectoryHandleLike {
  name: string;
  values: () => AsyncIterable<FileHandleLike | DirectoryHandleLike>;
  kind: 'directory' | 'file';
}

interface FileHandleLike {
  name: string;
  kind: 'file' | 'directory';
  getFile: () => Promise<File>;
}

export async function loadFromDirectoryHandle(
  dirHandle: DirectoryHandleLike,
): Promise<ImportedFolderResult> {
  const rootFolder = `/${dirHandle.name}`;
  const importedFiles: VirtualFile[] = [];

  async function walk(handle: DirectoryHandleLike, currentPath: string) {
    for await (const entry of handle.values()) {
      if (entry.kind === 'directory') {
        // Ignore common heavy dependency folders to protect memory (Section 2.2)
        if (
          entry.name === 'node_modules' ||
          entry.name === '.git' ||
          entry.name === '__pycache__' ||
          entry.name === '.venv'
        ) {
          continue;
        }
        await walk(entry as DirectoryHandleLike, `${currentPath}/${entry.name}`);
      } else if (entry.kind === 'file') {
        if (entry.name === '.DS_Store' || entry.name === 'Thumbs.db') continue;
        const file = await (entry as FileHandleLike).getFile();
        const ext = getExtension(file.name);
        const hash = await computeFileHash(file);
        const content = await readSafePreview(file, ext);
        importedFiles.push({
          id: `local-${Math.random().toString(36).slice(2, 9)}`,
          name: file.name,
          folder: currentPath,
          extension: ext || 'bin',
          sizeBytes: file.size,
          modifiedAt: new Date(file.lastModified || Date.now()).toISOString(),
          hash,
          content,
          quarantined: false,
          source: 'local',
          relativePath: `${currentPath}/${file.name}`,
        });
      }
    }
  }

  await walk(dirHandle, rootFolder);
  return { rootFolder, importedFiles };
}
