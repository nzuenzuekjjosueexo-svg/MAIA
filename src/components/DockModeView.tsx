import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CornerDownLeft,
  ExternalLink,
  FileText,
  FolderPlus,
  Loader2,
  Maximize2,
  Search,
  Settings,
  Terminal,
  XCircle,
} from 'lucide-react';
import {
  ChatMessage,
  PendingConfirmation,
  TobiraTargetId,
  VirtualFile,
} from '../types/maia';
import { normalizeText, runAdvancedSearch } from '../core/advancedSearch';
import { formatBytes } from '../core/kajiEngine';

interface DockModeViewProps {
  messages: ChatMessage[];
  files: VirtualFile[];
  isBusy: boolean;
  isImportingFolder: boolean;
  pendingConfirmation: PendingConfirmation | null;
  onSendMessage: (text: string) => void;
  onConfirmAction: (confirmation: PendingConfirmation) => void;
  onCancelAction: (confirmation: PendingConfirmation) => void;
  onOpenFileInSettings: (file: VirtualFile) => void;
  onPickLocalFolder: () => void;
  onOpenSettings: () => void;
  onSwitchToWindow: () => void;
  onLaunchTobiraTarget: (target: TobiraTargetId) => void;
}

interface UeliItem {
  id: string;
  kind: 'file' | 'command' | 'action';
  title: string;
  subtitle: string;
  payload: string;
  file?: VirtualFile;
}

const QUICK_COMMANDS: UeliItem[] = [
  {
    id: 'cmd-kagami',
    kind: 'command',
    title: 'Audit sécurité & intégrité (Kura + Kagami)',
    subtitle: 'Contrôler les permissions, le journal et les scripts suspects',
    payload: 'Fais un audit complet de sécurité et du journal avec Kagami',
  },
  {
    id: 'cmd-tsumugi',
    kind: 'command',
    title: 'Analyser le code sans exécution (Kura + Tsumugi)',
    subtitle: 'Inspection statique des scripts et motifs à risque',
    payload: 'Demande à Tsumugi d’analyser le code dans mes dossiers autorisés',
  },
  {
    id: 'cmd-ami',
    kind: 'command',
    title: 'Recherche Web contrôlée (Ami)',
    subtitle: 'Interroger le Web avec sources vérifiées, isolé des fichiers locaux',
    payload: 'Recherche sur le Web les nouveautés officielles de Python 3.13 avec Ami',
  },
  {
    id: 'cmd-koyomi',
    kind: 'command',
    title: 'Agenda & prochains rappels (Koyomi)',
    subtitle: 'Consulter ou ajouter un rappel localement',
    payload: 'Affiche mon agenda et mes prochains rappels avec Koyomi',
  },
  {
    id: 'cmd-kodo',
    kind: 'command',
    title: 'Métriques système en lecture seule (Kodo)',
    subtitle: 'CPU, RAM disponible et runtime serveur sans shell',
    payload: 'Demande à Kodo les métriques système CPU et mémoire',
  },
  {
    id: 'cmd-tobira',
    kind: 'command',
    title: 'Ouvrir le journal d’audit (Tobira)',
    subtitle: 'Accès contrôlé sur liste blanche',
    payload: 'Tobira ouvre le journal d’audit',
  },
  {
    id: 'act-folder',
    kind: 'action',
    title: 'Ajouter un dossier de votre PC',
    subtitle: 'Autoriser Kura à naviguer dans un nouveau répertoire',
    payload: '__PICK_FOLDER__',
  },
  {
    id: 'act-window',
    kind: 'action',
    title: 'Ouvrir la fenêtre complète MAIA',
    subtitle: 'Basculer vers l’espace de travail complet',
    payload: '__OPEN_WINDOW__',
  },
];

