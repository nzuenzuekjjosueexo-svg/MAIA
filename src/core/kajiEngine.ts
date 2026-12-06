import {
  AgentContract,
  AuditEntry,
  CalendarEvent,
  DuplicateGroup,
  KajiBrainPlan,
  KajiExecutionResult,
  OrganizeMoveItem,
  RouteTraceStep,
  SecurityPolicy,
  SkillContract,
  TobiraTargetId,
  VirtualFile,
} from '../types/maia';
import { normalizeText, runAdvancedSearch } from './advancedSearch';
import { runKagamiAudit } from './kagamiAgent';
import { parseFrenchCalendarInput, runKoyomiAction } from './koyomiAgent';
import { resolveTobiraTargetFromText, runTobiraWhitelistCheck } from './tobiraAgent';
import { runTsumugiAnalysis } from './tsumugiAgent';

interface RunKajiInput {
  query: string;
  files: VirtualFile[];
  agents: AgentContract[];
  skills: SkillContract[];
  policy: SecurityPolicy;
  auditLog?: AuditEntry[];
  events?: CalendarEvent[];
}

interface RunKajiOutput {
  result: KajiExecutionResult;
  newAuditEntries: AuditEntry[];
  updatedEvents?: CalendarEvent[];
}

function nowIso(): string {
  return new Date().toISOString();
}

