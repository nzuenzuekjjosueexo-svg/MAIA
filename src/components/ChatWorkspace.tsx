import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  ArrowUp,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Code2,
  Cpu,
  DoorOpen,
  ExternalLink,
  FolderOpen,
  FolderPlus,
  Globe,
  Loader2,
  XCircle,
} from 'lucide-react';
import {
  ChatMessage,
  PendingConfirmation,
  TobiraTargetId,
  VirtualFile,
} from '../types/maia';
import { formatBytes, formatIsoDate } from '../core/kajiEngine';

interface ChatWorkspaceProps {
  messages: ChatMessage[];
  isBusy: boolean;
  isImportingFolder: boolean;
  pendingConfirmation: PendingConfirmation | null;
  onSendMessage: (text: string) => void;
  onConfirmAction: (confirmation: PendingConfirmation) => void;
  onCancelAction: (confirmation: PendingConfirmation) => void;
  onOpenFileInSettings: (file: VirtualFile) => void;
  onPickLocalFolder: () => void;
  onLaunchTobiraTarget: (target: TobiraTargetId) => void;
}

const SUGGESTIONS = [
  {
    title: 'Analyser et résumer mes documents (Kura)',
    detail: 'Ex. « Résume les notes d’architecture et la facture matériel »',
    prompt: 'Résume ce que contiennent les notes d’architecture et la facture matériel',
  },
  {
    title: 'Audit sécurité & intégrité (Kagami)',
    detail: 'Kaji coordonne Kura puis Kagami sur vos dossiers et journaux',
    prompt: 'Fais un audit complet de sécurité et du journal avec Kagami',
  },
  {
    title: 'Analyser le code sans exécution (Tsumugi)',
    detail: 'Inspecter les scripts Python/TS dans vos dossiers via Kura → Tsumugi',
    prompt: 'Demande à Tsumugi d’analyser le code dans mes dossiers autorisés',
  },
  {
    title: 'Recherche Web contrôlée avec sources (Ami)',
    detail: 'Chercher une information en ligne sans exposer vos fichiers locaux',
    prompt: 'Recherche sur le Web les nouveautés officielles de Python 3.13 avec Ami',
  },
  {
    title: 'Consulter mon agenda & rappels (Koyomi)',
    detail: 'Voir ou planifier un rappel localement avec confirmation de suppression',
    prompt: 'Affiche mon agenda et mes prochains rappels avec Koyomi',
  },
  {
    title: 'État système & métriques en lecture seule (Kodo)',
    detail: 'Relever CPU, RAM disponible et disponibilité sans commande shell',
    prompt: 'Demande à Kodo les métriques système CPU et mémoire',
  },
];

