import React, { useMemo, useState } from 'react';
import {
  ArchiveRestore,
  CopyCheck,
  FileText,
  FolderKanban,
  FolderPlus,
  Loader2,
  Lock,
  Pencil,
  Search,
  ShieldAlert,
} from 'lucide-react';
import { DuplicateGroup, SecurityPolicy, VirtualFile } from '../types/maia';
import {
  computeDuplicateGroups,
  formatBytes,
  formatIsoDate,
  isFolderAllowedByPolicy,
} from '../core/kajiEngine';
import { runAdvancedSearch } from '../core/advancedSearch';

interface KuraFilesViewProps {
  files: VirtualFile[];
  policy: SecurityPolicy;
  allKnownFolders: string[];
  selectedFileId: string | null;
  isImportingFolder: boolean;
  onSelectFile: (file: VirtualFile | null) => void;
  onRequestQuarantine: (file: VirtualFile) => void;
  onRequestRestore: (file: VirtualFile) => void;
  onRequestRename: (file: VirtualFile, newName: string) => void;
  onRequestOrganize: () => void;
  onPickLocalFolder: () => void;
}

type SortKey = 'relevance' | 'date' | 'name' | 'size';

export const KuraFilesView: React.FC<KuraFilesViewProps> = ({
  files,
  policy,
  allKnownFolders,
  selectedFileId,
  isImportingFolder,
  onSelectFile,
  onRequestQuarantine,
  onRequestRestore,
  onRequestRename,
  onRequestOrganize,
  onPickLocalFolder,
}) => {
  const [search, setSearch] = useState('');
  const [folderFilter, setFolderFilter] = useState<string>('ALL');
  const [sortBy, setSortBy] = useState<SortKey>('date');
  const [showDuplicatesOnly, setShowDuplicatesOnly] = useState(false);
  const [renameDraft, setRenameDraft] = useState('');

  const duplicateGroups: DuplicateGroup[] = useMemo(
    () =>
      computeDuplicateGroups(
        files.filter((f) => isFolderAllowedByPolicy(f.folder, policy.allowedFolders)),
      ),
    [files, policy.allowedFolders],
  );

  const duplicateIds = useMemo(() => {
    const ids = new Set<string>();
    for (const g of duplicateGroups) {
      for (const f of g.files) ids.add(f.id);
    }
    return ids;
  }, [duplicateGroups]);

  const searchOutcome = useMemo(() => {
    const q = search.trim();
    if (!q) return null;
    return runAdvancedSearch(q, files);
  }, [files, search]);

  const matchReasonMap = useMemo(() => {
    const map = new Map<string, string[]>();
    if (searchOutcome) {
      for (const m of searchOutcome.matches) {
        map.set(m.fileId, m.reasons);
      }
    }
    return map;
  }, [searchOutcome]);

  const filteredFiles = useMemo(() => {
    const baseList = searchOutcome ? searchOutcome.files : files;
    const filtered = baseList.filter((f) => {
      if (
        folderFilter !== 'ALL' &&
        f.folder !== folderFilter &&
        !f.folder.startsWith(`${folderFilter}/`)
      ) {
        return false;
      }
      if (showDuplicatesOnly && !duplicateIds.has(f.id)) return false;
      return true;
    });

    if (searchOutcome && sortBy === 'relevance') {
      return filtered;
    }

    return [...filtered].sort((a, b) => {
      if (sortBy === 'name') return a.name.localeCompare(b.name, 'fr');
      if (sortBy === 'size') return b.sizeBytes - a.sizeBytes;
      return b.modifiedAt.localeCompare(a.modifiedAt);
    });
  }, [files, searchOutcome, folderFilter, showDuplicatesOnly, duplicateIds, sortBy]);

  const selectedFile =
    files.find((f) => f.id === selectedFileId) ?? filteredFiles[0] ?? null;

  const isFolderAllowed = (folder: string) =>
    isFolderAllowedByPolicy(folder, policy.allowedFolders);

  const localFileCount = files.filter((f) => f.source === 'local').length;

  const handleRenameSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile || !renameDraft.trim()) return;
    onRequestRename(selectedFile, renameDraft.trim());
    setRenameDraft('');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Agent Kura — Dossiers autorisés et fichiers
          </h1>
          <p className="text-sm text-slate-600 max-w-2xl leading-relaxed">
            Recherche tolérante aux fautes d’orthographe et équivalents sémantiques, simulation de classement et renommage réversible avec confirmation.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onRequestOrganize}
            className="inline-flex items-center justify-center gap-2 px-3.5 py-2.5 text-xs sm:text-sm font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FolderKanban className="w-4 h-4" />
            <span>Simuler rangement</span>
          </button>

          <button
            type="button"
            onClick={onPickLocalFolder}
            disabled={isImportingFolder}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isImportingFolder ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Indexation…</span>
              </>
            ) : (
              <>
                <FolderPlus className="w-4 h-4" />
                <span>Dossier sur mon PC</span>
              </>
            )}
          </button>
        </div>
      </div>

      {localFileCount > 0 && (
        <div className="text-xs text-slate-600 bg-white border border-slate-200 rounded-lg px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <span>
            <strong className="text-slate-900">{localFileCount} fichier(s) local(aux)</strong>{' '}
            chargé(s) depuis votre ordinateur pour navigation et analyse par Kura.
          </span>
          <span className="font-mono text-slate-500">
            {allKnownFolders.length} dossier(s) répertorié(s)
          </span>
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center gap-3">
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                if (e.target.value.trim()) setSortBy('relevance');
              }}
              placeholder="Recherche avancée : nom, faute de frappe (« fature »), ou équivalent (« document », « brouillon », « photo »)..."
              className="w-full pl-9 pr-3.5 py-2 text-sm bg-slate-50 border border-slate-200 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
              {(
                [
                  ...(search.trim() ? [{ id: 'relevance' as const, label: 'Pertinence' }] : []),
                  { id: 'date' as const, label: 'Par date' },
                  { id: 'name' as const, label: 'Par nom' },
                  { id: 'size' as const, label: 'Par taille' },
                ]
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSortBy(opt.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    sortBy === opt.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setShowDuplicatesOnly((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                showDuplicatesOnly
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <CopyCheck className="w-3.5 h-3.5" />
              <span>Doublons ({duplicateIds.size})</span>
            </button>
          </div>
        </div>

        {searchOutcome && searchOutcome.expandedLabels.length > 0 && (
          <div className="text-xs text-slate-600">
            Équivalents activés : <span className="font-medium text-slate-900">{searchOutcome.expandedLabels.join(', ')}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-3">
          <button
            type="button"
            onClick={() => setFolderFilter('ALL')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              folderFilter === 'ALL'
                ? 'bg-slate-900 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            Tous les dossiers ({files.length})
          </button>
          {allKnownFolders.map((folder) => (
            <button
              key={folder}
              type="button"
              onClick={() => setFolderFilter(folder)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                folderFilter === folder
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {folder}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg overflow-hidden">
          {filteredFiles.length === 0 ? (
            <div className="p-8 text-center space-y-2">
              <FileText className="w-7 h-7 text-slate-400 mx-auto" />
              <p className="text-sm font-medium text-slate-900">
                Aucun fichier dans ce dossier ou filtre
              </p>
              <p className="text-xs text-slate-500">
                Essayez un autre mot-clé, un équivalent sémantique ou sélectionnez un dossier PC.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                    <th className="py-2.5 px-4">Nom</th>
                    <th className="py-2.5 px-3">Dossier</th>
                    <th className="py-2.5 px-3 text-right">Taille</th>
                    <th className="py-2.5 px-4 text-right">Statut</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredFiles.map((file) => {
                    const allowed = isFolderAllowed(file.folder);
                    const isSelected = selectedFile?.id === file.id;
                    const isDup = duplicateIds.has(file.id);
                    const reasons = matchReasonMap.get(file.id);
                    return (
                      <tr
                        key={file.id}
                        onClick={() => onSelectFile(file)}
                        className={`cursor-pointer transition-colors align-top ${
                          isSelected ? 'bg-blue-50/60' : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="py-2.5 px-4">
                          <div className="font-medium text-slate-900 truncate max-w-[220px]">
                            {file.name}
                          </div>
                          {reasons && reasons.length > 0 && (
                            <div className="text-[11px] text-blue-700">
                              {reasons.join(' · ')}
                            </div>
                          )}
                          {isDup && (
                            <div className="text-xs text-amber-700 font-mono">
                              Doublon · {file.hash}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-xs text-slate-600 max-w-[180px] truncate">
                          {file.folder}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-xs text-slate-600">
                          {formatBytes(file.sizeBytes)}
                        </td>
                        <td className="py-2.5 px-4 text-right text-xs whitespace-nowrap">
                          {!allowed ? (
                            <span className="text-red-700 font-medium">Accès restreint</span>
                          ) : file.quarantined ? (
                            <span className="text-amber-700 font-medium">En quarantaine</span>
                          ) : file.source === 'local' ? (
                            <span className="text-blue-700 font-medium">PC local</span>
                          ) : (
                            <span className="text-emerald-700 font-medium">Autorisé</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <aside className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          {selectedFile ? (
            <>
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base font-semibold text-slate-900 truncate">
                    {selectedFile.name}
                  </h2>
                  <span className="font-mono text-xs text-slate-500 uppercase shrink-0">
                    .{selectedFile.extension}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 font-mono tabular-nums">
                  <span>{selectedFile.folder}</span>
                  <span aria-hidden="true">·</span>
                  <span>{formatBytes(selectedFile.sizeBytes)}</span>
                  <span aria-hidden="true">·</span>
                  <span>{formatIsoDate(selectedFile.modifiedAt)}</span>
                </div>
                {selectedFile.previousName && (
                  <div className="text-xs text-slate-500 font-mono">
                    Ancien nom : {selectedFile.previousName}
                  </div>
                )}
              </div>

              {!isFolderAllowed(selectedFile.folder) ? (
                <div className="p-4 bg-red-50 border border-red-200 rounded-md flex items-start gap-2.5 text-sm text-red-800">
                  <Lock className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    Le dossier {selectedFile.folder} est retiré des permissions autorisées. Kura refuse la lecture du contenu.
                  </span>
                </div>
              ) : (
                <>
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <span className="font-medium text-slate-700">
                        Aperçu du contenu (donnée non fiable · Section 8.5)
                      </span>
                      <span className="font-mono">{selectedFile.hash}</span>
                    </div>
                    <pre className="p-3.5 bg-slate-50 border border-slate-200 rounded-md text-xs font-mono text-slate-700 whitespace-pre-wrap leading-relaxed max-h-48 overflow-y-auto">
                      {selectedFile.content}
                    </pre>
                  </div>

                  {!selectedFile.quarantined && (
                    <form onSubmit={handleRenameSubmit} className="pt-2 border-t border-slate-100 space-y-2">
                      <label className="block text-xs font-medium text-slate-700">
                        Renommage réversible (avec simulation Kura)
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={renameDraft}
                          onChange={(e) => setRenameDraft(e.target.value)}
                          placeholder={selectedFile.name}
                          className="flex-1 min-w-0 px-3 py-1.5 text-xs font-mono bg-slate-50 border border-slate-200 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white"
                        />
                        <button
                          type="submit"
                          disabled={!renameDraft.trim()}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span>Renommer</span>
                        </button>
                      </div>
                    </form>
                  )}

                  <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
                    {selectedFile.quarantined ? (
                      <button
                        type="button"
                        onClick={() => onRequestRestore(selectedFile)}
                        className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <ArchiveRestore className="w-3.5 h-3.5" />
                        <span>
                          Restaurer vers {selectedFile.originalFolder ?? '/Téléchargements'}
                        </span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onRequestQuarantine(selectedFile)}
                        className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-amber-900 bg-amber-100 hover:bg-amber-200 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <ShieldAlert className="w-3.5 h-3.5" />
                        <span>Mettre en quarantaine réversible</span>
                      </button>
                    )}
                    <span className="text-xs text-slate-500">
                      Suppression définitive désactivée
                    </span>
                  </div>
                </>
              )}
            </>
          ) : (
            <p className="text-sm text-slate-500">
              Sélectionnez un fichier dans la liste pour consulter ses métadonnées.
            </p>
          )}
        </aside>
      </div>
    </div>
  );
};
