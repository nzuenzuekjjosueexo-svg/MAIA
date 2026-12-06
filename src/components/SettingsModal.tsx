import React, { useEffect } from 'react';
import {
  ClipboardList,
  FolderKanban,
  ScrollText,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  AgentContract,
  AuditEntry,
  SecurityPolicy,
  SettingsTab,
  SkillContract,
  VirtualFile,
} from '../types/maia';
import { KuraFilesView } from './KuraFilesView';
import { RegistryView } from './RegistryView';
import { JournalView } from './JournalView';
import { InspectionView } from './InspectionView';

interface SettingsModalProps {
  isOpen: boolean;
  activeTab: SettingsTab;
  onChangeTab: (tab: SettingsTab) => void;
  onClose: () => void;
  files: VirtualFile[];
  agents: AgentContract[];
  skills: SkillContract[];
  policy: SecurityPolicy;
  allKnownFolders: string[];
  auditLog: AuditEntry[];
  selectedFileId: string | null;
  isImportingFolder: boolean;
  onSelectFile: (file: VirtualFile | null) => void;
  onRequestQuarantine: (file: VirtualFile) => void;
  onRequestRestore: (file: VirtualFile) => void;
  onRequestRename: (file: VirtualFile, newName: string) => void;
  onRequestOrganize: () => void;
  onPickLocalFolder: () => void;
  onAddCustomFolder: (folderPath: string) => void;
  onToggleSkill: (skillId: string) => void;
  onToggleFolderPermission: (folder: string) => void;
  onTogglePolicyFlag: (
    flag: 'requireConfirmationForQuarantine' | 'requireConfirmationForRestore',
  ) => void;
  onResetSandbox: () => void;
}

const TABS: Array<{
  id: SettingsTab;
  label: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: 'files', label: 'Fichiers (Kura)', icon: FolderKanban },
  { id: 'registry', label: 'Registre & Permissions', icon: ShieldCheck },
  { id: 'journal', label: 'Journal d’audit', icon: ScrollText },
  { id: 'inspection', label: 'Inspection Phase 0', icon: ClipboardList },
];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  activeTab,
  onChangeTab,
  onClose,
  files,
  agents,
  skills,
  policy,
  allKnownFolders,
  auditLog,
  selectedFileId,
  isImportingFolder,
  onSelectFile,
  onRequestQuarantine,
  onRequestRestore,
  onRequestRename,
  onRequestOrganize,
  onPickLocalFolder,
  onAddCustomFolder,
  onToggleSkill,
  onToggleFolderPermission,
  onTogglePolicyFlag,
  onResetSandbox,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Paramètres et espace MAIA"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-[1px] sm:p-4 lg:p-6"
    >
      <div className="bg-slate-50 w-full h-full sm:h-[90vh] sm:max-w-6xl sm:rounded-2xl border border-slate-200 shadow-xl flex flex-col overflow-hidden">
        <header className="bg-white border-b border-slate-200 px-4 sm:px-6 py-3.5 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <h2 className="font-display text-base sm:text-lg font-semibold text-slate-900 truncate">
              Paramètres & Outils MAIA
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer les paramètres"
            className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-full transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </header>

        <div className="bg-white border-b border-slate-200 px-4 sm:px-6 py-2 flex items-center gap-1.5 overflow-x-auto shrink-0">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onChangeTab(tab.id)}
                className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs sm:text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
          <div className="max-w-5xl mx-auto">
            {activeTab === 'files' && (
              <KuraFilesView
                files={files}
                policy={policy}
                allKnownFolders={allKnownFolders}
                selectedFileId={selectedFileId}
                isImportingFolder={isImportingFolder}
                onSelectFile={onSelectFile}
                onRequestQuarantine={onRequestQuarantine}
                onRequestRestore={onRequestRestore}
                onRequestRename={onRequestRename}
                onRequestOrganize={onRequestOrganize}
                onPickLocalFolder={onPickLocalFolder}
              />
            )}

            {activeTab === 'registry' && (
              <RegistryView
                agents={agents}
                skills={skills}
                policy={policy}
                allKnownFolders={allKnownFolders}
                onToggleSkill={onToggleSkill}
                onToggleFolderPermission={onToggleFolderPermission}
                onAddCustomFolder={onAddCustomFolder}
                onPickLocalFolder={onPickLocalFolder}
                onTogglePolicyFlag={onTogglePolicyFlag}
              />
            )}

            {activeTab === 'journal' && (
              <JournalView entries={auditLog} onResetSandbox={onResetSandbox} />
            )}

            {activeTab === 'inspection' && <InspectionView />}
          </div>
        </div>
      </div>
    </div>
  );
};
