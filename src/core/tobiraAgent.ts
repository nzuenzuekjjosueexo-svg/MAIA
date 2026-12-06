import {
  AuditEntry,
  TobiraLaunchTarget,
  TobiraTargetId,
} from '../types/maia';
import { normalizeText } from './advancedSearch';

export const WHITELISTED_TOBIRA_TARGETS: Record<TobiraTargetId, TobiraLaunchTarget> = {
  dock: {
    target: 'dock',
    label: 'Mode Dock MAIA',
    category: 'Interface',
    description: 'Lanceur rapide flottant inspiré d’Ueli / Spotlight.',
  },
  window: {
    target: 'window',
    label: 'Fenêtre complète MAIA',
    category: 'Interface',
    description: 'Espace de discussion et de supervision complet.',
  },
  settings_files: {
    target: 'settings_files',
    label: 'Explorateur Kura',
    category: 'Outil interne',
    description: 'Inspection des dossiers autorisés et de /Quarantaine.',
  },
  settings_registry: {
    target: 'settings_registry',
    label: 'Registre & Permissions',
    category: 'Sécurité',
    description: 'Contrats d’agents, Skills et périmètre d’accès.',
  },
  settings_journal: {
    target: 'settings_journal',
    label: 'Journal d’audit',
    category: 'Traçabilité',
    description: 'Historique horodaté et export JSON des opérations.',
  },
  settings_inspection: {
    target: 'settings_inspection',
    label: 'Inspection Phase 0',
    category: 'Architecture',
    description: 'Synthèse technique et feuille de route MAIA.',
  },
};

export function resolveTobiraTargetFromText(query: string): TobiraTargetId | 'unknown' {
  const n = normalizeText(query);
  if (n.includes('dock')) return 'dock';
  if (n.includes('fenetre')) return 'window';
  if (n.includes('journal') || n.includes('audit')) return 'settings_journal';
  if (n.includes('registre') || n.includes('permission') || n.includes('skill')) {
    return 'settings_registry';
  }
  if (n.includes('fichier') || n.includes('kura') || n.includes('explorateur')) {
    return 'settings_files';
  }
  if (n.includes('inspection') || n.includes('phase 0') || n.includes('feuille de route')) {
    return 'settings_inspection';
  }
  return 'unknown';
}

export function runTobiraWhitelistCheck(target: TobiraTargetId | 'unknown'): {
  allowed: boolean;
  launchTarget?: TobiraLaunchTarget;
  summary: string;
  auditEntry: AuditEntry;
} {
  const timestamp = new Date().toISOString();

  if (target === 'unknown' || !(target in WHITELISTED_TOBIRA_TARGETS)) {
    return {
      allowed: false,
      summary:
        'Tobira (扉) a bloqué la demande conformément à la Section 8.3 : aucune exécution arbitraire n’est autorisée. Choisissez une cible de la liste blanche (Mode Dock, Explorateur Kura, Registre, Journal d’audit ou Inspection Phase 0).',
      auditEntry: {
        id: `audit-${Math.random().toString(36).slice(2, 8)}`,
        timestamp,
        component: 'Tobira',
        operation: 'Ouverture bloquée (hors liste blanche)',
        resource: String(target),
        outcome: 'Refusé',
        confirmationRequired: false,
        detail: 'Cible absente de la liste blanche Tobira (Section 8.3).',
      },
    };
  }

  const info = WHITELISTED_TOBIRA_TARGETS[target];
  return {
    allowed: true,
    launchTarget: info,
    summary: `Tobira (扉) a vérifié la liste blanche et ouvert « ${info.label} » (${info.category}).`,
    auditEntry: {
      id: `audit-${Math.random().toString(36).slice(2, 8)}`,
      timestamp,
      component: 'Tobira',
      operation: 'Ouverture de cible autorisée',
      resource: info.label,
      outcome: 'Succès',
      confirmationRequired: false,
      detail: `Cible liste blanche validée (${info.target}).`,
    },
  };
}
