import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  FolderKanban,
  FolderPlus,
  Menu,
  MessageSquare,
  PanelBottom,
  Plus,
  Settings,
  X,
} from 'lucide-react';
import {
  INITIAL_AGENTS,
  INITIAL_AUDIT_LOG,
  INITIAL_FILES,
  INITIAL_POLICY,
  INITIAL_SKILLS,
} from './data/initialState';
import {
  runKajiRequest,
  runKajiWithPlan,
} from './core/kajiEngine';
import {
  synthesizeWithKajiBrain,
  understandWithKajiBrain,
} from './core/kajiBrainClient';
import {
  ImportedFolderResult,
  loadFromDirectoryHandle,
  loadFromFileList,
} from './utils/localFolderLoader';
import {
  AuditEntry,
  ChatMessage,
  ChatSession,
  PendingConfirmation,
  SecurityPolicy,
  SettingsTab,
  SkillContract,
  VirtualFile,
} from './types/maia';
import { ChatWorkspace } from './components/ChatWorkspace';
import { DockModeView } from './components/DockModeView';
import { SettingsModal } from './components/SettingsModal';

const STORAGE_KEY = 'maia_sandbox_v2';

const DEFAULT_FOLDERS = [
  '/Documents',
  '/Projets/MAIA',
  '/Téléchargements',
  '/Quarantaine',
];

interface PersistedState {
  files: VirtualFile[];
  skills: SkillContract[];
  policy: SecurityPolicy;
  customFolders: string[];
  auditLog: AuditEntry[];
  sessions: ChatSession[];
  activeSessionId: string;
}

function makeEmptySession(): ChatSession {
  return {
    id: `chat-${Math.random().toString(36).slice(2, 8)}`,
    title: 'Nouvelle discussion',
    createdAt: new Date().toISOString(),
    messages: [],
  };
}

function loadState(): PersistedState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedState>;
      if (
        Array.isArray(parsed.files) &&
        Array.isArray(parsed.skills) &&
        parsed.policy &&
        Array.isArray(parsed.auditLog) &&
        Array.isArray(parsed.sessions) &&
        parsed.sessions.length > 0
      ) {
        const cleanedSessions = parsed.sessions.map((s) => ({
          ...s,
          messages: s.messages.filter((m) => !m.isLoading),
        }));
        return {
          files: parsed.files,
          skills: parsed.skills,
          policy: parsed.policy,
          customFolders: Array.isArray(parsed.customFolders)
            ? parsed.customFolders
            : [],
          auditLog: parsed.auditLog,
          sessions: cleanedSessions,
          activeSessionId:
            parsed.activeSessionId &&
            cleanedSessions.some((s) => s.id === parsed.activeSessionId)
              ? parsed.activeSessionId
              : cleanedSessions[0].id,
        };
      }
    }
  } catch {
    // Fallback to initial state
  }
  const initialSession = makeEmptySession();
  return {
    files: INITIAL_FILES,
    skills: INITIAL_SKILLS,
    policy: INITIAL_POLICY,
    customFolders: [],
    auditLog: INITIAL_AUDIT_LOG,
    sessions: [initialSession],
    activeSessionId: initialSession.id,
  };
}

