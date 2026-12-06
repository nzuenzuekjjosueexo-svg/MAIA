import {
  AgentContract,
  AuditEntry,
  CalendarEvent,
  SecurityPolicy,
  SkillContract,
  VirtualFile,
} from '../types/maia';

export const INITIAL_AGENTS: AgentContract[] = [
  {
    id: 'supervisor.kaji',
    displayName: 'Kaji',
    japaneseName: '舵',
    role: 'Superviseur central (Phase 4/5)',
    description:
      'Comprend les demandes en langage naturel via le cerveau Gemini côté serveur tout en conservant le moteur à règles Phase 3 et les vérifications de permissions comme garde-fous stricts.',
    status: 'active',
    provenance: 'Natif',
    version: '0.2.0-phase45',
    contractVersion: '1.1',
    capabilities: [
      'Compréhension sémantique et synthèse multi-fichiers (Phase 4/5)',
      'Repli déterministe automatique par règles (Phase 3)',
      'Consultation du registre central et des permissions',
      'Orchestration séquentielle et validation humaine',
    ],
    requiredPermissions: ['registry:read', 'skills:read', 'audit:write'],
  },
  {
    id: 'agent.kura',
    displayName: 'Kura',
    japaneseName: '蔵',
    role: 'Agent de gestion documentaire et fichiers',
    description:
      'Premier Agent métier de MAIA. Recherche, trie, lit les métadonnées, détecte les doublons et isole les fichiers en quarantaine réversible dans les chemins autorisés.',
    status: 'active',
    provenance: 'Natif',
    version: '0.1.0-alpha',
    contractVersion: '1.0',
    capabilities: [
      'Recherche par nom ou extension',
      'Tri par nom, date ou taille',
      'Détection de doublons par empreinte',
      'Lecture contrôlée des métadonnées et contenus',
      'Mise en quarantaine réversible avec confirmation',
    ],
    requiredPermissions: ['fs:read_allowed', 'fs:quarantine_with_confirm'],
  },
  {
    id: 'agent.ami',
    displayName: 'Ami',
    japaneseName: '網',
    role: 'Recherche Web contrôlée (Phase 6)',
    description:
      'Effectue des recherches Web ancrées avec citations HTTP/HTTPS vérifiées, sans aucun accès aux fichiers locaux et en traitant le Web comme source non fiable.',
    status: 'active',
    provenance: 'Natif',
    version: '0.1.0-phase6',
    contractVersion: '1.0',
    capabilities: [
      'Recherche Web avec ancrage et sources vérifiées',
      'Validation stricte des liens HTTP/HTTPS',
      'Isolation totale du système de fichiers local',
    ],
    requiredPermissions: ['net:web_search'],
  },
  {
    id: 'agent.koyomi',
    displayName: 'Koyomi',
    japaneseName: '暦',
    role: 'Calendrier et rappels locaux (Phase 6)',
    description:
      'Gère votre agenda et vos rappels localement avec écriture persistante et confirmation obligatoire avant toute suppression.',
    status: 'active',
    provenance: 'Natif',
    version: '0.1.0-phase6',
    contractVersion: '1.0',
    capabilities: [
      'Consultation des rappels et échéances locales',
      'Ajout rapide d’événements datés',
      'Suppression avec confirmation explicite',
    ],
    requiredPermissions: ['calendar:read_write'],
  },
  {
    id: 'agent.tsumugi',
    displayName: 'Tsumugi',
    japaneseName: '紡',
    role: 'Analyse statique de code (Phase 6)',
    description:
      'Inspecte statiquement les fichiers de code transmis via Kaji/Kura (lignes, symboles, motifs à risque comme shell=True ou eval) sans jamais exécuter de code.',
    status: 'active',
    provenance: 'Natif',
    version: '0.1.0-phase6',
    contractVersion: '1.0',
    capabilities: [
      'Analyse statique multi-langages sans exécution',
      'Inventaire des symboles (fonctions, classes)',
      'Détection de motifs à risque (shell=True, eval, exec, innerHTML)',
    ],
    requiredPermissions: ['code:read_allowed'],
  },
  {
    id: 'agent.kodo',
    displayName: 'Kodo',
    japaneseName: '鼓',
    role: 'Informations système en lecture seule (Phase 6)',
    description:
      'Relève en lecture seule les métriques de l’environnement d’exécution (CPU, RAM disponible, architecture, disponibilité) sans exécuter de commandes shell.',
    status: 'active',
    provenance: 'Natif',
    version: '0.1.0-phase6',
    contractVersion: '1.0',
    capabilities: [
      'Lecture CPU, mémoire RAM et architecture',
      'Suivi de disponibilité serveur sans commande shell',
    ],
    requiredPermissions: ['sys:read_metrics'],
  },
  {
    id: 'agent.tobira',
    displayName: 'Tobira',
    japaneseName: '扉',
    role: 'Ouverture contrôlée sur liste blanche (Phase 6)',
    description:
      'Interagit uniquement avec des vues et outils figurant dans une liste blanche explicite (Mode Dock, Explorateur Kura, Journal, Registre) sans lancement arbitraire.',
    status: 'active',
    provenance: 'Natif',
    version: '0.1.0-phase6',
    contractVersion: '1.0',
    capabilities: [
      'Ouverture sécurisée de vues sur liste blanche',
      'Blocage strict de toute commande non répertoriée',
    ],
    requiredPermissions: ['app:launch_whitelisted'],
  },
  {
    id: 'agent.kagami',
    displayName: 'Kagami',
    japaneseName: '鏡',
    role: 'Audit, vérification et contrôle (Phase 6)',
    description:
      'Contrôle le journal d’opérations, la cohérence des permissions et la présence de scripts ou doublons à risque à partir des instantanés transmis par Kaji.',
    status: 'active',
    provenance: 'Natif',
    version: '0.1.0-phase6',
    contractVersion: '1.0',
    capabilities: [
      'Audit du journal des opérations',
      'Contrôle des permissions et confirmations actives',
      'Repérage des scripts à risque hors quarantaine',
    ],
    requiredPermissions: ['audit:read_all', 'security:verify'],
  },
];