export const DockModeView: React.FC<DockModeViewProps> = ({
  messages,
  files,
  isBusy,
  isImportingFolder,
  pendingConfirmation,
  onSendMessage,
  onConfirmAction,
  onCancelAction,
  onOpenFileInSettings,
  onPickLocalFolder,
  onOpenSettings,
  onSwitchToWindow,
  onLaunchTobiraTarget,
}) => {
  const [draft, setDraft] = useState('');
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [showReply, setShowReply] = useState(messages.length > 0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    if (messages.length > 0) {
      setShowReply(true);
    }
  }, [messages.length]);

  const recentMessages = messages.slice(-2);
  const lastKaji = [...messages].reverse().find((m) => m.role === 'kaji');

  const suggestions = useMemo<UeliItem[]>(() => {
    const clean = draft.trim();
    if (!clean) {
      return QUICK_COMMANDS;
    }

    const norm = normalizeText(clean);
    const items: UeliItem[] = [];

    const activeFiles = files.filter((f) => !f.quarantined);
    const searchRes = runAdvancedSearch(clean, activeFiles);
    const reasonMap = new Map(
      searchRes.matches.map((m) => [m.fileId, m.reasons]),
    );

    for (const file of searchRes.files.slice(0, 4)) {
      const reasons = reasonMap.get(file.id) ?? [];
      items.push({
        id: `file-${file.id}`,
        kind: 'file',
        title: file.name,
        subtitle: `${file.folder} · ${formatBytes(file.sizeBytes)}${reasons.length ? ` (${reasons.join(' · ')})` : ''}`,
        payload: file.id,
        file,
      });
    }

    for (const cmd of QUICK_COMMANDS) {
      if (
        normalizeText(cmd.title).includes(norm) ||
        normalizeText(cmd.subtitle).includes(norm)
      ) {
        items.push(cmd);
      }
    }

    items.push({
      id: 'cmd-ask-kaji',
      kind: 'command',
      title: `Demander à Kaji : « ${clean} »`,
      subtitle: 'Transmettre la requête au superviseur Kaji → Kura',
      payload: clean,
    });

    return items.slice(0, 6);
  }, [draft, files]);

  useEffect(() => {
    setSelectedIdx(0);
  }, [draft]);

  const executeItem = (item: UeliItem) => {
    if (isBusy) return;
    if (item.payload === '__PICK_FOLDER__') {
      onPickLocalFolder();
      return;
    }
    if (item.payload === '__OPEN_WINDOW__') {
      onSwitchToWindow();
      return;
    }
    if (item.kind === 'file' && item.file) {
      onOpenFileInSettings(item.file);
      return;
    }
    setShowReply(true);
    onSendMessage(item.payload);
    setDraft('');
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (suggestions.length > 0) {
        setSelectedIdx((i) => (i + 1) % suggestions.length);
      }
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (suggestions.length > 0) {
        setSelectedIdx((i) => (i - 1 + suggestions.length) % suggestions.length);
      }
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      if (draft.trim()) {
        setDraft('');
      } else {
        onSwitchToWindow();
      }
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      const target = suggestions[selectedIdx];
      if (target) {
        executeItem(target);
      } else if (draft.trim()) {
        setShowReply(true);
        onSendMessage(draft.trim());
        setDraft('');
      }
    }
  };

  return (
    <div className="h-dvh w-full bg-slate-100/90 flex flex-col items-center overflow-y-auto px-3 sm:px-6 pt-4 sm:pt-12 pb-8">
      <div className="w-full max-w-2xl flex items-center justify-between gap-3 mb-4">
        <div className="text-xs text-slate-600">
          Lanceur flottant <strong className="text-slate-900">MAIA Dock</strong> (style Ueli / Spotlight)
        </div>
        <button
          type="button"
          onClick={onSwitchToWindow}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg shadow-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Maximize2 className="w-3.5 h-3.5" />
          <span>Fenêtre complète</span>
        </button>
      </div>

      {/* Palette flottante centrée style Ueli */}
      <div className="w-full max-w-2xl bg-white border border-slate-300/90 rounded-2xl shadow-2xl overflow-hidden maia-message-enter">
        <div className="px-4 py-3.5 flex items-center gap-3 border-b border-slate-100">
          <div className="w-8 h-8 rounded-lg bg-slate-900 text-white flex items-center justify-center text-xs font-semibold shrink-0">
            {isBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : '舵'}
          </div>

          <Search className="w-4 h-4 text-slate-400 shrink-0 hidden sm:block" />

          <input
            ref={inputRef}
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Rechercher un fichier Kura ou parler à Kaji…"
            aria-label="Lanceur rapide MAIA style Ueli"
            className="flex-1 min-w-0 bg-transparent text-sm sm:text-base text-slate-900 placeholder:text-slate-400 focus:outline-none"
          />

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={onPickLocalFolder}
              disabled={isImportingFolder}
              title="Ajouter un dossier PC"
              aria-label="Ajouter un dossier PC"
              className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
            >
              <FolderPlus className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onOpenSettings}
              title="Paramètres et fichiers Kura"
              aria-label="Paramètres"
              className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
            >
              <Settings className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onSwitchToWindow}
              title="Basculer en mode Fenêtre"
              aria-label="Basculer en mode Fenêtre"
              className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
            >
              <Maximize2 className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Barre d'état animée lorsque Kaji <-> Kura travaille */}
        {lastKaji?.isLoading && lastKaji.loadingSteps && (
          <div className="px-4 py-2 bg-blue-50/70 border-b border-blue-100 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs font-medium text-blue-900 min-w-0">
              <Loader2 className="w-3.5 h-3.5 text-blue-600 animate-spin shrink-0" />
              <span className="truncate">
                {lastKaji.loadingSteps[lastKaji.currentStepIndex ?? 0]}
              </span>
            </div>
            <div className="flex items-center gap-1 shrink-0" aria-hidden="true">
              <span className="w-1.5 h-1.5 rounded-full bg-blue-600 maia-typing-dot" />
              <span className="w-1.5 h-1.5 rounded-full bg-blue-600 maia-typing-dot maia-typing-dot-2" />
              <span className="w-1.5 h-1.5 rounded-full bg-blue-600 maia-typing-dot maia-typing-dot-3" />
            </div>
          </div>
        )}

        {/* Suggestions instantanées style Ueli */}
        <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
          {suggestions.map((item, idx) => {
            const active = idx === selectedIdx;
            const kindLabel =
              item.kind === 'file'
                ? 'FICHIER'
                : item.kind === 'action'
                  ? 'ACTION'
                  : 'KAJI';

            return (
              <button
                key={item.id}
                type="button"
                onMouseEnter={() => setSelectedIdx(idx)}
                onClick={() => executeItem(item)}
                className={`w-full px-4 py-2.5 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                  active ? 'bg-[#e8f0fe]' : 'bg-white hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-7 h-7 rounded-md flex items-center justify-center shrink-0 ${
                      active
                        ? 'bg-blue-700 text-white'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {item.kind === 'file' ? (
                      <FileText className="w-3.5 h-3.5" />
                    ) : item.kind === 'action' ? (
                      <ArrowRight className="w-3.5 h-3.5" />
                    ) : (
                      <Terminal className="w-3.5 h-3.5" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs sm:text-sm font-medium text-slate-900 truncate">
                      {item.title}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate">
                      {item.subtitle}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <span className="font-mono text-[10px] font-semibold tracking-wide text-slate-500">
                    {kindLabel}
                  </span>
                  {active && (
                    <CornerDownLeft className="w-3.5 h-3.5 text-blue-700" />
                  )}
                </div>
              </button>
            );
          })}
        </div>

        {/* Dernière réponse Kaji <-> Kura & Confirmation */}
        {recentMessages.length > 0 && (
          <div className="border-t border-slate-200 bg-slate-50/70">
            <button
              type="button"
              onClick={() => setShowReply((v) => !v)}
              className="w-full px-4 py-2 flex items-center justify-between text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              <span>Dernier échange Kaji ↔ Kura</span>
              {showReply ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>

            {showReply && (
              <div className="px-4 pb-4 space-y-2.5 max-h-56 overflow-y-auto">
                {recentMessages.map((msg) => {
                  if (msg.role === 'user') {
                    return (
                      <div key={msg.id} className="text-xs text-slate-600">
                        <strong className="text-slate-800">Vous :</strong> {msg.text}
                      </div>
                    );
                  }
                  if (msg.isLoading) return null;
                  const exec = msg.execution;
                  return (
                    <div key={msg.id} className="space-y-2">
                      <p className="text-xs sm:text-sm text-slate-800 leading-relaxed">
                        <strong className="text-blue-700">Kaji :</strong> {msg.text}
                      </p>
                      {exec &&
                        exec.matchedFiles.length > 0 &&
                        !exec.pendingConfirmation && (
                          <div className="border border-slate-200 rounded-lg divide-y divide-slate-100 bg-white">
                            {exec.matchedFiles.slice(0, 4).map((file) => (
                              <button
                                key={file.id}
                                type="button"
                                onClick={() => onOpenFileInSettings(file)}
                                className="w-full px-3 py-1.5 flex items-center justify-between gap-2 text-left text-xs hover:bg-slate-50 cursor-pointer"
                              >
                                <span className="truncate font-medium text-slate-900">
                                  {file.name}
                                </span>
                                <span className="font-mono text-[11px] text-slate-500 shrink-0 tabular-nums">
                                  {formatBytes(file.sizeBytes)}
                                </span>
                              </button>
                            ))}
                          </div>
                        )}
                      {exec?.webSources && exec.webSources.length > 0 && (
                        <div className="border border-slate-200 rounded-lg divide-y divide-slate-100 bg-white">
                          {exec.webSources.slice(0, 3).map((src) => (
                            <a
                              key={src.url}
                              href={src.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="w-full px-3 py-1.5 flex items-center justify-between gap-2 text-left text-xs hover:bg-slate-50"
                            >
                              <span className="truncate font-medium text-blue-700">
                                {src.title}
                              </span>
                              <ExternalLink className="w-3 h-3 text-slate-400 shrink-0" />
                            </a>
                          ))}
                        </div>
                      )}
                      {exec?.tobiraTarget && (
                        <button
                          type="button"
                          onClick={() => onLaunchTobiraTarget(exec.tobiraTarget!.target)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
                        >
                          <span>Ouvrir {exec.tobiraTarget.label}</span>
                        </button>
                      )}
                    </div>
                  );
                })}

                {pendingConfirmation && (
                  <div className="bg-amber-50 border border-amber-300 rounded-xl p-3 space-y-2">
                    <div className="flex items-start gap-2 text-xs text-slate-800">
                      <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                      <span>{pendingConfirmation.reason}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onConfirmAction(pendingConfirmation)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Confirmer</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onCancelAction(pendingConfirmation)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>Annuler</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        <div className="px-4 py-2 border-t border-slate-100 bg-slate-50 flex items-center justify-between text-[11px] text-slate-500">
          <span>↑ ↓ naviguer · Entrée exécuter · Échap effacer ou quitter le dock</span>
          <span className="tabular-nums">{files.filter((f) => !f.quarantined).length} fichier(s)</span>
        </div>
      </div>
    </div>
  );
};
