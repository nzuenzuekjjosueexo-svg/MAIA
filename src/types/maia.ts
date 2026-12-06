export type AgentStatus = 'active' | 'planned';

export interface AgentContract {
  id: string;
  displayName: string;
  japaneseName: string;
  role: string;
  description: string;
  status: AgentStatus;
  provenance: 'Natif';
  version: string;
  contractVersion: string;
  capabilities: string[];
  requiredPermissions: string[];
}

export type SkillCategory = 'Fonctionnel' | 'Cognitif' | 'Technique' | 'Pédagogique';

export interface SkillContract {
  id: string;
  name: string;
  category: SkillCategory;
  description: string;
  version: string;
  origin: 'Natif' | 'Externe';
  compatibleAgents: string[];
  enabled: boolean;
  level: 1 | 2 | 3;
  instructions: string[];
  requiredPermissions: string[];
}

export interface VirtualFile {
  id: string;
  name: string;
  folder: string;
  extension: string;
  sizeBytes: number;
  modifiedAt: string;
  hash: string;
  content: string;
  quarantined: boolean;
  originalFolder?: string;
  previousName?: string;
  source?: 'sandbox' | 'local';
  relativePath?: string;
}

export interface SecurityPolicy {
  allowedFolders: string[];
  requireConfirmationForQuarantine: boolean;
  requireConfirmationForRestore: boolean;
  allowExternalPlugins: boolean;
  allowExternalScripts: boolean;
}

export type AuditOutcome = 'Succès' | 'En attente' | 'Refusé' | 'Annulé';

export interface AuditEntry {
  id: string;
  timestamp: string;
  component:
    | 'Kaji'
    | 'Kura'
    | 'Kagami'
    | 'Tsumugi'
    | 'Ami'
    | 'Koyomi'
    | 'Kodo'
    | 'Tobira'
    | 'Permissions'
    | 'Skills';
  operation: string;
  resource: string;
  outcome: AuditOutcome;
  confirmationRequired: boolean;
  confirmedByUser?: boolean;
  detail: string;
}

export interface OrganizeMoveItem {
  fileId: string;
  fileName: string;
  fromFolder: string;
  toFolder: string;
}

export interface PendingConfirmation {
  id: string;
  actionType: 'quarantine' | 'restore' | 'rename' | 'organize' | 'delete_event';
  fileId?: string;
  eventId?: string;
  fileName: string;
  sourceFolder: string;
  targetFolder: string;
  newName?: string;
  organizeMoves?: OrganizeMoveItem[];
  reason: string;
  agentId: string;
  skillId: string;
}

export interface RouteTraceStep {
  actor: string;
  action: string;
  status: 'ok' | 'pending' | 'blocked';
}

export interface DuplicateGroup {
  hash: string;
  files: VirtualFile[];
}

export interface SearchMatchDetail {
  fileId: string;
  score: number;
  reasons: string[];
}

export type KajiPlannedIntent =
  | 'search'
  | 'summarize_files'
  | 'duplicates'
  | 'sort'
  | 'organize'
  | 'rename'
  | 'quarantine'
  | 'restore'
  | 'pick_folder'
  | 'registry_info'
  | 'audit_security'
  | 'analyze_code'
  | 'web_search'
  | 'calendar_event'
  | 'system_metrics'
  | 'open_app'
  | 'chat';

export type TobiraTargetId =
  | 'dock'
  | 'window'
  | 'settings_files'
  | 'settings_registry'
  | 'settings_journal'
  | 'settings_inspection';

export interface KajiBrainPlan {
  intent: KajiPlannedIntent;
  reasoningSummary: string;
  kuraQuery?: string;
  webQuery?: string;
  targetFileName?: string;
  newName?: string;
  sortCriterion?: 'date' | 'name' | 'size';
  needsFileSynthesis: boolean;
  directReply?: string;
  calendarAction?: 'list' | 'add' | 'delete';
  eventTitle?: string;
  eventDate?: string;
  eventTime?: string;
  targetApp?: TobiraTargetId | 'unknown';
}

export interface KagamiFinding {
  severity: 'info' | 'attention' | 'critique';
  category: 'Journal' | 'Sécurité' | 'Fichiers' | 'Permissions';
  title: string;
  detail: string;
}

export interface KagamiAuditReport {
  scoreLabel: 'Conforme' | 'Vigilance requise' | 'Action recommandée';
  checkedFilesCount: number;
  checkedLogsCount: number;
  findings: KagamiFinding[];
}

export interface TsumugiCodeAlert {
  file: string;
  line: number;
  severity: 'info' | 'attention' | 'critique';
  message: string;
}

export interface TsumugiCodeFileSummary {
  fileId: string;
  name: string;
  folder: string;
  quarantined: boolean;
  lines: number;
  symbols: string[];
  alertsCount: number;
}

export interface TsumugiCodeReport {
  filesCount: number;
  totalLines: number;
  totalSymbols: number;
  files: TsumugiCodeFileSummary[];
  alerts: TsumugiCodeAlert[];
}

export interface AmiWebSource {
  title: string;
  url: string;
}

export interface CalendarEvent {
  id: string;
  title: string;
  dateIso: string;
  time: string;
  category: 'Rappel' | 'Échéance' | 'Rendez-vous';
  note?: string;
}

export interface KodoSystemMetrics {
  osPlatform: string;
  osRelease: string;
  arch: string;
  cpuCount: number;
  cpuModel: string;
  totalMemBytes: number;
  freeMemBytes: number;
  uptimeSeconds: number;
  nodeVersion: string;
  loadAvg1m: number;
}

export interface TobiraLaunchTarget {
  target: TobiraTargetId;
  label: string;
  category: string;
  description: string;
}

export interface KajiExecutionResult {
  id: string;
  timestamp: string;
  query: string;
  intent: string;
  summary: string;
  trace: RouteTraceStep[];
  matchedFiles: VirtualFile[];
  searchMatches?: SearchMatchDetail[];
  duplicateGroups: DuplicateGroup[];
  auditReport?: KagamiAuditReport;
  codeReport?: TsumugiCodeReport;
  webSources?: AmiWebSource[];
  calendarEvents?: CalendarEvent[];
  systemMetrics?: KodoSystemMetrics;
  tobiraTarget?: TobiraLaunchTarget;
  pendingConfirmation?: PendingConfirmation;
  blockedReason?: string;
  offerFolderPicker?: boolean;
  brainEngine?: 'gemini' | 'rules-fallback';
  brainNotice?: string;
}

export type SettingsTab = 'files' | 'registry' | 'journal' | 'inspection';

export interface ChatMessage {
  id: string;
  role: 'user' | 'kaji';
  timestamp: string;
  text: string;
  isLoading?: boolean;
  loadingSteps?: string[];
  currentStepIndex?: number;
  execution?: KajiExecutionResult;
}

export interface ChatSession {
  id: string;
  title: string;
  createdAt: string;
  messages: ChatMessage[];
}