function uid(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 8)}`;
}

function isSkillEnabled(skills: SkillContract[], id: string): boolean {
  return Boolean(skills.find((s) => s.id === id && s.enabled));
}

export function isFolderAllowedByPolicy(
  folder: string,
  allowedFolders: string[],
): boolean {
  return allowedFolders.some(
    (allowed) => folder === allowed || folder.startsWith(`${allowed}/`),
  );
}

function filterAllowedFiles(files: VirtualFile[], policy: SecurityPolicy): VirtualFile[] {
  return files.filter((f) => isFolderAllowedByPolicy(f.folder, policy.allowedFolders));
}

function targetFolderForExtension(ext: string): string {
  const e = ext.toLowerCase();
  if (e === 'pdf') return '/Documents/PDF';
  if (e === 'md' || e === 'txt' || e === 'doc' || e === 'docx') return '/Documents/Notes';
  if (['py', 'ts', 'tsx', 'js', 'jsx', 'sh', 'bat', 'json'].includes(e)) return '/Projets/Scripts';
  if (['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg'].includes(e)) return '/Documents/Images';
  return '/Documents/Divers';
}

export function buildOrganizeSimulation(files: VirtualFile[]): OrganizeMoveItem[] {
  const moves: OrganizeMoveItem[] = [];
  for (const file of files) {
    if (file.quarantined || file.source === 'local') continue;
    const dest = targetFolderForExtension(file.extension);
    if (file.folder !== dest && !file.name.startsWith('CLAUDE') && !file.name.startsWith('Message_Claude')) {
      moves.push({
        fileId: file.id,
        fileName: file.name,
        fromFolder: file.folder,
        toFolder: dest,
      });
    }
  }
  return moves;
}

export function buildProgressSteps(query: string): string[] {
  const n = normalizeText(query).trim();

  if (
    n.includes('ajouter un dossier') ||
    n.includes('choisir un dossier') ||
    n.includes('selectionner un dossier') ||
    n.includes('ouvrir un dossier') ||
    n.includes('mon ordi') ||
    n.includes('dossier local')
  ) {
    return [
      'Kaji analyse votre demande…',
      'Kaji prépare l’autorisation d’accès pour Kura…',
    ];
  }

  if (n.includes('renommer') || n.includes('renomme')) {
    return [
      'Kaji analyse la demande de renommage…',
      'Kaji parle à Kura pour vérifier le fichier et éviter tout conflit…',
      'Kura simule le renommage et prépare la demande de confirmation…',
      'Kaji reçoit la simulation de Kura…',
    ];
  }

  if (n.includes('organiser') || n.includes('ranger') || n.includes('simuler')) {
    return [
      'Kaji analyse l’intention d’organisation…',
      'Kaji parle à Kura pour analyser les types de fichiers…',
      'Kura prépare un plan de classement réversible (simulation)…',
      'Kaji reçoit la proposition de Kura…',
    ];
  }

  if (
    n.includes('bonjour') ||
    n.includes('salut') ||
    n.includes('qui es-tu') ||
    n.includes('qui es tu') ||
    n.includes('aide')
  ) {
    return [
      'Kaji analyse votre message…',
      'Kaji vérifie l’état du registre des agents…',
    ];
  }

  if (n.includes('agent') || n.includes('registre') || n.includes('skill') || n.includes('permission')) {
    return [
      'Kaji analyse la demande…',
      'Kaji consulte le registre central et les permissions actives…',
    ];
  }

  if (n.includes('quarantaine') || n.includes('isoler') || n.includes('supprimer') || n.includes('restaurer')) {
    const isRestore = n.includes('restaurer') || n.includes('sortir');
    return [
      'Kaji analyse votre demande…',
      'Kaji parle à Kura pour vérifier l’emplacement du fichier…',
      isRestore
        ? 'Kura contrôle le dossier d’origine dans /Quarantaine…'
        : 'Kura vérifie les permissions et prépare une mise en quarantaine réversible…',
      'Kaji reçoit les informations de Kura…',
    ];
  }

  if (n.includes('doublon') || n.includes('dupliq')) {
    return [
      'Kaji analyse votre demande…',
      'Kaji parle à Kura et lui confie l’analyse des empreintes…',
      'Kura parcourt les dossiers autorisés et compare les fichiers…',
      'Kaji reçoit le rapport de Kura…',
    ];
  }

  if (n.includes('tri') || n.includes('classer') || n.includes('date')) {
    return [
      'Kaji analyse votre demande…',
      'Kaji parle à Kura pour organiser les métadonnées…',
      'Kura trie les fichiers dans le périmètre autorisé…',
      'Kaji reçoit la liste ordonnée de Kura…',
    ];
  }

  return [
    'Kaji analyse votre demande…',
    'Kaji parle à Kura…',
    'Kura recherche les noms, variantes orthographiques et équivalents…',
    'Kaji reçoit les résultats de Kura…',
  ];
}

export function isExplicitWebSearchQuery(query: string): boolean {
  const n = normalizeText(query).trim();
  return (
    n.includes('sur le web') ||
    n.includes('sur internet') ||
    n.includes('recherche web') ||
    n.includes('rechercher sur le web') ||
    n.includes('chercher sur le web') ||
    n.includes('en ligne') ||
    /\bami\b/.test(n)
  );
}

export function isExplicitSystemMetricsQuery(query: string): boolean {
  const n = normalizeText(query).trim();
  return (
    /\bkodo\b/.test(n) ||
    n.includes('metrique') ||
    n.includes('etat systeme') ||
    n.includes('ressources systeme') ||
    /\bcpu\b/.test(n) ||
    /\bram\b/.test(n)
  );
}

export function computeDuplicateGroups(files: VirtualFile[]): DuplicateGroup[] {
  const map = new Map<string, VirtualFile[]>();
  for (const file of files) {
    if (file.quarantined) continue;
    const list = map.get(file.hash) ?? [];
    list.push(file);
    map.set(file.hash, list);
  }
  const groups: DuplicateGroup[] = [];
  for (const [hash, list] of map.entries()) {
    if (list.length > 1) {
      groups.push({ hash, files: list });
    }
  }
  return groups;
}

export function runKajiRequest({
  query,
  files,
  agents,
  skills,
  policy,
  auditLog = [],
  events = [],
}: RunKajiInput): RunKajiOutput {
  const normalized = normalizeText(query).trim();
  const timestamp = nowIso();
  const allowedFiles = filterAllowedFiles(files, policy);
  const trace: RouteTraceStep[] = [
    { actor: 'Utilisateur', action: `Demande envoyée à Kaji : « ${query.trim()} »`, status: 'ok' },
    { actor: 'Kaji', action: 'Analyse d’intention par règles déterministes', status: 'ok' },
  ];
  const audits: AuditEntry[] = [];

  if (!normalized) {
    return {
      result: {
        id: uid('exec'),
        timestamp,
        query,
        intent: 'Requête vide',
        summary: 'Écrivez-moi une demande en français (par exemple « Rechercher les documents ou factures » ou « Organiser les fichiers par type »).',
        trace,
        matchedFiles: [],
        duplicateGroups: [],
      },
      newAuditEntries: [],
    };
  }

  // Demande explicite d'ajouter / sélectionner un dossier local
  if (
    normalized.includes('ajouter un dossier') ||
    normalized.includes('choisir un dossier') ||
    normalized.includes('selectionner un dossier') ||
    normalized.includes('ouvrir un dossier') ||
    normalized.includes('dossier sur mon ordi') ||
    normalized.includes('mon ordinateur')
  ) {
    trace.push({
      actor: 'Permissions',
      action: 'Sélection manuelle par l’utilisateur requise pour autoriser un dossier local',
      status: 'pending',
    });
    return {
      result: {
        id: uid('exec'),
        timestamp,
        query,
        intent: 'Autorisation d’un dossier local',
        summary:
          'Pour des raisons de sécurité, Kura ne peut jamais accéder seul aux dossiers de votre ordinateur. Cliquez sur le bouton ci-dessous pour sélectionner le dossier local que vous souhaitez autoriser et explorer.',
        trace,
        matchedFiles: [],
        duplicateGroups: [],
        offerFolderPicker: true,
      },
      newAuditEntries: [],
    };
  }

  // Calendrier & rappels locaux : Utilisateur -> Kaji -> Koyomi -> Kaji
  if (
    normalized.includes('koyomi') ||
    normalized.includes('agenda') ||
    normalized.includes('calendrier') ||
    normalized.includes('rappel') ||
    normalized.includes('rendez-vous') ||
    normalized.includes('echeance')
  ) {
    const koyomiAgent = agents.find((a) => a.id === 'agent.koyomi');
    if (!koyomiAgent || koyomiAgent.status !== 'active') {
      trace.push({
        actor: 'Registre',
        action: 'Agent Koyomi inactif dans le registre central',
        status: 'blocked',
      });
      return {
        result: {
          id: uid('exec'),
          timestamp,
          query,
          intent: 'Agenda & rappels (Koyomi)',
          summary: 'L’Agent Koyomi n’est pas actif dans le registre central.',
          trace,
          matchedFiles: [],
          duplicateGroups: [],
          blockedReason: 'Agent inactif',
        },
        newAuditEntries: [],
      };
    }

    const parsedCal = parseFrenchCalendarInput(query);
    trace.push({
      actor: 'Kaji → Koyomi',
      action: `Mission ${parsedCal.action} transmise à Koyomi (stockage local)`,
      status: 'ok',
    });

    const koyomiOut = runKoyomiAction({
      action: parsedCal.action,
      events,
      title: parsedCal.title,
      dateIso: parsedCal.dateIso,
      time: parsedCal.time,
    });

    trace.push({
      actor: 'Koyomi → Kaji',
      action: `${koyomiOut.events.length} événement(s) dans l’agenda`,
      status: koyomiOut.pendingConfirmation ? 'pending' : 'ok',
    });

    return {
      result: {
        id: uid('exec'),
        timestamp,
        query,
        intent: 'Agenda local (Koyomi)',
        summary: koyomiOut.summary,
        trace,
        matchedFiles: [],
        duplicateGroups: [],
        calendarEvents: koyomiOut.events,
        pendingConfirmation: koyomiOut.pendingConfirmation,
      },
      newAuditEntries: [koyomiOut.auditEntry],
      updatedEvents: koyomiOut.addedEvent ? koyomiOut.events : undefined,
    };
  }

  // Ouverture contrôlée sur liste blanche : Utilisateur -> Kaji -> Tobira -> Kaji
  if (
    /\btobira\b/.test(normalized) ||
    normalized.includes('mode dock') ||
    normalized.includes('ouvrir le journal') ||
    normalized.includes('ouvrir l\'application') ||
    normalized.includes('lancer ')
  ) {
    const tobiraAgent = agents.find((a) => a.id === 'agent.tobira');
    if (!tobiraAgent || tobiraAgent.status !== 'active') {
      trace.push({
        actor: 'Registre',
        action: 'Agent Tobira inactif dans le registre central',
        status: 'blocked',
      });
      return {
        result: {
          id: uid('exec'),
          timestamp,
          query,
          intent: 'Ouverture autorisée (Tobira)',
          summary: 'L’Agent Tobira n’est pas actif dans le registre central.',
          trace,
          matchedFiles: [],
          duplicateGroups: [],
          blockedReason: 'Agent inactif',
        },
        newAuditEntries: [],
      };
    }

    const target = resolveTobiraTargetFromText(query);
    trace.push({
      actor: 'Kaji → Tobira',
      action: `Vérification liste blanche pour « ${target} »`,
      status: 'ok',
    });
    const tOut = runTobiraWhitelistCheck(target);
    trace.push({
      actor: 'Tobira → Kaji',
      action: tOut.allowed
        ? `Cible validée : ${tOut.launchTarget?.label}`
        : 'Cible refusée (absente de la liste blanche)',
      status: tOut.allowed ? 'ok' : 'blocked',
    });

    return {
      result: {
        id: uid('exec'),
        timestamp,
        query,
        intent: 'Liste blanche applications (Tobira)',
        summary: tOut.summary,
        trace,
        matchedFiles: [],
        duplicateGroups: [],
        tobiraTarget: tOut.launchTarget,
        blockedReason: tOut.allowed ? undefined : 'Hors liste blanche',
      },
      newAuditEntries: [tOut.auditEntry],
    };
  }

  // Analyse statique de code multi-agents : Utilisateur -> Kaji -> Kura -> Kaji -> Tsumugi -> Kaji
  if (
    normalized.includes('tsumugi') ||
    normalized.includes('analyser le code') ||
    normalized.includes('analyse de code') ||
    normalized.includes('analyse statique') ||
    normalized.includes('audit code') ||
    normalized.includes('verifier le code')
  ) {
    const tsumugiAgent = agents.find((a) => a.id === 'agent.tsumugi');
    if (!tsumugiAgent || tsumugiAgent.status !== 'active') {
      trace.push({
        actor: 'Registre',
        action: 'Agent Tsumugi inactif dans le registre central',
        status: 'blocked',
      });
      return {
        result: {
          id: uid('exec'),
          timestamp,
          query,
          intent: 'Analyse statique (Tsumugi)',
          summary: 'L’Agent Tsumugi n’est pas actif dans le registre central.',
          trace,
          matchedFiles: [],
          duplicateGroups: [],
          blockedReason: 'Agent inactif',
        },
        newAuditEntries: [],
      };
    }

    trace.push({
      actor: 'Kaji → Kura',
      action: `Collecte des fichiers autorisés (${allowedFiles.length} élément(s)) sans exécution`,
      status: 'ok',
    });
    trace.push({
      actor: 'Kura → Kaji',
      action: 'Liste des fichiers de code transmise à Kaji (aucun contact direct Kura ↔ Tsumugi)',
      status: 'ok',
    });

    const tsumugiOut = runTsumugiAnalysis({ allowedFiles });

    trace.push({
      actor: 'Kaji → Tsumugi',
      action: `Mission analyze_code confiée sur ${tsumugiOut.report.filesCount} fichier(s) de code`,
      status: 'ok',
    });
    trace.push({
      actor: 'Tsumugi → Kaji',
      action: `Rapport statique retourné : ${tsumugiOut.report.totalLines} ligne(s), ${tsumugiOut.report.totalSymbols} symbole(s), ${tsumugiOut.report.alerts.length} remarque(s)`,
      status: 'ok',
    });

    return {
      result: {
        id: uid('exec'),
        timestamp,
        query,
        intent: 'Analyse de code multi-agents (Kura + Tsumugi)',
        summary: tsumugiOut.summary,
        trace,
        matchedFiles: tsumugiOut.analyzedFiles,
        duplicateGroups: [],
        codeReport: tsumugiOut.report,
      },
      newAuditEntries: [tsumugiOut.auditEntry],
    };
  }

  // Audit sécurité & intégrité multi-agents : Utilisateur -> Kaji -> Kura -> Kaji -> Kagami -> Kaji
  if (
    normalized.includes('audit') ||
    normalized.includes('kagami') ||
    normalized.includes('integrite') ||
    normalized.includes('securite') ||
    (normalized.includes('verifier') && (normalized.includes('journal') || normalized.includes('systeme')))
  ) {
    const kagamiAgent = agents.find((a) => a.id === 'agent.kagami');
    if (!kagamiAgent || kagamiAgent.status !== 'active') {
      trace.push({
        actor: 'Registre',
        action: 'Agent Kagami inactif dans le registre central',
        status: 'blocked',
      });
      return {
        result: {
          id: uid('exec'),
          timestamp,
          query,
          intent: 'Audit sécurité (Kagami)',
          summary: 'L’Agent Kagami n’est pas actif dans le registre central.',
          trace,
          matchedFiles: [],
          duplicateGroups: [],
          blockedReason: 'Agent inactif',
        },
        newAuditEntries: [],
      };
    }

    const dupGroups = computeDuplicateGroups(allowedFiles);
    trace.push({
      actor: 'Kaji → Kura',
      action: `Collecte d’inventaire autorisé (${allowedFiles.length} fichier(s), ${dupGroups.length} groupe(s) de doublons)`,
      status: 'ok',
    });
    trace.push({
      actor: 'Kura → Kaji',
      action: 'Instantané des métadonnées transmis à Kaji (aucun contact direct Kura ↔ Kagami)',
      status: 'ok',
    });

    const kagamiOut = runKagamiAudit({
      allowedFiles,
      duplicateGroups: dupGroups,
      auditLog,
      skills,
      policy,
    });

    trace.push({
      actor: 'Kaji → Kagami',
      action: `Mission audit_security confiée sur ${allowedFiles.length} fichier(s) et ${auditLog.length} entrée(s) de journal`,
      status: 'ok',
    });
    trace.push({
      actor: 'Kagami → Kaji',
      action: `Rapport retourné : ${kagamiOut.report.scoreLabel} (${kagamiOut.report.findings.length} vérifications)`,
      status: 'ok',
    });

    return {
      result: {
        id: uid('exec'),
        timestamp,
        query,
        intent: 'Audit multi-agents (Kura + Kagami)',
        summary: kagamiOut.summary,
        trace,
        matchedFiles: kagamiOut.flaggedFiles,
        duplicateGroups: dupGroups,
        auditReport: kagamiOut.report,
      },
      newAuditEntries: [kagamiOut.auditEntry],
    };
  }

  // Renommage réversible avec simulation et vérification de collision
  if (normalized.includes('renommer') || normalized.includes('renomme')) {
    const renameMatch = query.match(/renomm(?:er|e)\s+([^\s]+)\s+(?:en|vers|->)\s+([^\s]+)/i);
    if (!renameMatch) {
      trace.push({
        actor: 'Kura',
        action: 'Format attendu : « Renommer <ancien_nom> en <nouveau_nom> »',
        status: 'blocked',
      });
      return {
        result: {
          id: uid('exec'),
          timestamp,
          query,
          intent: 'Renommage réversible',
          summary:
            'Indiquez le nom exact du fichier et son nouveau nom, par exemple : « Renommer rapport_brouillon.txt en rapport_archive.txt ».',
          trace,
          matchedFiles: allowedFiles.filter((f) => !f.quarantined).slice(0, 5),
          duplicateGroups: [],
        },
        newAuditEntries: [],
      };
    }

    const oldNameRaw = renameMatch[1].trim();
    const newNameRaw = renameMatch[2].trim().replace(/[\\/:*?"<>|]/g, '_');

    const candidate = allowedFiles.find(
      (f) => !f.quarantined && normalizeText(f.name) === normalizeText(oldNameRaw),
    );

    if (!candidate) {
      trace.push({
        actor: 'Kura',
        action: `Fichier « ${oldNameRaw} » introuvable dans les dossiers autorisés`,
        status: 'blocked',
      });
      return {
        result: {
          id: uid('exec'),
          timestamp,
          query,
          intent: 'Renommage réversible',
          summary: `Kura n’a pas trouvé « ${oldNameRaw} » dans les dossiers autorisés actifs.`,
          trace,
          matchedFiles: [],
          duplicateGroups: [],
        },
        newAuditEntries: [],
      };
    }

    const collision = files.find(
      (f) =>
        f.folder === candidate.folder &&
        normalizeText(f.name) === normalizeText(newNameRaw) &&
        f.id !== candidate.id,
    );

    if (collision) {
      trace.push({
        actor: 'Kura',
        action: `Collision détectée : « ${newNameRaw} » existe déjà dans ${candidate.folder}`,
        status: 'blocked',
      });
      return {
        result: {
          id: uid('exec'),
          timestamp,
          query,
          intent: 'Renommage bloqué (collision)',
          summary: `Simulation interrompue par Kura : un fichier nommé « ${newNameRaw} » existe déjà dans ${candidate.folder}. Choisissez un autre nom pour éviter tout écrasement.`,
          trace,
          matchedFiles: [candidate, collision],
          duplicateGroups: [],
          blockedReason: 'Collision de nom',
        },
        newAuditEntries: [],
      };
    }

    trace.push({
      actor: 'Kaji → Kura',
      action: `Simulation validée : ${candidate.name} → ${newNameRaw} (aucune collision)`,
      status: 'ok',
    });
    trace.push({
      actor: 'Permissions',
      action: 'Confirmation utilisateur requise avant renommage (Section 8.4)',
      status: 'pending',
    });

    audits.push({
      id: uid('audit'),
      timestamp,
      component: 'Kura',
      operation: 'Simulation de renommage',
      resource: `${candidate.folder}/${candidate.name}`,
      outcome: 'En attente',
      confirmationRequired: true,
      detail: `Renommage proposé vers « ${newNameRaw} ».`,
    });

    return {
      result: {
        id: uid('exec'),
        timestamp,
        query,
        intent: 'Renommage réversible (simulation)',
        summary: `Kura a vérifié qu’il n’y a aucune collision dans ${candidate.folder}. Confirmez-vous le renommage de « ${candidate.name} » en « ${newNameRaw} » ?`,
        trace,
        matchedFiles: [candidate],
        duplicateGroups: [],
        pendingConfirmation: {
          id: uid('conf'),
          actionType: 'rename',
          fileId: candidate.id,
          fileName: candidate.name,
          newName: newNameRaw,
          sourceFolder: candidate.folder,
          targetFolder: candidate.folder,
          reason: `Renommage réversible simulé : ${candidate.name} → ${newNameRaw}`,
          agentId: 'agent.kura',
          skillId: 'skill.kura.sort',
        },
      },
      newAuditEntries: audits,
    };
  }

  // Organisation automatique par type (avec simulation préalable / dry-run)
  if (
    normalized.includes('organiser') ||
    normalized.includes('ranger') ||
    normalized.includes('simuler')
  ) {
    const moves = buildOrganizeSimulation(allowedFiles);
    if (moves.length === 0) {
      trace.push({
        actor: 'Kura',
        action: 'Aucun fichier du bac à sable à réorganiser actuellement',
        status: 'ok',
      });
      return {
        result: {
          id: uid('exec'),
          timestamp,
          query,
          intent: 'Simulation d’organisation',
          summary:
            'Kura a inspecté les fichiers du bac à sable : ils sont déjà rangés dans leurs dossiers cibles (les fichiers système CLAUDE.md et Message_Claude.txt restent à leur emplacement d’origine).',
          trace,
          matchedFiles: [],
          duplicateGroups: [],
        },
        newAuditEntries: [],
      };
    }

    trace.push({
      actor: 'Kaji → Kura',
      action: `Plan d’organisation simulé pour ${moves.length} fichier(s)`,
      status: 'ok',
    });
    trace.push({
      actor: 'Permissions',
      action: 'Validation utilisateur requise avant déplacement groupé',
      status: 'pending',
    });

    audits.push({
      id: uid('audit'),
      timestamp,
      component: 'Kura',
      operation: 'Simulation de classement par type',
      resource: `${moves.length} fichier(s) ciblé(s)`,
      outcome: 'En attente',
      confirmationRequired: true,
      detail: 'Plan de classement généré, en attente de confirmation.',
    });

    return {
      result: {
        id: uid('exec'),
        timestamp,
        query,
        intent: 'Organisation par type (simulation)',
        summary: `Kura a simulé le rangement de ${moves.length} fichier(s) par catégorie (PDF, Notes, Scripts). Aucun fichier n’a encore été déplacé : vérifiez le plan ci-dessous puis confirmez si cela vous convient.`,
        trace,
        matchedFiles: allowedFiles.filter((f) => moves.some((m) => m.fileId === f.id)),
        duplicateGroups: [],
        pendingConfirmation: {
          id: uid('conf'),
          actionType: 'organize',
          fileName: `${moves.length} fichier(s)`,
          sourceFolder: 'Dossiers autorisés',
          targetFolder: '/Documents/PDF · /Documents/Notes · /Projets/Scripts',
          organizeMoves: moves,
          reason: `Classement réversible de ${moves.length} fichier(s) par catégorie.`,
          agentId: 'agent.kura',
          skillId: 'skill.kura.sort',
        },
      },
      newAuditEntries: audits,
    };
  }

  // 0. Conversation directe / aide / état des agents
  if (
    normalized.includes('bonjour') ||
    normalized.includes('salut') ||
    normalized.includes('qui es-tu') ||
    normalized.includes('qui es tu') ||
    normalized === 'aide' ||
    normalized.includes('que peux-tu faire')
  ) {
    const activeAgents = agents.filter((a) => a.status === 'active').map((a) => a.displayName);
    trace.push({
      actor: 'Kaji',
      action: `Réponse directe sans solliciter d’Agent externe (${activeAgents.join(', ')})`,
      status: 'ok',
    });
    return {
      result: {
        id: uid('exec'),
        timestamp,
        query,
        intent: 'Accueil & capacités',
        summary: `Bonjour ! Je suis Kaji, le superviseur central de MAIA. Je coordonne l’Agent Kura pour la recherche avancée de fichiers (noms, fautes de frappe et équivalents sémantiques), le tri, la détection de doublons, le renommage réversible, la simulation d’organisation par type et la mise en quarantaine avec confirmation.`,
        trace,
        matchedFiles: [],
        duplicateGroups: [],
      },
      newAuditEntries: [],
    };
  }

  if (normalized.includes('agent') || normalized.includes('registre')) {
    const activeList = agents
      .filter((a) => a.status === 'active')
      .map((a) => `${a.displayName} (${a.role})`)
      .join(', ');
    const plannedList = agents
      .filter((a) => a.status === 'planned')
      .map((a) => a.displayName)
      .join(', ');
    trace.push({
      actor: 'Kaji',
      action: 'Consultation du registre central des Agents',
      status: 'ok',
    });
    return {
      result: {
        id: uid('exec'),
        timestamp,
        query,
        intent: 'Consultation du registre',
        summary: `Voici l’état du registre central : les composants actifs sont ${activeList}. Les futurs agents prévus en Phase 6 sont ${plannedList}. Vous pouvez inspecter leurs contrats détaillés dans Paramètres → Registre & Permissions.`,
        trace,
        matchedFiles: [],
        duplicateGroups: [],
      },
      newAuditEntries: [],
    };
  }

  // 1. Quarantaine / Isolation
  if (
    normalized.includes('quarantaine') ||
    normalized.includes('isoler') ||
    normalized.includes('supprimer') ||
    normalized.includes('restaurer')
  ) {
    const isRestore = normalized.includes('restaurer') || normalized.includes('sortir');
    if (isRestore) {
      const target = files.find(
        (f) => f.quarantined && normalized.includes(normalizeText(f.name)),
      );
      if (!target) {
        trace.push({
          actor: 'Kura',
          action: 'Aucun fichier correspondant trouvé dans /Quarantaine',
          status: 'blocked',
        });
        return {
          result: {
            id: uid('exec'),
            timestamp,
            query,
            intent: 'Restauration depuis quarantaine',
            summary:
              'J’ai interrogé Kura, mais je n’ai pas reconnu le fichier à restaurer. Précisez le nom exact d’un élément présent dans /Quarantaine (par exemple « Restaurer script_externe_non_verifie.py »).',
            trace,
            matchedFiles: files.filter((f) => f.quarantined),
            duplicateGroups: [],
          },
          newAuditEntries: [],
        };
      }

      if (!isSkillEnabled(skills, 'skill.kura.quarantine')) {
        trace.push({
          actor: 'Skills',
          action: 'Skill « Mise en quarantaine réversible » désactivé',
          status: 'blocked',
        });
        audits.push({
          id: uid('audit'),
          timestamp,
          component: 'Skills',
          operation: 'Tentative de restauration bloquée',
          resource: target.name,
          outcome: 'Refusé',
          confirmationRequired: false,
          detail: 'Le Skill skill.kura.quarantine est désactivé dans les paramètres.',
        });
        return {
          result: {
            id: uid('exec'),
            timestamp,
            query,
            intent: 'Restauration depuis quarantaine',
            summary: 'Je ne peux pas confier cette tâche à Kura car le Skill « Mise en quarantaine réversible » est actuellement désactivé dans les Paramètres.',
            trace,
            matchedFiles: [],
            duplicateGroups: [],
            blockedReason: 'Skill désactivé',
          },
          newAuditEntries: audits,
        };
      }

      const dest = target.originalFolder ?? '/Téléchargements';
      trace.push({
        actor: 'Kaji → Kura',
        action: `Kura a retrouvé « ${target.name} » dans /Quarantaine`,
        status: 'ok',
      });
      trace.push({
        actor: 'Permissions',
        action: policy.requireConfirmationForRestore
          ? 'Confirmation explicite de l’utilisateur requise avant restauration'
          : 'Restauration autorisée sans confirmation',
        status: policy.requireConfirmationForRestore ? 'pending' : 'ok',
      });

      audits.push({
        id: uid('audit'),
        timestamp,
        component: 'Kaji',
        operation: 'Demande de restauration depuis /Quarantaine',
        resource: target.name,
        outcome: 'En attente',
        confirmationRequired: true,
        detail: `Restauration proposée vers ${dest}.`,
      });

      return {
        result: {
          id: uid('exec'),
          timestamp,
          query,
          intent: 'Restauration depuis quarantaine',
          summary: `Kura a localisé « ${target.name} » dans /Quarantaine et est prêt à le replacer dans ${dest}. Confirmez-vous cette restauration ?`,
          trace,
          matchedFiles: [target],
          duplicateGroups: [],
          pendingConfirmation: {
            id: uid('conf'),
            actionType: 'restore',
            fileId: target.id,
            fileName: target.name,
            sourceFolder: '/Quarantaine',
            targetFolder: dest,
            reason: 'Restauration d’un fichier isolé vers son répertoire d’origine.',
            agentId: 'agent.kura',
            skillId: 'skill.kura.quarantine',
          },
        },
        newAuditEntries: audits,
      };
    }

    if (!isSkillEnabled(skills, 'skill.kura.quarantine')) {
      trace.push({
        actor: 'Skills',
        action: 'Skill « Mise en quarantaine réversible » désactivé',
        status: 'blocked',
      });
      return {
        result: {
          id: uid('exec'),
          timestamp,
          query,
          intent: 'Mise en quarantaine',
          summary: 'Action bloquée : le Skill « Mise en quarantaine réversible » est désactivé dans les Paramètres.',
          trace,
          matchedFiles: [],
          duplicateGroups: [],
          blockedReason: 'Skill désactivé',
        },
        newAuditEntries: [],
      };
    }

    const candidate = allowedFiles.find(
      (f) => !f.quarantined && normalized.includes(normalizeText(f.name)),
    );

    if (!candidate) {
      trace.push({
        actor: 'Kura',
        action: 'Aucun fichier cible identifié dans les dossiers autorisés',
        status: 'blocked',
      });
      return {
        result: {
          id: uid('exec'),
          timestamp,
          query,
          intent: 'Mise en quarantaine',
          summary:
            'Indiquez le nom exact du fichier à isoler (par exemple « Mettre en quarantaine rapport_brouillon.txt »). Conformément aux règles de sécurité MAIA, Kura effectue toujours une quarantaine réversible plutôt qu’une suppression définitive.',
          trace,
          matchedFiles: allowedFiles.filter((f) => !f.quarantined),
          duplicateGroups: [],
        },
        newAuditEntries: [],
      };
    }

    trace.push({
      actor: 'Kaji → Kura',
      action: `Kura a vérifié l’accès à ${candidate.folder}/${candidate.name}`,
      status: 'ok',
    });
    trace.push({
      actor: 'Permissions',
      action: 'Confirmation explicite exigée avant déplacement vers /Quarantaine (Section 8.4)',
      status: 'pending',
    });

    audits.push({
      id: uid('audit'),
      timestamp,
      component: 'Permissions',
      operation: 'Demande de mise en quarantaine',
      resource: `${candidate.folder}/${candidate.name}`,
      outcome: 'En attente',
      confirmationRequired: true,
      detail: 'En attente de validation explicite de l’utilisateur.',
    });

    return {
      result: {
        id: uid('exec'),
        timestamp,
        query,
        intent: 'Mise en quarantaine réversible',
        summary: `J’ai transmis votre demande à Kura. Par sécurité (Section 5.3), aucune suppression définitive n’est effectuée : souhaitez-vous confirmer le déplacement réversible de « ${candidate.name} » vers /Quarantaine ?`,
        trace,
        matchedFiles: [candidate],
        duplicateGroups: [],
        pendingConfirmation: {
          id: uid('conf'),
          actionType: 'quarantine',
          fileId: candidate.id,
          fileName: candidate.name,
          sourceFolder: candidate.folder,
          targetFolder: '/Quarantaine',
          reason:
            normalized.includes('supprimer')
              ? 'Demande de suppression convertie en mise en quarantaine réversible (Section 5.3).'
              : 'Isolement contrôlé du fichier dans /Quarantaine.',
          agentId: 'agent.kura',
          skillId: 'skill.kura.quarantine',
        },
      },
      newAuditEntries: audits,
    };
  }

  // 2. Détection de doublons
  if (normalized.includes('doublon') || normalized.includes('dupliq')) {
    if (!isSkillEnabled(skills, 'skill.kura.duplicates')) {
      trace.push({
        actor: 'Skills',
        action: 'Skill « Détection de doublons » désactivé',
        status: 'blocked',
      });
      return {
        result: {
          id: uid('exec'),
          timestamp,
          query,
          intent: 'Détection de doublons',
          summary: 'Je ne peux pas lancer cette analyse car le Skill « Détection de doublons par empreinte » est désactivé dans les Paramètres.',
          trace,
          matchedFiles: [],
          duplicateGroups: [],
          blockedReason: 'Skill désactivé',
        },
        newAuditEntries: [],
      };
    }

    const groups = computeDuplicateGroups(allowedFiles);
    const matched = groups.flatMap((g) => g.files);
    trace.push({
      actor: 'Kaji → Kura',
      action: `Kura a analysé ${allowedFiles.length} fichiers dans ${policy.allowedFolders.length} dossiers autorisés`,
      status: 'ok',
    });
    trace.push({
      actor: 'Kura → Kaji',
      action: `${groups.length} groupe(s) de doublons retourné(s)`,
      status: 'ok',
    });

    audits.push({
      id: uid('audit'),
      timestamp,
      component: 'Kura',
      operation: 'Détection de doublons',
      resource: `${allowedFiles.length} fichiers analysés`,
      outcome: 'Succès',
      confirmationRequired: false,
      detail: `${groups.length} groupe(s) identifié(s) (${matched.length} fichiers).`,
    });

    return {
      result: {
        id: uid('exec'),
        timestamp,
        query,
        intent: 'Détection de doublons',
        summary:
          groups.length > 0
            ? `Kura vient de me transmettre son analyse : ${groups.length} groupe(s) de doublons ont été repérés (${matched.length} fichiers au total). Aucun fichier n’a été modifié automatiquement.`
            : 'Kura a terminé la vérification et n’a trouvé aucun doublon dans les dossiers autorisés.',
        trace,
        matchedFiles: matched,
        duplicateGroups: groups,
      },
      newAuditEntries: audits,
    };
  }

  // 3. Tri par date / nom / taille
  if (normalized.includes('tri') || normalized.includes('date')) {
    if (!isSkillEnabled(skills, 'skill.kura.sort')) {
      trace.push({
        actor: 'Skills',
        action: 'Skill « Tri et classement structuré » désactivé',
        status: 'blocked',
      });
      return {
        result: {
          id: uid('exec'),
          timestamp,
          query,
          intent: 'Tri de fichiers',
          summary: 'Action impossible : le Skill « Tri et classement structuré » est désactivé dans les Paramètres.',
          trace,
          matchedFiles: [],
          duplicateGroups: [],
          blockedReason: 'Skill désactivé',
        },
        newAuditEntries: [],
      };
    }

    const byName = normalized.includes('nom');
    const bySize = normalized.includes('taille');
    const sorted = [...allowedFiles].sort((a, b) => {
      if (byName) return a.name.localeCompare(b.name, 'fr');
      if (bySize) return b.sizeBytes - a.sizeBytes;
      return b.modifiedAt.localeCompare(a.modifiedAt);
    });

    const criterion = byName ? 'nom (A–Z)' : bySize ? 'taille décroissante' : 'date décroissante';
    trace.push({
      actor: 'Kaji → Kura',
      action: `Kura a trié ${sorted.length} fichiers par ${criterion}`,
      status: 'ok',
    });

    audits.push({
      id: uid('audit'),
      timestamp,
      component: 'Kura',
      operation: `Tri par ${criterion}`,
      resource: `${sorted.length} fichiers`,
      outcome: 'Succès',
      confirmationRequired: false,
      detail: 'Classement en lecture seule sans déplacement sur disque.',
    });

    return {
      result: {
        id: uid('exec'),
        timestamp,
        query,
        intent: `Tri par ${criterion}`,
        summary: `Kura a classé vos ${sorted.length} fichier(s) autorisé(s) par ${criterion}. Voici les résultats retournés :`,
        trace,
        matchedFiles: sorted,
        duplicateGroups: [],
      },
      newAuditEntries: audits,
    };
  }

  // 4. Recherche avancée (noms, tolérance fautes de frappe, accents et équivalents sémantiques)
  if (!isSkillEnabled(skills, 'skill.kura.search')) {
    trace.push({
      actor: 'Skills',
      action: 'Skill « Recherche documentaire ciblée » désactivé',
      status: 'blocked',
    });
    return {
      result: {
        id: uid('exec'),
        timestamp,
        query,
        intent: 'Recherche avancée',
        summary: 'Action bloquée : le Skill « Recherche documentaire ciblée » est désactivé dans les Paramètres.',
        trace,
        matchedFiles: [],
        duplicateGroups: [],
        blockedReason: 'Skill désactivé',
      },
      newAuditEntries: [],
    };
  }

  const adv = runAdvancedSearch(query, allowedFiles);

  trace.push({
    actor: 'Permissions',
    action: `Périmètre validé (${policy.allowedFolders.join(', ')})`,
    status: 'ok',
  });
  trace.push({
    actor: 'Kaji → Kura',
    action:
      adv.expandedLabels.length > 0
        ? `Kura a recherché noms proches + équivalents (${adv.expandedLabels.join(', ')}) → ${adv.files.length} résultat(s)`
        : `Kura a exécuté la recherche avancée → ${adv.files.length} résultat(s)`,
    status: 'ok',
  });

  audits.push({
    id: uid('audit'),
    timestamp,
    component: 'Kura',
    operation: 'Recherche avancée (noms & équivalents)',
    resource: query.trim(),
    outcome: 'Succès',
    confirmationRequired: false,
    detail: `${adv.files.length} fichier(s) retourné(s)${adv.expandedLabels.length > 0 ? ` · équivalents : ${adv.expandedLabels.join(', ')}` : ''}.`,
  });

  const equivalentSuffix =
    adv.expandedLabels.length > 0
      ? ` (en incluant les équivalents : ${adv.expandedLabels.join(', ')})`
      : '';

  return {
    result: {
      id: uid('exec'),
      timestamp,
      query,
      intent: 'Recherche avancée (noms & équivalents)',
      summary:
        adv.files.length > 0
          ? `Kura a trouvé ${adv.files.length} fichier(s) pertinents${equivalentSuffix} :`
          : `Kura a vérifié les noms, variantes orthographiques et équivalents${equivalentSuffix}, mais aucun fichier autorisé ne correspond.`,
      trace,
      matchedFiles: adv.files,
      searchMatches: adv.matches,
      duplicateGroups: [],
    },
    newAuditEntries: audits,
  };
}

interface RunKajiWithPlanInput extends RunKajiInput {
  plan: KajiBrainPlan;
}

export function runKajiWithPlan({
  query,
  plan,
  files,
  agents,
  skills,
  policy,
  auditLog = [],
  events = [],
}: RunKajiWithPlanInput): RunKajiOutput {
  const timestamp = nowIso();
  const baseTrace: RouteTraceStep[] = [
    { actor: 'Utilisateur', action: `Demande envoyée à Kaji : « ${query.trim()} »`, status: 'ok' },
    {
      actor: 'Kaji (Cerveau Phase 4/5)',
      action: `${plan.reasoningSummary} (intention : ${plan.intent})`,
      status: 'ok',
    },
  ];

  if (plan.intent === 'chat') {
    return {
      result: {
        id: uid('exec'),
        timestamp,
        query,
        intent: 'Conversation Kaji (Phase 4/5)',
        summary:
          plan.directReply?.trim() ||
          'Je suis Kaji, le superviseur central de MAIA. Comment puis-je vous aider avec vos fichiers autorisés ?',
        trace: [
          ...baseTrace,
          { actor: 'Kaji → Utilisateur', action: 'Réponse directe formulée', status: 'ok' },
        ],
        matchedFiles: [],
        duplicateGroups: [],
        brainEngine: 'gemini',
      },
      newAuditEntries: [],
    };
  }

  if (plan.intent === 'calendar_event') {
    const action = plan.calendarAction ?? 'list';
    const calOut = runKoyomiAction({
      action,
      events,
      title: plan.eventTitle,
      dateIso: plan.eventDate,
      time: plan.eventTime,
    });
    return {
      result: {
        id: uid('exec'),
        timestamp,
        query,
        intent: 'Agenda local (Koyomi)',
        summary: calOut.summary,
        trace: [
          ...baseTrace,
          { actor: 'Kaji → Koyomi', action: `Mission ${action} exécutée localement`, status: 'ok' },
          {
            actor: 'Koyomi → Kaji',
            action: `${calOut.events.length} événement(s) retourné(s)`,
            status: calOut.pendingConfirmation ? 'pending' : 'ok',
          },
        ],
        matchedFiles: [],
        duplicateGroups: [],
        calendarEvents: calOut.events,
        pendingConfirmation: calOut.pendingConfirmation,
        brainEngine: 'gemini',
      },
      newAuditEntries: [calOut.auditEntry],
      updatedEvents: calOut.addedEvent ? calOut.events : undefined,
    };
  }

  if (plan.intent === 'open_app') {
    const target: TobiraTargetId | 'unknown' =
      plan.targetApp && plan.targetApp !== 'unknown'
        ? plan.targetApp
        : resolveTobiraTargetFromText(query);
    const tOut = runTobiraWhitelistCheck(target);
    return {
      result: {
        id: uid('exec'),
        timestamp,
        query,
        intent: 'Liste blanche applications (Tobira)',
        summary: tOut.summary,
        trace: [
          ...baseTrace,
          { actor: 'Kaji → Tobira', action: `Vérification liste blanche (${target})`, status: 'ok' },
          {
            actor: 'Tobira → Kaji',
            action: tOut.allowed ? `Cible validée : ${tOut.launchTarget?.label}` : 'Cible refusée',
            status: tOut.allowed ? 'ok' : 'blocked',
          },
        ],
        matchedFiles: [],
        duplicateGroups: [],
        tobiraTarget: tOut.launchTarget,
        blockedReason: tOut.allowed ? undefined : 'Hors liste blanche',
        brainEngine: 'gemini',
      },
      newAuditEntries: [tOut.auditEntry],
    };
  }

  let delegatedQuery = query;
  if (plan.intent === 'analyze_code') {
    delegatedQuery = 'analyser le code avec tsumugi';
  } else if (plan.intent === 'audit_security') {
    delegatedQuery = 'audit sécurité kagami';
  } else if (plan.intent === 'pick_folder') {
    delegatedQuery = 'ajouter un dossier';
  } else if (plan.intent === 'registry_info') {
    delegatedQuery = 'agent registre';
  } else if (plan.intent === 'duplicates') {
    delegatedQuery = 'détecter les doublons';
  } else if (plan.intent === 'organize') {
    delegatedQuery = 'organiser les fichiers par type';
  } else if (plan.intent === 'sort') {
    delegatedQuery =
      plan.sortCriterion === 'name'
        ? 'trier par nom'
        : plan.sortCriterion === 'size'
          ? 'trier par taille'
          : 'trier par date';
  } else if (plan.intent === 'rename' && plan.targetFileName && plan.newName) {
    delegatedQuery = `Renommer ${plan.targetFileName} en ${plan.newName}`;
  } else if (plan.intent === 'quarantine' && plan.targetFileName) {
    delegatedQuery = `Mettre en quarantaine ${plan.targetFileName}`;
  } else if (plan.intent === 'restore' && plan.targetFileName) {
    delegatedQuery = `Restaurer ${plan.targetFileName}`;
  } else if (plan.intent === 'search' || plan.intent === 'summarize_files') {
    const searchSeed = [plan.kuraQuery, plan.targetFileName].filter(Boolean).join(' ').trim();
    delegatedQuery = searchSeed || query;
  }

  const output = runKajiRequest({
    query: delegatedQuery,
    files,
    agents,
    skills,
    policy,
    auditLog,
    events,
  });

  // Conserver la requête originale dans l'historique & enrichir la trace avec l'analyse IA
  const mergedTrace: RouteTraceStep[] = [
    ...baseTrace,
    ...output.result.trace.slice(2),
  ];

  let matchedFiles = output.result.matchedFiles;
  if (
    (plan.intent === 'search' || plan.intent === 'summarize_files') &&
    plan.targetFileName
  ) {
    const allowedFiles = filterAllowedFiles(files, policy);
    const exactTarget = allowedFiles.find(
      (f) => !f.quarantined && normalizeText(f.name) === normalizeText(plan.targetFileName!),
    );
    if (exactTarget && !matchedFiles.some((m) => m.id === exactTarget.id)) {
      matchedFiles = [exactTarget, ...matchedFiles];
    }
  }

  const intentLabel =
    plan.intent === 'summarize_files'
      ? 'Analyse & synthèse documentaire (Phase 4/5)'
      : output.result.intent;

  return {
    result: {
      ...output.result,
      query,
      intent: intentLabel,
      trace: mergedTrace,
      matchedFiles,
      brainEngine: 'gemini',
    },
    newAuditEntries: output.newAuditEntries,
  };
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} Mo`;
}

export function formatIsoDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat('fr-FR', {
      dateStyle: 'short',
      timeStyle: 'short',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}