export function App() {
  const initial = loadState();
  const [files, setFiles] = useState<VirtualFile[]>(initial.files);
  const [skills, setSkills] = useState<SkillContract[]>(initial.skills);
  const [policy, setPolicy] = useState<SecurityPolicy>(initial.policy);
  const [customFolders, setCustomFolders] = useState<string[]>(
    initial.customFolders,
  );
  const [auditLog, setAuditLog] = useState<AuditEntry[]>(initial.auditLog);
  const [sessions, setSessions] = useState<ChatSession[]>(initial.sessions);
  const [activeSessionId, setActiveSessionId] = useState<string>(
    initial.activeSessionId,
  );
  const [pendingConfirmation, setPendingConfirmation] =
    useState<PendingConfirmation | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [isImportingFolder, setIsImportingFolder] = useState(false);

  const [sidebarOpen, setSidebarOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true,
  );
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('files');
  const [viewMode, setViewMode] = useState<'window' | 'dock'>('window');
  const [selectedFileId, setSelectedFileId] = useState<string | null>(
    initial.files[0]?.id ?? null,
  );

  const timersRef = useRef<number[]>([]);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const requestSeqRef = useRef(0);

  const clearTimers = () => {
    requestSeqRef.current += 1;
    for (const t of timersRef.current) {
      window.clearTimeout(t);
    }
    timersRef.current = [];
  };

  useEffect(() => {
    return () => clearTimers();
  }, []);

  useEffect(() => {
    try {
      const payload: PersistedState = {
        files,
        skills,
        policy,
        customFolders,
        auditLog,
        sessions,
        activeSessionId,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Si la taille des fichiers locaux dépasse localStorage, sauvegarder sans le contenu local
      try {
        const lightweightFiles = files.map((f) =>
          f.source === 'local'
            ? { ...f, content: f.content.slice(0, 300) }
            : f,
        );
        localStorage.setItem(
          STORAGE_KEY,
          JSON.stringify({
            files: lightweightFiles,
            skills,
            policy,
            customFolders,
            auditLog,
            sessions,
            activeSessionId,
          }),
        );
      } catch {
        // Ignore quota errors
      }
    }
  }, [files, skills, policy, customFolders, auditLog, sessions, activeSessionId]);

  const allKnownFolders = useMemo(() => {
    const set = new Set<string>([
      ...DEFAULT_FOLDERS,
      ...customFolders,
      ...policy.allowedFolders,
    ]);
    return Array.from(set);
  }, [customFolders, policy.allowedFolders]);

  const activeSession =
    sessions.find((s) => s.id === activeSessionId) ?? sessions[0];

  const updateSessionMessages = (
    sessionId: string,
    updater: (prev: ChatMessage[]) => ChatMessage[],
    newTitle?: string,
  ) => {
    setSessions((prev) =>
      prev.map((s) =>
        s.id === sessionId
          ? {
              ...s,
              title: newTitle ?? s.title,
              messages: updater(s.messages),
            }
          : s,
      ),
    );
  };

  const applyImportedFolder = (imported: ImportedFolderResult) => {
    const { rootFolder, importedFiles } = imported;
    const timestamp = new Date().toISOString();

    setCustomFolders((prev) =>
      prev.includes(rootFolder) ? prev : [...prev, rootFolder],
    );
    setPolicy((prev) => ({
      ...prev,
      allowedFolders: prev.allowedFolders.includes(rootFolder)
        ? prev.allowedFolders
        : [...prev.allowedFolders, rootFolder],
    }));

    setFiles((prev) => {
      const preserved = prev.filter(
        (f) =>
          f.folder !== rootFolder && !f.folder.startsWith(`${rootFolder}/`),
      );
      return [...importedFiles, ...preserved];
    });

    if (importedFiles.length > 0) {
      setSelectedFileId(importedFiles[0].id);
    }

    setAuditLog((prev) => [
      {
        id: `audit-${Math.random().toString(36).slice(2, 8)}`,
        timestamp,
        component: 'Permissions',
        operation: 'Ajout dossier local autorisé',
        resource: rootFolder,
        outcome: 'Succès',
        confirmationRequired: true,
        confirmedByUser: true,
        detail: `${importedFiles.length} fichier(s) indexé(s) pour navigation par Kura.`,
      },
      ...prev,
    ]);

    const kajiNotice: ChatMessage = {
      id: `msg-${Math.random().toString(36).slice(2, 8)}`,
      role: 'kaji',
      timestamp,
      text: `Dossier « ${rootFolder} » ajouté et autorisé (${importedFiles.length} fichier(s) indexé(s)). Kura peut maintenant naviguer à l’intérieur : vous pouvez me demander de rechercher, trier ou détecter les doublons dans ce dossier, ou l’inspecter dans Paramètres → Fichiers (Kura).`,
    };
    updateSessionMessages(
      activeSession.id,
      (prev) => [...prev, kajiNotice],
      activeSession.messages.length === 0 ? `Dossier ${rootFolder}` : undefined,
    );
  };

  const handlePickLocalFolder = async () => {
    if (isImportingFolder) return;

    const inIframe =
      typeof window !== 'undefined' && window.self !== window.top;
    const winWithPicker = window as unknown as {
      showDirectoryPicker?: (opts?: { mode?: 'read' | 'readwrite' }) => Promise<{
        name: string;
        kind: 'directory';
        values: () => AsyncIterable<never>;
      }>;
    };

    if (!inIframe && typeof winWithPicker.showDirectoryPicker === 'function') {
      try {
        setIsImportingFolder(true);
        const dirHandle = await winWithPicker.showDirectoryPicker({
          mode: 'read',
        });
        const imported = await loadFromDirectoryHandle(dirHandle);
        applyImportedFolder(imported);
        return;
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') {
          return;
        }
        // Fallback vers input webkitdirectory si bloqué
      } finally {
        setIsImportingFolder(false);
      }
    }

    folderInputRef.current?.click();
  };

  const handleFolderInputChange = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;
    setIsImportingFolder(true);
    try {
      const imported = await loadFromFileList(fileList);
      if (imported) {
        applyImportedFolder(imported);
      }
    } finally {
      setIsImportingFolder(false);
      e.target.value = '';
    }
  };

  const handleAddCustomFolder = (rawPath: string) => {
    const normalized = rawPath.trim().replace(/\\/g, '/');
    if (!normalized) return;
    const formatted =
      normalized.startsWith('/') || /^[a-zA-Z]:\//.test(normalized)
        ? normalized
        : `/${normalized}`;

    setCustomFolders((prev) =>
      prev.includes(formatted) ? prev : [...prev, formatted],
    );
    setPolicy((prev) => ({
      ...prev,
      allowedFolders: prev.allowedFolders.includes(formatted)
        ? prev.allowedFolders
        : [...prev.allowedFolders, formatted],
    }));

    setAuditLog((prev) => [
      {
        id: `audit-${Math.random().toString(36).slice(2, 8)}`,
        timestamp: new Date().toISOString(),
        component: 'Permissions',
        operation: 'Déclaration chemin autorisé',
        resource: formatted,
        outcome: 'Succès',
        confirmationRequired: false,
        detail: 'Chemin ajouté manuellement au périmètre de Kura.',
      },
      ...prev,
    ]);
  };

  const executeFileMove = (
    confirmation: PendingConfirmation,
    confirmedByUser: boolean,
    sessionId: string,
  ) => {
    const timestamp = new Date().toISOString();

    if (confirmation.actionType === 'rename' && confirmation.newName) {
      const nextName = confirmation.newName;
      const dotIdx = nextName.lastIndexOf('.');
      const nextExt = dotIdx > 0 ? nextName.slice(dotIdx + 1).toLowerCase() : '';
      setFiles((prev) =>
        prev.map((f) =>
          f.id === confirmation.fileId
            ? {
                ...f,
                previousName: f.name,
                name: nextName,
                extension: nextExt || f.extension,
                modifiedAt: timestamp,
              }
            : f,
        ),
      );

      setAuditLog((prev) => [
        {
          id: `audit-${Math.random().toString(36).slice(2, 8)}`,
          timestamp,
          component: 'Kura',
          operation: 'Renommage réversible',
          resource: `${confirmation.sourceFolder}/${confirmation.fileName}`,
          outcome: 'Succès',
          confirmationRequired: confirmedByUser,
          confirmedByUser,
          detail: `Renommé en « ${nextName} ».`,
        },
        ...prev,
      ]);

      updateSessionMessages(sessionId, (prev) => [
        ...prev,
        {
          id: `msg-${Math.random().toString(36).slice(2, 8)}`,
          role: 'kaji',
          timestamp,
          text: `Confirmation transmise à Kura. « ${confirmation.fileName} » a été renommé en « ${nextName} ».`,
        },
      ]);
      return;
    }

    if (
      confirmation.actionType === 'organize' &&
      confirmation.organizeMoves &&
      confirmation.organizeMoves.length > 0
    ) {
      const moves = confirmation.organizeMoves;
      const moveMap = new Map(moves.map((m) => [m.fileId, m]));
      const newFolders = Array.from(new Set(moves.map((m) => m.toFolder)));

      setCustomFolders((prev) => Array.from(new Set([...prev, ...newFolders])));
      setPolicy((prev) => ({
        ...prev,
        allowedFolders: Array.from(new Set([...prev.allowedFolders, ...newFolders])),
      }));
      setFiles((prev) =>
        prev.map((f) => {
          const mv = moveMap.get(f.id);
          if (!mv) return f;
          return {
            ...f,
            originalFolder: f.originalFolder ?? f.folder,
            folder: mv.toFolder,
            modifiedAt: timestamp,
          };
        }),
      );

      setAuditLog((prev) => [
        {
          id: `audit-${Math.random().toString(36).slice(2, 8)}`,
          timestamp,
          component: 'Kura',
          operation: 'Classement automatique par type',
          resource: `${moves.length} fichier(s) déplacé(s)`,
          outcome: 'Succès',
          confirmationRequired: confirmedByUser,
          confirmedByUser,
          detail: `Dossiers cibles : ${newFolders.join(', ')}.`,
        },
        ...prev,
      ]);

      updateSessionMessages(sessionId, (prev) => [
        ...prev,
        {
          id: `msg-${Math.random().toString(36).slice(2, 8)}`,
          role: 'kaji',
          timestamp,
          text: `Kura a exécuté le classement confirmé : ${moves.length} fichier(s) ont été organisés dans ${newFolders.join(', ')}.`,
        },
      ]);
      return;
    }

    setFiles((prev) =>
      prev.map((f) => {
        if (f.id !== confirmation.fileId) return f;
        if (confirmation.actionType === 'quarantine') {
          return {
            ...f,
            quarantined: true,
            originalFolder:
              f.folder === '/Quarantaine' ? f.originalFolder : f.folder,
            folder: '/Quarantaine',
            modifiedAt: timestamp,
          };
        }
        return {
          ...f,
          quarantined: false,
          folder: f.originalFolder ?? '/Téléchargements',
          modifiedAt: timestamp,
        };
      }),
    );

    const newEntry: AuditEntry = {
      id: `audit-${Math.random().toString(36).slice(2, 8)}`,
      timestamp,
      component: 'Kura',
      operation:
        confirmation.actionType === 'quarantine'
          ? 'Mise en quarantaine réversible'
          : 'Restauration depuis quarantaine',
      resource: `${confirmation.sourceFolder}/${confirmation.fileName}`,
      outcome: 'Succès',
      confirmationRequired: confirmedByUser,
      confirmedByUser,
      detail: `Déplacé vers ${confirmation.targetFolder}.`,
    };
    setAuditLog((prev) => [newEntry, ...prev]);

    const followUpMessage: ChatMessage = {
      id: `msg-${Math.random().toString(36).slice(2, 8)}`,
      role: 'kaji',
      timestamp,
      text:
        confirmation.actionType === 'quarantine'
          ? `Confirmation transmise à Kura. Le fichier « ${confirmation.fileName} » a bien été déplacé dans /Quarantaine de manière réversible.`
          : `Confirmation transmise à Kura. Le fichier « ${confirmation.fileName} » a été restauré dans ${confirmation.targetFolder}.`,
    };

    updateSessionMessages(sessionId, (prev) => [...prev, followUpMessage]);
  };

  const handleSendMessage = async (query: string) => {
    const cleanQuery = query.trim();
    if (!cleanQuery || isBusy) return;
    clearTimers();
    const currentSeq = ++requestSeqRef.current;
    setIsBusy(true);

    const sessionId = activeSession.id;
    const historySnapshot = activeSession.messages;
    const isFirst = historySnapshot.length === 0;
    const nextTitle = isFirst
      ? cleanQuery.length > 36
        ? `${cleanQuery.slice(0, 36)}…`
        : cleanQuery
      : undefined;

    const userMsg: ChatMessage = {
      id: `msg-${Math.random().toString(36).slice(2, 8)}`,
      role: 'user',
      timestamp: new Date().toISOString(),
      text: cleanQuery,
    };

    const kajiMsgId = `msg-${Math.random().toString(36).slice(2, 8)}`;
    const initialSteps = ['Kaji analyse votre demande (cerveau Phase 4/5)…'];
    const loadingMsg: ChatMessage = {
      id: kajiMsgId,
      role: 'kaji',
      timestamp: new Date().toISOString(),
      text: '',
      isLoading: true,
      loadingSteps: initialSteps,
      currentStepIndex: 0,
    };

    updateSessionMessages(
      sessionId,
      (prev) => [...prev, userMsg, loadingMsg],
      nextTitle,
    );

    const pushLoadingStep = (stepsList: string[], activeIdx: number) => {
      if (requestSeqRef.current !== currentSeq) return;
      updateSessionMessages(sessionId, (prev) =>
        prev.map((m) =>
          m.id === kajiMsgId
            ? { ...m, loadingSteps: stepsList, currentStepIndex: activeIdx }
            : m,
        ),
      );
    };

    try {
      const brainResp = await understandWithKajiBrain({
        query: cleanQuery,
        history: historySnapshot,
        files,
        skills,
        policy,
      });

      if (requestSeqRef.current !== currentSeq) return;

      let output: ReturnType<typeof runKajiRequest>;

      if (brainResp.ok) {
        const plan = brainResp.data;
        const step2 =
          plan.intent === 'chat'
            ? 'Kaji prépare sa réponse…'
            : `Kaji parle à Kura (${plan.reasoningSummary})…`;
        const steps = [initialSteps[0], step2];
        pushLoadingStep(steps, 1);

        output = runKajiWithPlan({
          query: cleanQuery,
          plan,
          files,
          agents: INITIAL_AGENTS,
          skills,
          policy,
        });

        const shouldSynthesize =
          (plan.needsFileSynthesis || plan.intent === 'summarize_files') &&
          output.result.matchedFiles.length > 0 &&
          !output.result.pendingConfirmation &&
          !output.result.blockedReason;

        if (shouldSynthesize) {
          pushLoadingStep(
            [...steps, 'Kaji synthétise les extraits retournés par Kura…'],
            2,
          );

          const synth = await synthesizeWithKajiBrain({
            query: cleanQuery,
            intent: output.result.intent,
            reasoningSummary: plan.reasoningSummary,
            matchedFiles: output.result.matchedFiles,
            duplicateGroupsCount: output.result.duplicateGroups.length,
            blockedReason: output.result.blockedReason,
          });

          if (requestSeqRef.current !== currentSeq) return;

          if (synth.ok) {
            output.result.summary = synth.data;
            output.result.trace = [
              ...output.result.trace,
              {
                actor: 'Kaji (Synthèse Phase 4/5)',
                action: 'Réponse rédigée à partir des fichiers autorisés retournés par Kura',
                status: 'ok',
              },
            ];
          } else {
            output.result.brainNotice = synth.errorMessage;
            output.result.trace = [
              ...output.result.trace,
              {
                actor: 'Kaji (Secours Phase 3)',
                action: `Synthèse IA indisponible (${synth.errorMessage}) — résumé déterministe conservé`,
                status: 'ok',
              },
            ];
          }
        }
      } else {
        pushLoadingStep(
          [
            initialSteps[0],
            'Cerveau IA indisponible — bascule sur le moteur à règles Phase 3…',
          ],
          1,
        );
        output = runKajiRequest({
          query: cleanQuery,
          files,
          agents: INITIAL_AGENTS,
          skills,
          policy,
        });
        output.result.brainEngine = 'rules-fallback';
        output.result.brainNotice = brainResp.errorMessage;
        output.result.trace = [
          output.result.trace[0],
          {
            actor: 'Kaji (Secours Phase 3)',
            action: `${brainResp.errorMessage} — moteur à règles déterministes appliqué`,
            status: 'ok',
          },
          ...output.result.trace.slice(1),
        ];
      }

      if (requestSeqRef.current !== currentSeq) return;

      if (output.newAuditEntries.length > 0) {
        setAuditLog((prev) => [...output.newAuditEntries, ...prev]);
      }

      updateSessionMessages(sessionId, (prev) =>
        prev.map((m) =>
          m.id === kajiMsgId
            ? {
                ...m,
                isLoading: false,
                text: output.result.summary,
                execution: output.result,
              }
            : m,
        ),
      );

      if (output.result.pendingConfirmation) {
        const needsConfirm =
          output.result.pendingConfirmation.actionType === 'quarantine'
            ? policy.requireConfirmationForQuarantine
            : output.result.pendingConfirmation.actionType === 'restore'
              ? policy.requireConfirmationForRestore
              : true;

        if (needsConfirm) {
          setPendingConfirmation(output.result.pendingConfirmation);
        } else {
          setPendingConfirmation(null);
          executeFileMove(output.result.pendingConfirmation, false, sessionId);
        }
      } else {
        setPendingConfirmation(null);
      }
    } finally {
      if (requestSeqRef.current === currentSeq) {
        setIsBusy(false);
      }
    }
  };

  const handleConfirmAction = (confirmation: PendingConfirmation) => {
    setPendingConfirmation(null);
    executeFileMove(confirmation, true, activeSession.id);
  };

  const handleCancelAction = (confirmation: PendingConfirmation) => {
    setPendingConfirmation(null);
    const timestamp = new Date().toISOString();
    const cancelEntry: AuditEntry = {
      id: `audit-${Math.random().toString(36).slice(2, 8)}`,
      timestamp,
      component: 'Permissions',
      operation:
        confirmation.actionType === 'quarantine'
          ? 'Mise en quarantaine annulée'
          : 'Restauration annulée',
      resource: confirmation.fileName,
      outcome: 'Annulé',
      confirmationRequired: true,
      confirmedByUser: false,
      detail: 'Action annulée par l’utilisateur avant exécution.',
    };
    setAuditLog((prev) => [cancelEntry, ...prev]);

    updateSessionMessages(activeSession.id, (prev) => [
      ...prev,
      {
        id: `msg-${Math.random().toString(36).slice(2, 8)}`,
        role: 'kaji',
        timestamp,
        text: `Opération annulée. Kura n’a apporté aucune modification à « ${confirmation.fileName} ».`,
      },
    ]);
  };

  const handleNewChat = () => {
    clearTimers();
    setIsBusy(false);
    setPendingConfirmation(null);
    const fresh = makeEmptySession();
    setSessions((prev) => [fresh, ...prev]);
    setActiveSessionId(fresh.id);
    if (window.innerWidth < 1024) setSidebarOpen(false);
  };

  const handleSelectSession = (sessionId: string) => {
    clearTimers();
    setIsBusy(false);
    setPendingConfirmation(null);
    setActiveSessionId(sessionId);
    if (window.innerWidth < 1024) setSidebarOpen(false);
  };

  const handleToggleSkill = (skillId: string) => {
    const timestamp = new Date().toISOString();
    setSkills((prev) =>
      prev.map((s) => (s.id === skillId ? { ...s, enabled: !s.enabled } : s)),
    );
    const target = skills.find((s) => s.id === skillId);
    if (target) {
      setAuditLog((prev) => [
        {
          id: `audit-${Math.random().toString(36).slice(2, 8)}`,
          timestamp,
          component: 'Skills',
          operation: target.enabled ? 'Désactivation Skill' : 'Activation Skill',
          resource: target.id,
          outcome: 'Succès',
          confirmationRequired: false,
          detail: `${target.name} est maintenant ${target.enabled ? 'désactivé' : 'activé'}.`,
        },
        ...prev,
      ]);
    }
  };

  const handleToggleFolderPermission = (folder: string) => {
    const timestamp = new Date().toISOString();
    const currentlyAllowed = policy.allowedFolders.includes(folder);
    setPolicy((prev) => ({
      ...prev,
      allowedFolders: currentlyAllowed
        ? prev.allowedFolders.filter((f) => f !== folder)
        : [...prev.allowedFolders, folder],
    }));
    setAuditLog((prev) => [
      {
        id: `audit-${Math.random().toString(36).slice(2, 8)}`,
        timestamp,
        component: 'Permissions',
        operation: currentlyAllowed
          ? 'Révocation accès dossier'
          : 'Autorisation accès dossier',
        resource: folder,
        outcome: 'Succès',
        confirmationRequired: false,
        detail: `Périmètre de Kura mis à jour pour ${folder}.`,
      },
      ...prev,
    ]);
  };

  const handleTogglePolicyFlag = (
    flag: 'requireConfirmationForQuarantine' | 'requireConfirmationForRestore',
  ) => {
    setPolicy((prev) => ({ ...prev, [flag]: !prev[flag] }));
  };

  const handleResetSandbox = () => {
    clearTimers();
    setIsBusy(false);
    const fresh = makeEmptySession();
    setFiles(INITIAL_FILES);
    setSkills(INITIAL_SKILLS);
    setPolicy(INITIAL_POLICY);
    setCustomFolders([]);
    setAuditLog(INITIAL_AUDIT_LOG);
    setSessions([fresh]);
    setActiveSessionId(fresh.id);
    setPendingConfirmation(null);
    setSelectedFileId(INITIAL_FILES[0]?.id ?? null);
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore
    }
  };

  const openSettings = (tab: SettingsTab) => {
    setSettingsTab(tab);
    setSettingsOpen(true);
    if (window.innerWidth < 1024) setSidebarOpen(false);
  };

  const handleOpenFileInSettings = (file: VirtualFile) => {
    setSelectedFileId(file.id);
    openSettings('files');
  };

  const handleRequestQuarantineFromModal = (file: VirtualFile) => {
    setSettingsOpen(false);
    handleSendMessage(`Mettre en quarantaine ${file.name}`);
  };

  const handleRequestRestoreFromModal = (file: VirtualFile) => {
    setSettingsOpen(false);
    handleSendMessage(`Restaurer ${file.name}`);
  };

  const handleRequestRenameFromModal = (file: VirtualFile, newName: string) => {
    setSettingsOpen(false);
    handleSendMessage(`Renommer ${file.name} en ${newName}`);
  };

  const handleRequestOrganizeFromModal = () => {
    setSettingsOpen(false);
    handleSendMessage('Organiser les fichiers par type');
  };

  const webkitDirProps = {
    webkitdirectory: '',
    directory: '',
  } as React.InputHTMLAttributes<HTMLInputElement>;

  return (
    <div className="h-dvh flex bg-white text-slate-900 overflow-hidden">
      <input
        ref={folderInputRef}
        type="file"
        multiple
        onChange={handleFolderInputChange}
        className="hidden"
        {...webkitDirProps}
      />

      {viewMode === 'dock' ? (
        <DockModeView
          messages={activeSession.messages}
          files={files}
          isBusy={isBusy}
          isImportingFolder={isImportingFolder}
          pendingConfirmation={pendingConfirmation}
          onSendMessage={handleSendMessage}
          onConfirmAction={handleConfirmAction}
          onCancelAction={handleCancelAction}
          onOpenFileInSettings={handleOpenFileInSettings}
          onPickLocalFolder={handlePickLocalFolder}
          onOpenSettings={() => openSettings('files')}
          onSwitchToWindow={() => setViewMode('window')}
        />
      ) : (
        <>
          {sidebarOpen && (
            <div
              aria-hidden="true"
              onClick={() => setSidebarOpen(false)}
              className="fixed inset-0 z-30 bg-slate-900/30 lg:hidden"
            />
          )}

          <aside
            className={`fixed lg:static inset-y-0 left-0 z-40 w-72 bg-[#f0f4f9] border-r border-slate-200/80 flex flex-col transition-transform duration-200 ease-out ${
              sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:hidden'
            }`}
          >
            <div className="h-14 px-4 flex items-center justify-between shrink-0">
              <button
                type="button"
                onClick={() => setSidebarOpen(false)}
                aria-label="Fermer le panneau latéral"
                className="p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 rounded-full transition-colors cursor-pointer lg:hidden"
              >
                <X className="w-5 h-5" />
              </button>
              <span className="font-display text-sm font-semibold text-slate-700 lg:px-2">
                Espace MAIA
              </span>
              <div className="w-9 lg:hidden" />
            </div>

            <div className="px-3 pb-3 space-y-2 shrink-0">
              <button
                type="button"
                onClick={handleNewChat}
                className="w-full inline-flex items-center gap-2.5 px-4 py-2.5 text-sm font-medium text-slate-800 bg-[#dde3ea] hover:bg-[#d2d9e2] rounded-full transition-colors whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span>Nouvelle discussion</span>
              </button>

              <button
                type="button"
                onClick={handlePickLocalFolder}
                className="w-full inline-flex items-center gap-2.5 px-4 py-2 text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-200/80 rounded-full transition-colors whitespace-nowrap cursor-pointer"
              >
                <FolderPlus className="w-4 h-4 shrink-0 text-blue-600" />
                <span>Ajouter un dossier PC</span>
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-3 py-2 space-y-1">
              <div className="px-3 py-1.5 text-xs font-medium text-slate-500">
                Discussions
              </div>
              {sessions.map((s) => {
                const active = s.id === activeSession.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => handleSelectSession(s.id)}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm rounded-full transition-colors text-left cursor-pointer ${
                      active
                        ? 'bg-[#d3e3fd] text-slate-900 font-medium'
                        : 'text-slate-700 hover:bg-slate-200/60'
                    }`}
                  >
                    <MessageSquare className="w-4 h-4 shrink-0 text-slate-600" />
                    <span className="truncate">{s.title}</span>
                  </button>
                );
              })}
            </div>

            <div className="p-3 border-t border-slate-200/80 space-y-1 shrink-0">
              <button
                type="button"
                onClick={() => openSettings('files')}
                className="w-full flex items-center gap-2.5 px-3 py-2.5 text-sm text-slate-700 hover:bg-slate-200/60 rounded-full transition-colors cursor-pointer text-left"
              >
                <FolderKanban className="w-4 h-4 shrink-0" />
                <span className="truncate">Fichiers Kura ({files.length})</span>
              </button>
              <button
                type="button"
                onClick={() => openSettings('registry')}
                className="w-full flex items-center gap-2.5 px-3 py-2.5 text-sm text-slate-700 hover:bg-slate-200/60 rounded-full transition-colors cursor-pointer text-left"
              >
                <Settings className="w-4 h-4 shrink-0" />
                <span className="truncate">Paramètres & Outils</span>
              </button>
            </div>
          </aside>

          <div className="flex-1 min-w-0 flex flex-col h-full">
            <header className="h-14 px-3 sm:px-5 bg-white border-b border-slate-100 flex items-center justify-between gap-4 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <button
                  type="button"
                  onClick={() => setSidebarOpen((v) => !v)}
                  aria-label="Afficher ou masquer le menu"
                  className="p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-full transition-colors cursor-pointer shrink-0"
                >
                  <Menu className="w-5 h-5" />
                </button>
                <span className="font-display text-lg font-semibold tracking-tight text-slate-900 whitespace-nowrap">
                  MAIA
                </span>
                <span className="hidden sm:inline text-xs text-slate-400" aria-hidden="true">
                  ·
                </span>
                <span className="hidden sm:inline text-xs text-slate-500 whitespace-nowrap truncate">
                  Superviseur Kaji
                </span>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setViewMode('dock')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs sm:text-sm font-medium text-slate-700 bg-[#f0f4f9] hover:bg-[#e3e9f1] rounded-full transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <PanelBottom className="w-4 h-4" />
                  <span>Mode Dock</span>
                </button>
                <button
                  type="button"
                  onClick={() => openSettings('files')}
                  className="inline-flex items-center gap-2 px-3.5 py-1.5 text-xs sm:text-sm font-medium text-slate-700 bg-[#f0f4f9] hover:bg-[#e3e9f1] rounded-full transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Settings className="w-4 h-4" />
                  <span className="hidden sm:inline">Paramètres</span>
                </button>
              </div>
            </header>

            <ChatWorkspace
              messages={activeSession.messages}
              isBusy={isBusy}
              isImportingFolder={isImportingFolder}
              pendingConfirmation={pendingConfirmation}
              onSendMessage={handleSendMessage}
              onConfirmAction={handleConfirmAction}
              onCancelAction={handleCancelAction}
              onOpenFileInSettings={handleOpenFileInSettings}
              onPickLocalFolder={handlePickLocalFolder}
            />
          </div>
        </>
      )}

      <SettingsModal
        isOpen={settingsOpen}
        activeTab={settingsTab}
        onChangeTab={setSettingsTab}
        onClose={() => setSettingsOpen(false)}
        files={files}
        agents={INITIAL_AGENTS}
        skills={skills}
        policy={policy}
        allKnownFolders={allKnownFolders}
        auditLog={auditLog}
        selectedFileId={selectedFileId}
        isImportingFolder={isImportingFolder}
        onSelectFile={(file) => setSelectedFileId(file?.id ?? null)}
        onRequestQuarantine={handleRequestQuarantineFromModal}
        onRequestRestore={handleRequestRestoreFromModal}
        onRequestRename={handleRequestRenameFromModal}
        onRequestOrganize={handleRequestOrganizeFromModal}
        onPickLocalFolder={handlePickLocalFolder}
        onAddCustomFolder={handleAddCustomFolder}
        onToggleSkill={handleToggleSkill}
        onToggleFolderPermission={handleToggleFolderPermission}
        onTogglePolicyFlag={handleTogglePolicyFlag}
        onResetSandbox={handleResetSandbox}
      />
    </div>
  );
}

export default App;