export const INITIAL_SKILLS: SkillContract[] = [
  {
    id: 'skill.kura.search',
    name: 'Recherche documentaire ciblée',
    category: 'Fonctionnel',
    description:
      'Localise des fichiers dans les répertoires explicitement autorisés par nom, mot-clé ou extension sans parcourir le système complet.',
    version: '1.0.0',
    origin: 'Natif',
    compatibleAgents: ['agent.kura'],
    enabled: true,
    level: 1,
    instructions: [
      'Vérifier que chaque répertoire cible figure dans la liste des chemins autorisés.',
      'Filtrer par nom de fichier ou extension normalisée en minuscules.',
      'Retourner les métadonnées sans charger inutilement le contenu binaire.',
    ],
    requiredPermissions: ['fs:read_allowed'],
  },
  {
    id: 'skill.kura.duplicates',
    name: 'Détection de doublons par empreinte',
    category: 'Fonctionnel',
    description:
      'Identifie les fichiers partageant une même empreinte de contenu afin de préparer un tri réversible sans suppression automatique.',
    version: '1.0.0',
    origin: 'Natif',
    compatibleAgents: ['agent.kura'],
    enabled: true,
    level: 1,
    instructions: [
      'Grouper les fichiers autorisés par empreinte SHA-256 simulée.',
      'Exclure les fichiers déjà placés en quarantaine.',
      'Signaler les groupes de doublons sans jamais supprimer automatiquement.',
    ],
    requiredPermissions: ['fs:read_allowed'],
  },
  {
    id: 'skill.kura.sort',
    name: 'Tri et classement structuré',
    category: 'Fonctionnel',
    description:
      'Ordonne les fichiers par date de modification, nom ou taille pour faciliter la lecture dans l’interface.',
    version: '1.0.0',
    origin: 'Natif',
    compatibleAgents: ['agent.kura'],
    enabled: true,
    level: 1,
    instructions: [
      'Normaliser les dates ISO avant comparaison.',
      'Présenter les résultats avec unités lisibles et chemin complet.',
    ],
    requiredPermissions: ['fs:read_allowed'],
  },
  {
    id: 'skill.kura.quarantine',
    name: 'Mise en quarantaine réversible',
    category: 'Fonctionnel',
    description:
      'Déplace un fichier sensible ou obsolète vers /Quarantaine après confirmation explicite de l’utilisateur, avec restauration possible.',
    version: '1.0.0',
    origin: 'Natif',
    compatibleAgents: ['agent.kura'],
    enabled: true,
    level: 1,
    instructions: [
      'Ne jamais effectuer de suppression définitive par défaut.',
      'Conserver le dossier d’origine dans les métadonnées pour permettre la restauration.',
      'Exiger une confirmation explicite avant tout déplacement.',
    ],
    requiredPermissions: ['fs:quarantine_with_confirm'],
  },
];

