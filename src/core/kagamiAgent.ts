import {
  AuditEntry,
  DuplicateGroup,
  KagamiAuditReport,
  KagamiFinding,
  SecurityPolicy,
  SkillContract,
  VirtualFile,
} from '../types/maia';

interface RunKagamiAuditInput {
  allowedFiles: VirtualFile[];
  duplicateGroups: DuplicateGroup[];
  auditLog: AuditEntry[];
  skills: SkillContract[];
  policy: SecurityPolicy;
}

interface RunKagamiAuditOutput {
  report: KagamiAuditReport;
  summary: string;
  flaggedFiles: VirtualFile[];
  auditEntry: AuditEntry;
}

const RISKY_SCRIPT_EXTENSIONS = new Set([
  'py',
  'bat',
  'sh',
  'ps1',
  'cmd',
  'exe',
  'vbs',
]);

export function runKagamiAudit({
  allowedFiles,
  duplicateGroups,
  auditLog,
  skills,
  policy,
}: RunKagamiAuditInput): RunKagamiAuditOutput {
  const findings: KagamiFinding[] = [];
  const activeFiles = allowedFiles.filter((f) => !f.quarantined);
  const quarantinedFiles = allowedFiles.filter((f) => f.quarantined);
  const flaggedFiles: VirtualFile[] = [];

  if (policy.allowedFolders.length === 0) {
    findings.push({
      severity: 'critique',
      category: 'Permissions',
      title: 'Aucun dossier autorisé pour Kura',
      detail: 'Déclarez ou sélectionnez au moins un dossier pour permettre le travail.',
    });
  } else {
    findings.push({
      severity: 'info',
      category: 'Permissions',
      title: `${policy.allowedFolders.length} dossier(s) autorisé(s)`,
      detail: `Confinement actif : ${policy.allowedFolders.slice(0, 4).join(', ')}${policy.allowedFolders.length > 4 ? '…' : ''}`,
    });
  }

  if (!policy.requireConfirmationForQuarantine || !policy.requireConfirmationForRestore) {
    findings.push({
      severity: 'attention',
      category: 'Sécurité',
      title: 'Confirmation utilisateur assouplie',
      detail: 'Il est recommandé d’exiger la confirmation pour la quarantaine et la restauration.',
    });
  } else {
    findings.push({
      severity: 'info',
      category: 'Sécurité',
      title: 'Confirmations sensibles actives',
      detail: 'Toute quarantaine, restauration, renommage ou organisation demande votre validation.',
    });
  }

  const disabledSkills = skills.filter((s) => !s.enabled);
  if (disabledSkills.length > 0) {
    findings.push({
      severity: 'attention',
      category: 'Sécurité',
      title: `${disabledSkills.length} Skill(s) désactivé(s)`,
      detail: disabledSkills.map((s) => s.name).join(', '),
    });
  }

  const riskyScripts = activeFiles.filter((f) =>
    RISKY_SCRIPT_EXTENSIONS.has(f.extension.toLowerCase()),
  );
  if (riskyScripts.length > 0) {
    for (const sf of riskyScripts) flaggedFiles.push(sf);
    findings.push({
      severity: 'attention',
      category: 'Fichiers',
      title: `${riskyScripts.length} script(s) exécutable(s) hors quarantaine`,
      detail: `Fichiers à vérifier : ${riskyScripts.slice(0, 4).map((f) => f.name).join(', ')}`,
    });
  }

  if (duplicateGroups.length > 0) {
    for (const g of duplicateGroups) {
      for (const f of g.files) {
        if (!flaggedFiles.some((x) => x.id === f.id)) flaggedFiles.push(f);
      }
    }
    findings.push({
      severity: 'attention',
      category: 'Fichiers',
      title: `${duplicateGroups.length} groupe(s) de doublons détecté(s)`,
      detail: 'Des copies identiques occupent l’espace autorisé et peuvent être isolées proprement.',
    });
  }

  if (quarantinedFiles.length > 0) {
    findings.push({
      severity: 'info',
      category: 'Fichiers',
      title: `${quarantinedFiles.length} élément(s) isolé(s) dans /Quarantaine`,
      detail: quarantinedFiles.map((f) => f.name).slice(0, 4).join(', '),
    });
  }

  const deniedLogs = auditLog.filter((l) => l.outcome === 'Refusé');
  const pendingLogs = auditLog.filter((l) => l.outcome === 'En attente');
  if (deniedLogs.length > 0) {
    findings.push({
      severity: 'attention',
      category: 'Journal',
      title: `${deniedLogs.length} opération(s) refusée(s) dans l’historique`,
      detail: deniedLogs[0]?.operation ?? 'Vérifiez le journal d’audit.',
    });
  } else {
    findings.push({
      severity: 'info',
      category: 'Journal',
      title: `${auditLog.length} entrée(s) journalisée(s) (${pendingLogs.length} en attente)`,
      detail: 'Aucune tentative de contournement bloquée récemment.',
    });
  }

  const hasCritique = findings.some((f) => f.severity === 'critique');
  const attentionCount = findings.filter((f) => f.severity !== 'info').length;
  const scoreLabel: KagamiAuditReport['scoreLabel'] = hasCritique
    ? 'Action recommandée'
    : attentionCount > 0
      ? 'Vigilance requise'
      : 'Conforme';

  const report: KagamiAuditReport = {
    scoreLabel,
    checkedFilesCount: allowedFiles.length,
    checkedLogsCount: auditLog.length,
    findings,
  };

  const summary = `Kagami vient de terminer son contrôle (${scoreLabel}) sur ${allowedFiles.length} fichier(s) inventorié(s) par Kura et ${auditLog.length} entrée(s) du journal : ${attentionCount} point(s) d’attention relevé(s).`;

  const auditEntry: AuditEntry = {
    id: `audit-${Math.random().toString(36).slice(2, 8)}`,
    timestamp: new Date().toISOString(),
    component: 'Kagami',
    operation: `Audit sécurité & intégrité (${scoreLabel})`,
    resource: `${allowedFiles.length} fichiers · ${auditLog.length} journaux`,
    outcome: 'Succès',
    confirmationRequired: false,
    detail: `${findings.length} vérifications effectuées sans modification sur disque.`,
  };

  return { report, summary, flaggedFiles, auditEntry };
}
