import {
  AgentContract,
  AuditEntry,
  DuplicateGroup,
  KajiExecutionResult,
  RouteTraceStep,
  SecurityPolicy,
  SkillContract,
  VirtualFile,
} from '../types/maia';

interface RunKajiInput {
  query: string;
  files: VirtualFile[];
  agents: AgentContract[];
  skills: SkillContract[];
  policy: SecurityPolicy;
}

interface RunKajiOutput {
  result: KajiExecutionResult;
  newAuditEntries: AuditEntry[];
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

export function buildProgressSteps(query: string): string[] {
  const n = query.trim().toLowerCase();

  if (
    n.includes('ajouter un dossier') ||
    n.includes('choisir un dossier') ||
    n.includes('sélectionner un dossier') ||
    n.includes('ouvrir un dossier') ||
    n.includes('mon ordi') ||
    n.includes('dossier local')
  ) {
    return [
      'Kaji analyse votre demande…',
      'Kaji prépare l’autorisation d’accès pour Kura…',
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
    'Kura recherche les fichiers correspondants dans les dossiers autorisés…',
    'Kaji reçoit les résultats de Kura…',
  ];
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
}: RunKajiInput): RunKajiOutput {
  const normalized = query.trim().toLowerCase();
  const timestamp = nowIso();
  const allowedFiles = filterAllowedFiles(files, policy);
  const trace: RouteTraceStep[] = [
    { actor: 'Utilisateur', action: `Demande envoyée à Kaji : « ${query.trim()} »`, status: 'ok' },
    { actor: 'Kaji', action: 'Analyse d’intention par règles explicites', status: 'ok' },
  ];
  const audits: AuditEntry[] = [];

  if (!normalized) {
    return {
      result: {
        id: uid('exec'),
        timestamp,
        query,
        intent: 'Requête vide',
        summary: 'Écrivez-moi une demande en français (par exemple « Rechercher les fichiers PDF » ou « Détecter les doublons »).',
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
    normalized.includes('sélectionner un dossier') ||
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
        summary: `Bonjour ! Je suis Kaji, le superviseur central de MAIA. Je coordonne actuellement l’Agent Kura pour la gestion sécurisée de vos fichiers (recherche, tri, détection de doublons et quarantaine réversible). Vous pouvez aussi autoriser un dossier réel de votre ordinateur depuis Paramètres → Fichiers (Kura) ou Registre & Permissions.`,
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
        (f) => f.quarantined && normalized.includes(f.name.toLowerCase()),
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
      (f) => !f.quarantined && normalized.includes(f.name.toLowerCase()),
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
            ? `Kura vient de me transmettre son analyse : ${groups.length} groupe(s) de doublons ont été repérés (${matched.length} fichiers au total). Conformément aux règles MAIA, aucun fichier n’a été modifié automatiquement ; vous pouvez demander à en isoler un en quarantaine si vous le souhaitez.`
            : 'Kura a terminé la vérification et n’a trouvé aucun doublon dans les dossiers autorisés.',
        trace,
        matchedFiles: matched,
        duplicateGroups: groups,
      },
      newAuditEntries: audits,
    };
  }

  // 3. Tri par date / nom / taille
  if (normalized.includes('tri') || normalized.includes('classer') || normalized.includes('date')) {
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

  // 4. Recherche par extension ou mot-clé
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
        intent: 'Recherche documentaire',
        summary: 'Action bloquée : le Skill « Recherche documentaire ciblée » est désactivé dans les Paramètres.',
        trace,
        matchedFiles: [],
        duplicateGroups: [],
        blockedReason: 'Skill désactivé',
      },
      newAuditEntries: [],
    };
  }

  const extMatch = normalized.match(/\b(pdf|md|txt|py|json|csv|docx?|xlsx?|png|jpe?g)\b/);
  const stopWords = new Set([
    'rechercher',
    'recherche',
    'cherche',
    'trouver',
    'trouve',
    'afficher',
    'affiche',
    'montre',
    'lister',
    'liste',
    'les',
    'des',
    'mes',
    'fichiers',
    'fichier',
    'documents',
    'document',
    'par',
    'dans',
    'tous',
    'tout',
    'avec',
    'sur',
    'kaji',
    'kura',
  ]);
  const tokens = normalized
    .split(/[^a-z0-9_.-]+/)
    .filter((t) => t.length >= 2 && !stopWords.has(t));

  const matched = allowedFiles.filter((file) => {
    if (extMatch && file.extension.toLowerCase() === extMatch[1]) {
      return true;
    }
    if (tokens.length === 0) return true;
    return tokens.some(
      (tok) =>
        file.name.toLowerCase().includes(tok) ||
        file.folder.toLowerCase().includes(tok) ||
        file.content.toLowerCase().includes(tok),
    );
  });

  trace.push({
    actor: 'Permissions',
    action: `Périmètre validé (${policy.allowedFolders.join(', ')})`,
    status: 'ok',
  });
  trace.push({
    actor: 'Kaji → Kura',
    action: `Kura a recherché les fichiers correspondants (${matched.length} résultat(s))`,
    status: 'ok',
  });

  audits.push({
    id: uid('audit'),
    timestamp,
    component: 'Kura',
    operation: 'Recherche documentaire',
    resource: query.trim(),
    outcome: 'Succès',
    confirmationRequired: false,
    detail: `${matched.length} fichier(s) retourné(s) dans le périmètre autorisé.`,
  });

  return {
    result: {
      id: uid('exec'),
      timestamp,
      query,
      intent: extMatch ? `Recherche par extension (.${extMatch[1]})` : 'Recherche documentaire',
      summary:
        matched.length > 0
          ? `Kura a parcouru les dossiers autorisés et m’a transmis ${matched.length} fichier(s) correspondant à votre demande :`
          : 'Kura a vérifié les dossiers autorisés, mais aucun fichier ne correspond à votre recherche.',
      trace,
      matchedFiles: matched,
      duplicateGroups: [],
    },
    newAuditEntries: audits,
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
