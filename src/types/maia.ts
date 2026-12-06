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
  component: 'Kaji' | 'Kura' | 'Permissions' | 'Skills';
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
  actionType: 'quarantine' | 'restore' | 'rename' | 'organize';
  fileId?: string;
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
  | 'chat';

export interface KajiBrainPlan {
  intent: KajiPlannedIntent;
  reasoningSummary: string;
  kuraQuery?: string;
  targetFileName?: string;
  newName?: string;
  sortCriterion?: 'date' | 'name' | 'size';
  needsFileSynthesis: boolean;
  directReply?: string;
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