export const INITIAL_FILES: VirtualFile[] = [
  {
    id: 'file-1',
    name: 'CLAUDE.md',
    folder: '/Projets/MAIA',
    extension: 'md',
    sizeBytes: 48625,
    modifiedAt: '2026-12-06T12:28:00Z',
    hash: 'sha256:9a41f0c8',
    quarantined: false,
    content:
      'Document de référence architectural, technique et opérationnel de MAIA (Multi-Agent Intelligent Assistant). Définit Kaji, Kura, le système de Skills, les Plugins, la sécurité et la feuille de route Phases 0 à 10.',
  },
  {
    id: 'file-2',
    name: 'Message_Claude.txt',
    folder: '/Projets/MAIA',
    extension: 'txt',
    sizeBytes: 1011,
    modifiedAt: '2026-12-06T12:28:00Z',
    hash: 'sha256:3b18d721',
    quarantined: false,
    content:
      'Instructions de session Phase 0 : inspecter le dépôt en lecture seule, vérifier l’environnement Python et matériel, signaler les incohérences et proposer un plan de progression.',
  },
  {
    id: 'file-3',
    name: 'notes_architecture_kaji.md',
    folder: '/Documents',
    extension: 'md',
    sizeBytes: 6420,
    modifiedAt: '2026-12-04T09:15:00Z',
    hash: 'sha256:7c22e19a',
    quarantined: false,
    content:
      'Brouillon de conception pour le routeur déterministe de Kaji (Phase 3) : table de mots-clés en français, extraction de paramètres et contrats d’entrée/sortie JSON.',
  },
  {
    id: 'file-4',
    name: 'facture_materiel_2026.pdf',
    folder: '/Documents',
    extension: 'pdf',
    sizeBytes: 184320,
    modifiedAt: '2026-11-28T16:40:00Z',
    hash: 'sha256:55f0b812',
    quarantined: false,
    content:
      '[Aperçu textuel PDF] Facture d’entretien poste portable Intel Core i5-8350U · 16 Go RAM · SSD NVMe 512 Go.',
  },
  {
    id: 'file-5',
    name: 'facture_materiel_2026_copie.pdf',
    folder: '/Téléchargements',
    extension: 'pdf',
    sizeBytes: 184320,
    modifiedAt: '2026-11-29T10:05:00Z',
    hash: 'sha256:55f0b812',
    quarantined: false,
    content:
      '[Aperçu textuel PDF] Facture d’entretien poste portable Intel Core i5-8350U · 16 Go RAM · SSD NVMe 512 Go.',
  },
  {
    id: 'file-6',
    name: 'rapport_brouillon.txt',
    folder: '/Téléchargements',
    extension: 'txt',
    sizeBytes: 2140,
    modifiedAt: '2026-11-18T14:22:00Z',
    hash: 'sha256:88e1c404',
    quarantined: false,
    content:
      'Brouillon obsolète contenant des notes temporaires. À isoler en quarantaine après vérification.',
  },
  {
    id: 'file-7',
    name: 'rapport_brouillon_v1.txt',
    folder: '/Documents',
    extension: 'txt',
    sizeBytes: 2140,
    modifiedAt: '2026-11-17T11:10:00Z',
    hash: 'sha256:88e1c404',
    quarantined: false,
    content:
      'Brouillon obsolète contenant des notes temporaires. À isoler en quarantaine après vérification.',
  },
  {
    id: 'file-8',
    name: 'script_externe_non_verifie.py',
    folder: '/Quarantaine',
    extension: 'py',
    sizeBytes: 980,
    modifiedAt: '2026-11-10T08:30:00Z',
    hash: 'sha256:0f91a22c',
    quarantined: true,
    originalFolder: '/Téléchargements',
    content:
      '# Contenu placé en quarantaine par sécurité (Section 8.5 : traité comme donnée non fiable, aucune exécution).',
  },
];

export const INITIAL_EVENTS: CalendarEvent[] = [
  {
    id: 'evt-1',
    title: 'Revue hebdomadaire du journal d’audit Kagami',
    dateIso: '2026-12-07',
    time: '09:30',
    category: 'Rappel',
    note: 'Contrôle périodique des permissions et fichiers en quarantaine.',
  },
  {
    id: 'evt-2',
    title: 'Sauvegarde des documents importants',
    dateIso: '2026-12-09',
    time: '18:00',
    category: 'Échéance',
    note: 'Vérifier les doublons avec Kura avant archivage.',
  },
];

export const INITIAL_POLICY: SecurityPolicy = {
  allowedFolders: ['/Documents', '/Projets/MAIA', '/Téléchargements', '/Quarantaine'],
  requireConfirmationForQuarantine: true,
  requireConfirmationForRestore: true,
  allowExternalPlugins: false,
  allowExternalScripts: false,
};