export const ChatWorkspace: React.FC<ChatWorkspaceProps> = ({
  messages,
  isBusy,
  isImportingFolder,
  pendingConfirmation,
  onSendMessage,
  onConfirmAction,
  onCancelAction,
  onOpenFileInSettings,
  onPickLocalFolder,
  onLaunchTobiraTarget,
}) => {
  const [draft, setDraft] = useState('');
  const [expandedTraces, setExpandedTraces] = useState<Record<string, boolean>>({});
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, pendingConfirmation]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim() || isBusy) return;
    onSendMessage(draft.trim());
    setDraft('');
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (draft.trim() && !isBusy) {
        onSendMessage(draft.trim());
        setDraft('');
      }
    }
  };

  const toggleTrace = (msgId: string) => {
    setExpandedTraces((prev) => ({ ...prev, [msgId]: !prev[msgId] }));
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-white">
      <div className="flex-1 overflow-y-auto px-4 sm:px-6">
        <div className="max-w-3xl mx-auto py-6 sm:py-10 space-y-8">
          {messages.length === 0 ? (
            <div className="pt-6 sm:pt-14 pb-6 space-y-8">
              <div className="space-y-2">
                <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-slate-900">
                  Bonjour, je suis Kaji
                </h1>
                <p className="text-base sm:text-lg text-slate-500 max-w-xl leading-relaxed">
                  Superviseur central de MAIA. Adressez-moi votre demande ou ajoutez un dossier de votre ordinateur pour que Kura puisse l’explorer.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {SUGGESTIONS.map((item) => (
                  <button
                    key={item.title}
                    type="button"
                    onClick={() =>
                      item.prompt === '__PICK_FOLDER__'
                        ? onPickLocalFolder()
                        : onSendMessage(item.prompt)
                    }
                    className="text-left p-4 bg-[#f0f4f9] hover:bg-[#e4eaf3] rounded-2xl transition-colors space-y-1 cursor-pointer"
                  >
                    <div className="text-sm font-semibold text-slate-900">
                      {item.title}
                    </div>
                    <div className="text-xs text-slate-600 leading-relaxed">
                      {item.detail}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-7">
              {messages.map((msg) => {
                if (msg.role === 'user') {
                  return (
                    <div key={msg.id} className="flex justify-end maia-message-enter">
                      <div className="max-w-[85%] sm:max-w-[75%] bg-[#e9eef6] text-slate-900 rounded-3xl px-5 py-3 text-sm sm:text-[15px] leading-relaxed">
                        {msg.text}
                      </div>
                    </div>
                  );
                }

                const exec = msg.execution;
                const isTraceOpen = Boolean(expandedTraces[msg.id]);
                const matchMap = new Map(
                  (exec?.searchMatches ?? []).map((m) => [m.fileId, m]),
                );

                return (
                  <div key={msg.id} className="flex items-start gap-3.5 sm:gap-4 maia-message-enter">
                    <div
                      aria-hidden="true"
                      className="w-8 h-8 rounded-full bg-slate-900 text-white flex items-center justify-center text-xs font-semibold shrink-0 mt-0.5"
                    >
                      舵
                    </div>

                    <div className="flex-1 min-w-0 space-y-3">
                      {msg.isLoading && msg.loadingSteps ? (
                        <div
                          aria-live="polite"
                          className="bg-[#f8fafc] border border-slate-200 rounded-2xl p-4 space-y-3"
                        >
                          <div className="flex items-center justify-between gap-3">
                            <div className="flex items-center gap-2.5 text-sm font-medium text-slate-900 min-w-0">
                              <Loader2 className="w-4 h-4 text-blue-600 animate-spin shrink-0" />
                              <span className="truncate">
                                {msg.loadingSteps[msg.currentStepIndex ?? 0] ??
                                  'Kaji traite votre demande…'}
                              </span>
                            </div>

                            <div
                              aria-label="Kaji en cours de traitement"
                              className="flex items-center gap-1 px-2 py-1 rounded-full bg-slate-200/60 shrink-0"
                            >
                              <span className="w-1.5 h-1.5 rounded-full bg-slate-600 maia-typing-dot" />
                              <span className="w-1.5 h-1.5 rounded-full bg-slate-600 maia-typing-dot maia-typing-dot-2" />
                              <span className="w-1.5 h-1.5 rounded-full bg-slate-600 maia-typing-dot maia-typing-dot-3" />
                            </div>
                          </div>

                          <div className="space-y-1.5 pl-6">
                            {msg.loadingSteps.map((step, idx) => {
                              const current = msg.currentStepIndex ?? 0;
                              if (idx > current) return null;
                              const done = idx < current;
                              return (
                                <div
                                  key={step}
                                  className={`flex items-center gap-2 text-xs transition-opacity duration-200 ${
                                    done ? 'text-slate-500' : 'text-slate-800 font-medium'
                                  }`}
                                >
                                  {done ? (
                                    <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                  ) : (
                                    <span className="w-3.5 h-3.5 inline-flex items-center justify-center text-blue-600">
                                      •
                                    </span>
                                  )}
                                  <span>{step}</span>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-3 maia-message-enter">
                          {exec && exec.trace.length > 0 && (
                            <div>
                              <button
                                type="button"
                                onClick={() => toggleTrace(msg.id)}
                                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-800 transition-colors cursor-pointer"
                              >
                                {isTraceOpen ? (
                                  <ChevronDown className="w-3.5 h-3.5" />
                                ) : (
                                  <ChevronRight className="w-3.5 h-3.5" />
                                )}
                                <span>
                                  {exec.auditReport
                                    ? `Échange Kaji ↔ Kura ↔ Kagami · ${exec.intent}`
                                    : exec.codeReport
                                      ? `Échange Kaji ↔ Kura ↔ Tsumugi · ${exec.intent}`
                                      : exec.webSources
                                        ? `Échange Kaji ↔ Ami · ${exec.intent}`
                                        : exec.calendarEvents
                                          ? `Échange Kaji ↔ Koyomi · ${exec.intent}`
                                          : exec.systemMetrics
                                            ? `Échange Kaji ↔ Kodo · ${exec.intent}`
                                            : exec.tobiraTarget
                                              ? `Échange Kaji ↔ Tobira · ${exec.intent}`
                                              : `Échange Kaji ↔ Kura · ${exec.intent}`}
                                </span>
                              </button>

                              {isTraceOpen && (
                                <div className="mt-2 p-3.5 bg-[#f8fafc] border border-slate-200 rounded-xl space-y-1.5">
                                  {exec.trace.map((step, i) => (
                                    <div
                                      key={`${step.actor}-${i}`}
                                      className="flex items-start gap-2 text-xs text-slate-700"
                                    >
                                      <span className="font-mono text-slate-400 tabular-nums shrink-0">
                                        0{i + 1}.
                                      </span>
                                      <span className="font-semibold text-slate-900 shrink-0">
                                        {step.actor} :
                                      </span>
                                      <span>{step.action}</span>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}

                          <p className="text-sm sm:text-[15px] text-slate-800 leading-relaxed whitespace-pre-line">
                            {msg.text}
                          </p>

                          {exec?.brainNotice && (
                            <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                              {exec.brainNotice} (Exécution assurée via le moteur à règles Phase 3).
                            </p>
                          )}

                          {exec?.auditReport && (
                            <div className="bg-[#f8fafc] border border-slate-200 rounded-xl overflow-hidden">
                              <div className="px-4 py-2.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-white">
                                <span className="text-xs font-semibold text-slate-900">
                                  Rapport Kagami (鏡) · {exec.auditReport.scoreLabel}
                                </span>
                                <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                                  {exec.auditReport.checkedFilesCount} fichier(s) · {exec.auditReport.checkedLogsCount} entrée(s)
                                </span>
                              </div>
                              <div className="divide-y divide-slate-200/70">
                                {exec.auditReport.findings.map((finding, idx) => (
                                  <div
                                    key={`${finding.category}-${idx}`}
                                    className="px-4 py-2.5 flex items-start justify-between gap-3 text-xs"
                                  >
                                    <div className="space-y-0.5 min-w-0">
                                      <div className="font-semibold text-slate-900">
                                        {finding.title}
                                      </div>
                                      <div className="text-slate-600 leading-relaxed">
                                        {finding.detail}
                                      </div>
                                    </div>
                                    <span
                                      className={`font-mono text-[11px] font-semibold shrink-0 ${
                                        finding.severity === 'critique'
                                          ? 'text-red-700'
                                          : finding.severity === 'attention'
                                            ? 'text-amber-700'
                                            : 'text-emerald-700'
                                      }`}
                                    >
                                      {finding.category}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          {exec?.codeReport && (
                            <div className="bg-[#f8fafc] border border-slate-200 rounded-xl overflow-hidden">
                              <div className="px-4 py-2.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-white">
                                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                                  <Code2 className="w-3.5 h-3.5 text-slate-700" />
                                  <span>Analyse statique Tsumugi (紡)</span>
                                </span>
                                <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                                  {exec.codeReport.filesCount} fichier(s) · {exec.codeReport.totalLines} ligne(s) · {exec.codeReport.totalSymbols} symbole(s)
                                </span>
                              </div>

                              {exec.codeReport.files.length > 0 && (
                                <div className="divide-y divide-slate-200/70">
                                  {exec.codeReport.files.map((item) => (
                                    <div
                                      key={item.fileId}
                                      className="px-4 py-2.5 flex items-start justify-between gap-3 text-xs"
                                    >
                                      <div className="space-y-0.5 min-w-0">
                                        <div className="font-semibold text-slate-900 truncate">
                                          {item.name}
                                          {item.quarantined && (
                                            <span className="ml-2 font-mono text-[11px] font-normal text-amber-700">
                                              [Quarantaine]
                                            </span>
                                          )}
                                        </div>
                                        <div className="font-mono text-[11px] text-slate-500 truncate">
                                          {item.folder}
                                          {item.symbols.length > 0 && ` · Symboles : ${item.symbols.join(', ')}`}
                                        </div>
                                      </div>
                                      <span className="font-mono text-[11px] text-slate-600 tabular-nums shrink-0">
                                        {item.lines} lig. · {item.alertsCount} alerte(s)
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              )}

                              {exec.codeReport.alerts.length > 0 && (
                                <div className="border-t border-slate-200 bg-white divide-y divide-slate-100">
                                  {exec.codeReport.alerts.map((al, idx) => (
                                    <div
                                      key={`${al.file}-${al.line}-${idx}`}
                                      className="px-4 py-2 flex items-start justify-between gap-3 text-xs"
                                    >
                                      <div className="text-slate-700 min-w-0">
                                        <span className="font-mono font-semibold text-slate-900">
                                          {al.file}:L{al.line}
                                        </span>{' '}
                                        — {al.message}
                                      </div>
                                      <span
                                        className={`font-mono text-[11px] font-semibold uppercase shrink-0 ${
                                          al.severity === 'critique'
                                            ? 'text-red-700'
                                            : al.severity === 'attention'
                                              ? 'text-amber-700'
                                              : 'text-slate-500'
                                        }`}
                                      >
                                        {al.severity}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}

                          {exec?.webSources && (
                            <div className="bg-[#f8fafc] border border-slate-200 rounded-xl overflow-hidden">
                              <div className="px-4 py-2.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-white">
                                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                                  <Globe className="w-3.5 h-3.5 text-blue-600" />
                                  <span>Sources Web vérifiées · Agent Ami (網)</span>
                                </span>
                                <span className="text-[11px] text-slate-500">
                                  Aucun fichier local partagé
                                </span>
                              </div>
                              {exec.webSources.length > 0 ? (
                                <div className="divide-y divide-slate-200/70">
                                  {exec.webSources.map((src) => (
                                    <a
                                      key={src.url}
                                      href={src.url}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs hover:bg-white transition-colors group"
                                    >
                                      <div className="min-w-0">
                                        <div className="font-medium text-slate-900 group-hover:text-blue-700 truncate">
                                          {src.title}
                                        </div>
                                        <div className="font-mono text-[11px] text-slate-500 truncate">
                                          {src.url}
                                        </div>
                                      </div>
                                      <ExternalLink className="w-3.5 h-3.5 text-slate-400 group-hover:text-blue-700 shrink-0" />
                                    </a>
                                  ))}
                                </div>
                              ) : (
                                <div className="px-4 py-2.5 text-xs text-slate-600">
                                  Réponse obtenue via ancrage Web sans lien externe additionnel fourni.
                                </div>
                              )}
                            </div>
                          )}

                          {exec?.calendarEvents && (
                            <div className="bg-[#f8fafc] border border-slate-200 rounded-xl overflow-hidden">
                              <div className="px-4 py-2.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-white">
                                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                                  <Calendar className="w-3.5 h-3.5 text-blue-600" />
                                  <span>Agenda local · Agent Koyomi (暦)</span>
                                </span>
                                <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                                  {exec.calendarEvents.length} événement(s)
                                </span>
                              </div>
                              {exec.calendarEvents.length > 0 ? (
                                <div className="divide-y divide-slate-200/70">
                                  {exec.calendarEvents.map((evt) => (
                                    <div
                                      key={evt.id}
                                      className="px-4 py-2.5 flex items-start justify-between gap-3 text-xs"
                                    >
                                      <div className="space-y-0.5 min-w-0">
                                        <div className="font-semibold text-slate-900">
                                          {evt.title}
                                        </div>
                                        {evt.note && (
                                          <div className="text-slate-600">{evt.note}</div>
                                        )}
                                      </div>
                                      <div className="text-right font-mono text-[11px] text-slate-600 tabular-nums shrink-0">
                                        <div>
                                          {evt.dateIso} · {evt.time}
                                        </div>
                                        <div className="text-slate-400">{evt.category}</div>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                <div className="px-4 py-2.5 text-xs text-slate-600">
                                  Aucun événement planifié dans votre agenda local.
                                </div>
                              )}
                            </div>
                          )}

                          {exec?.systemMetrics && (
                            <div className="bg-[#f8fafc] border border-slate-200 rounded-xl overflow-hidden">
                              <div className="px-4 py-2.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-white">
                                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                                  <Cpu className="w-3.5 h-3.5 text-slate-700" />
                                  <span>Métriques système · Agent Kodo (鼓)</span>
                                </span>
                                <span className="text-[11px] font-mono text-slate-500">
                                  Lecture seule
                                </span>
                              </div>
                              <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200/80 text-xs">
                                <div className="p-3 space-y-0.5">
                                  <div className="text-[11px] text-slate-500">Système</div>
                                  <div className="font-mono font-semibold text-slate-900">
                                    {exec.systemMetrics.osPlatform} ({exec.systemMetrics.arch})
                                  </div>
                                </div>
                                <div className="p-3 space-y-0.5">
                                  <div className="text-[11px] text-slate-500">Processeur</div>
                                  <div className="font-mono font-semibold text-slate-900 tabular-nums">
                                    {exec.systemMetrics.cpuCount} cœurs · charge {exec.systemMetrics.loadAvg1m}
                                  </div>
                                </div>
                                <div className="p-3 space-y-0.5">
                                  <div className="text-[11px] text-slate-500">Mémoire libre</div>
                                  <div className="font-mono font-semibold text-slate-900 tabular-nums">
                                    {formatBytes(exec.systemMetrics.freeMemBytes)} / {formatBytes(exec.systemMetrics.totalMemBytes)}
                                  </div>
                                </div>
                                <div className="p-3 space-y-0.5">
                                  <div className="text-[11px] text-slate-500">Runtime &amp; uptime</div>
                                  <div className="font-mono font-semibold text-slate-900 tabular-nums">
                                    Node {exec.systemMetrics.nodeVersion} · {Math.floor(exec.systemMetrics.uptimeSeconds / 60)} min
                                  </div>
                                </div>
                              </div>
                            </div>
                          )}

                          {exec?.tobiraTarget && (
                            <div className="bg-[#f8fafc] border border-slate-200 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3">
                              <div className="flex items-start gap-2.5 min-w-0">
                                <DoorOpen className="w-4 h-4 text-slate-700 shrink-0 mt-0.5" />
                                <div className="text-xs space-y-0.5 min-w-0">
                                  <div className="font-semibold text-slate-900">
                                    Cible autorisée · {exec.tobiraTarget.label}
                                  </div>
                                  <div className="text-slate-600">
                                    {exec.tobiraTarget.description}
                                  </div>
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => onLaunchTobiraTarget(exec.tobiraTarget!.target)}
                                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-full transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                              >
                                <span>Ouvrir {exec.tobiraTarget.label}</span>
                              </button>
                            </div>
                          )}

                          {exec?.offerFolderPicker && (
                            <div>
                              <button
                                type="button"
                                onClick={onPickLocalFolder}
                                disabled={isImportingFolder}
                                className="inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-full transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                              >
                                <FolderPlus className="w-4 h-4" />
                                <span>Sélectionner un dossier sur mon ordinateur</span>
                              </button>
                            </div>
                          )}

                          {exec && exec.duplicateGroups.length > 0 && (
                            <div className="bg-[#f8fafc] border border-slate-200 rounded-xl p-4 space-y-3">
                              {exec.duplicateGroups.map((group) => (
                                <div key={group.hash} className="space-y-1.5">
                                  <div className="text-xs font-mono text-slate-500 tabular-nums">
                                    Empreinte {group.hash} · {group.files.length} fichiers identiques
                                  </div>
                                  <div className="divide-y divide-slate-200/70">
                                    {group.files.map((file) => (
                                      <button
                                        key={file.id}
                                        type="button"
                                        onClick={() => onOpenFileInSettings(file)}
                                        className="w-full py-2 flex items-center justify-between gap-3 text-left text-xs sm:text-sm text-slate-800 hover:text-blue-700 transition-colors cursor-pointer"
                                      >
                                        <span className="font-medium truncate">
                                          {file.folder}/{file.name}
                                        </span>
                                        <span className="font-mono tabular-nums text-xs text-slate-500 shrink-0">
                                          {formatBytes(file.sizeBytes)}
                                        </span>
                                      </button>
                                    ))}
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}

                          {exec &&
                            exec.matchedFiles.length > 0 &&
                            exec.duplicateGroups.length === 0 &&
                            !exec.pendingConfirmation && (
                              <div className="border border-slate-200 rounded-xl overflow-hidden bg-white">
                                <div className="overflow-x-auto">
                                  <table className="w-full text-left border-collapse text-xs sm:text-sm">
                                    <thead>
                                      <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                                        <th className="py-2 px-3.5">Fichier</th>
                                        <th className="py-2 px-3">Dossier</th>
                                        <th className="py-2 px-3 text-right">Taille</th>
                                        <th className="py-2 px-3.5 text-right hidden sm:table-cell">
                                          Modifié
                                        </th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                      {exec.matchedFiles.map((file) => {
                                        const matchInfo = matchMap.get(file.id);
                                        return (
                                          <tr
                                            key={file.id}
                                            className="hover:bg-slate-50 transition-colors align-top"
                                          >
                                            <td className="py-2 px-3.5 font-medium text-slate-900">
                                              <button
                                                type="button"
                                                onClick={() => onOpenFileInSettings(file)}
                                                className="inline-flex items-center gap-1.5 hover:text-blue-700 hover:underline underline-offset-2 text-left cursor-pointer"
                                              >
                                                <FolderOpen className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                                <span>{file.name}</span>
                                              </button>
                                              {matchInfo && matchInfo.reasons.length > 0 && (
                                                <div className="text-[11px] font-normal text-slate-500 mt-0.5 pl-5">
                                                  {matchInfo.reasons.join(' · ')}
                                                </div>
                                              )}
                                            </td>
                                            <td className="py-2 px-3 font-mono text-xs text-slate-600 max-w-[180px] truncate">
                                              {file.folder}
                                            </td>
                                            <td className="py-2 px-3 text-right font-mono tabular-nums text-xs text-slate-600">
                                              {formatBytes(file.sizeBytes)}
                                            </td>
                                            <td className="py-2 px-3.5 text-right font-mono tabular-nums text-xs text-slate-500 hidden sm:table-cell">
                                              {formatIsoDate(file.modifiedAt)}
                                            </td>
                                          </tr>
                                        );
                                      })}
                                    </tbody>
                                  </table>
                                </div>
                              </div>
                            )}

                          {pendingConfirmation &&
                            exec?.pendingConfirmation?.id === pendingConfirmation.id && (
                              <div className="bg-amber-50/80 border border-amber-300 rounded-2xl p-4 space-y-3">
                                <div className="flex items-start gap-2.5">
                                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                                  <div className="space-y-1 text-xs sm:text-sm text-slate-800 flex-1 min-w-0">
                                    <div className="font-semibold text-slate-900">
                                      Confirmation requise avant action de Kura
                                    </div>
                                    <div className="text-xs text-slate-700">
                                      {pendingConfirmation.reason}
                                    </div>

                                    {pendingConfirmation.organizeMoves &&
                                    pendingConfirmation.organizeMoves.length > 0 ? (
                                      <div className="mt-2 bg-white/80 border border-amber-200 rounded-xl p-2.5 space-y-1.5 max-h-44 overflow-y-auto">
                                        {pendingConfirmation.organizeMoves.map((mv) => (
                                          <div
                                            key={mv.fileId}
                                            className="flex flex-wrap items-center gap-1.5 text-xs font-mono text-slate-700"
                                          >
                                            <span className="font-semibold text-slate-900">
                                              {mv.fileName}
                                            </span>
                                            <span className="text-slate-500">
                                              ({mv.fromFolder})
                                            </span>
                                            <ArrowRight className="w-3 h-3 text-slate-400" />
                                            <span className="text-blue-700">{mv.toFolder}</span>
                                          </div>
                                        ))}
                                      </div>
                                    ) : (
                                      <div className="font-mono text-xs text-slate-600">
                                        {pendingConfirmation.actionType === 'rename'
                                          ? `${pendingConfirmation.sourceFolder}/${pendingConfirmation.fileName} → ${pendingConfirmation.newName}`
                                          : `${pendingConfirmation.sourceFolder}/${pendingConfirmation.fileName} → ${pendingConfirmation.targetFolder}`}
                                      </div>
                                    )}
                                  </div>
                                </div>

                                <div className="flex flex-wrap items-center gap-2.5">
                                  <button
                                    type="button"
                                    onClick={() => onConfirmAction(pendingConfirmation)}
                                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-full transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                                  >
                                    <CheckCircle2 className="w-4 h-4" />
                                    <span>Confirmer</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => onCancelAction(pendingConfirmation)}
                                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-full transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                                  >
                                    <XCircle className="w-4 h-4" />
                                    <span>Annuler</span>
                                  </button>
                                </div>
                              </div>
                            )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          <div ref={bottomRef} />
        </div>
      </div>

      <div className="bg-white px-4 sm:px-6 pb-4 pt-2 shrink-0">
        <form onSubmit={handleSubmit} className="max-w-3xl mx-auto space-y-2">
          <div className="flex items-end gap-2 bg-[#f0f4f9] focus-within:bg-white border border-transparent focus-within:border-slate-300 focus-within:shadow-sm rounded-3xl px-3 sm:px-4 py-2 transition-all">
            <button
              type="button"
              onClick={onPickLocalFolder}
              disabled={isImportingFolder}
              title="Ajouter un dossier de votre ordinateur pour Kura"
              aria-label="Ajouter un dossier de votre ordinateur pour Kura"
              className="w-10 h-10 rounded-full flex items-center justify-center text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 transition-colors shrink-0 cursor-pointer"
            >
              {isImportingFolder ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <FolderPlus className="w-5 h-5" />
              )}
            </button>
            <textarea
              rows={1}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Demandez quelque chose à Kaji…"
              aria-label="Message à envoyer à Kaji"
              className="flex-1 min-w-0 bg-transparent py-2 px-1 text-sm sm:text-[15px] text-slate-900 placeholder:text-slate-500 resize-none focus:outline-none max-h-36"
            />
            <button
              type="submit"
              disabled={!draft.trim() || isBusy}
              aria-label="Envoyer à Kaji"
              className={`w-10 h-10 rounded-full flex items-center justify-center transition-colors shrink-0 ${
                draft.trim() && !isBusy
                  ? 'bg-slate-900 text-white hover:bg-slate-800 cursor-pointer'
                  : 'bg-slate-200 text-slate-400 cursor-not-allowed'
              }`}
            >
              <ArrowUp className="w-5 h-5" />
            </button>
          </div>
          <p className="text-center text-[11px] text-slate-500">
            Kaji (Phase 4/5 + garde-fou Phase 3) coordonne Kura, Kagami, Tsumugi, Ami, Koyomi, Kodo &amp; Tobira
          </p>
        </form>
      </div>
    </div>
  );
};