export const INITIAL_AUDIT_LOG: AuditEntry[] = [
  {
    id: 'audit-1',
    timestamp: '2026-12-06T12:28:00Z',
    component: 'Kaji',
    operation: 'Initialisation du registre central',
    resource: 'supervisor.kaji · agent.kura',
    outcome: 'Succès',
    confirmationRequired: false,
    detail: '2 composants actifs enregistrés, 6 agents futurs déclarés en statut planifié.',
  },
  {
    id: 'audit-2',
    timestamp: '2026-12-06T12:28:05Z',
    component: 'Permissions',
    operation: 'Chargement de la politique de moindre privilège',
    resource: '/Documents, /Projets/MAIA, /Téléchargements, /Quarantaine',
    outcome: 'Succès',
    confirmationRequired: false,
    detail: 'Extensions et scripts externes bloqués par défaut (Section 6.6 & 7.10).',
  },
  {
    id: 'audit-3',
    timestamp: '2026-12-06T12:28:10Z',
    component: 'Kura',
    operation: 'Indexation initiale du bac à sable',
    resource: '8 fichiers répertoriés',
    outcome: 'Succès',
    confirmationRequired: false,
    detail: '1 fichier déjà isolé dans /Quarantaine.',
  },
];

export interface RoadmapPhase {
  phase: string;
  title: string;
  objective: string;
  status: 'En cours' | 'Préparé dans ce simulateur' | 'À développer (Python)';
  items: string[];
}

export const ROADMAP_PHASES: RoadmapPhase[] = [
  {
    phase: 'Phase 0',
    title: 'Inspection et décisions',
    objective: 'Comprendre le dépôt, l’environnement matériel et arrêter les choix structurants.',
    status: 'En cours',
    items: [
      'Inspection de CLAUDE.md (1 748 lignes) et Message_Claude.txt (16 lignes)',
      'Validation des contraintes matérielles (Core i5-8350U, 16 Go RAM, sans GPU dédié)',
      'Choix d’architecture : CLI/TUI, stockage SQLite vs JSON atomique, convention des modules Python',
    ],
  },
  {
    phase: 'Phase 1',
    title: 'Socle commun',
    objective: 'Établir contrats, gestion d’erreurs, configuration, journalisation et permissions.',
    status: 'Préparé dans ce simulateur',
    items: [
      'Contrats d’entrée/sortie des Agents et du Superviseur',
      'Système explicite de chemins autorisés et journal d’audit',
      'Écritures atomiques et protection contre les coupures électriques',
    ],
  },
  {
    phase: 'Phase 2',
    title: 'Agent Fichiers : Kura',
    objective: 'Développer le premier Agent métier de gestion documentaire sécurisée.',
    status: 'Préparé dans ce simulateur',
    items: [
      'Recherche par nom/extension, tri date/nom/taille, détection de doublons',
      'Quarantaine réversible avec confirmation utilisateur obligatoire',
      'Tests isolés via tmp_path sur données factices',
    ],
  },
  {
    phase: 'Phase 3',
    title: 'Superviseur à règles : Kaji',
    objective: 'Orchestrer les intentions simples sans dépendre encore d’un modèle d’IA.',
    status: 'Préparé dans ce simulateur',
    items: [
      'Analyse d’intention par règles vérifiables',
      'Routage vers Kura et présentation structurée des résultats',
    ],
  },
  {
    phase: 'Phase 4 / 5',
    title: 'Cerveau de compréhension Kaji',
    objective: 'Compréhension en langage naturel, planification et synthèse documentaire avec garde-fou à règles.',
    status: 'Préparé dans ce simulateur',
    items: [
      'Endpoint serveur /api/kaji/understand et /api/kaji/synthesize via @google/genai',
      'Maintien strict du routeur à règles Phase 3 et des confirmations Kura',
    ],
  },
  {
    phase: 'Phase 6',
    title: 'Écosystème multi-agents complet (6 Agents actifs)',
    objective: 'Orchestrer tous les agents spécialisés via Kaji sans communication directe inter-agents.',
    status: 'Préparé dans ce simulateur',
    items: [
      'Kagami (鏡) : audit journal, permissions et intégrité fichiers',
      'Tsumugi (紡) : analyse statique de code sans exécution via Kura → Kaji',
      'Ami (網) : recherche Web contrôlée avec sources vérifiées, isolée des fichiers locaux',
      'Koyomi (暦), Kodo (鼓) & Tobira (扉) : agenda local, métriques système en lecture seule et liste blanche',
    ],
  },
  {
    phase: 'Phases 7–10',
    title: 'Skills natifs, Plugins & Écosystème',
    objective: 'Formaliser les Skills réutilisables et les Plugins isolés sous contrôle strict.',
    status: 'À développer (Python)',
    items: [
      'Formalisation des Skills natifs puis externes en quarantaine par défaut',
      'Système de Plugins isolés et registre central',
    ],
  },
];
