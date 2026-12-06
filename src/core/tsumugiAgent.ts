import {
  AuditEntry,
  TsumugiCodeAlert,
  TsumugiCodeFileSummary,
  TsumugiCodeReport,
  VirtualFile,
} from '../types/maia';

interface RunTsumugiInput {
  allowedFiles: VirtualFile[];
}

export interface RunTsumugiOutput {
  report: TsumugiCodeReport;
  analyzedFiles: VirtualFile[];
  summary: string;
  auditEntry: AuditEntry;
}

const CODE_EXTENSIONS = new Set([
  'py',
  'ts',
  'tsx',
  'js',
  'jsx',
  'html',
  'css',
  'sh',
  'bat',
]);

const STATIC_RULES: Array<{
  regex: RegExp;
  severity: TsumugiCodeAlert['severity'];
  message: string;
}> = [
  {
    regex: /\bshell\s*=\s*True\b/,
    severity: 'critique',
    message: 'Usage de shell=True détecté (risque d’injection de commande)',
  },
  {
    regex: /\beval\s*\(/,
    severity: 'attention',
    message: 'Appel eval() détecté (évaluation dynamique risquée)',
  },
  {
    regex: /\bexec\s*\(/,
    severity: 'attention',
    message: 'Appel exec() détecté (exécution dynamique risquée)',
  },
  {
    regex: /innerHTML\s*=|dangerouslySetInnerHTML/,
    severity: 'attention',
    message: 'Injection HTML directe détectée',
  },
  {
    regex: /\b(TODO|FIXME)\b/,
    severity: 'info',
    message: 'Marqueur TODO/FIXME à traiter',
  },
];

const SYMBOL_REGEX =
  /^\s*(?:export\s+)?(?:async\s+)?(?:def|class|function)\s+([A-Za-z_][A-Za-z0-9_]*)/;

export function runTsumugiAnalysis({
  allowedFiles,
}: RunTsumugiInput): RunTsumugiOutput {
  const codeFiles = allowedFiles.filter((f) =>
    CODE_EXTENSIONS.has(f.extension.toLowerCase()),
  );

  const filesSummary: TsumugiCodeFileSummary[] = [];
  const alerts: TsumugiCodeAlert[] = [];
  let totalLines = 0;
  let totalSymbols = 0;

  for (const file of codeFiles) {
    const lines = file.content ? file.content.split(/\r?\n/) : [];
    totalLines += lines.length;

    const symbols: string[] = [];
    let fileAlerts = 0;

    lines.forEach((line, idx) => {
      const symMatch = line.match(SYMBOL_REGEX);
      if (symMatch?.[1]) {
        symbols.push(symMatch[1]);
      }
      for (const rule of STATIC_RULES) {
        if (rule.regex.test(line)) {
          fileAlerts += 1;
          alerts.push({
            file: file.name,
            line: idx + 1,
            severity: rule.severity,
            message: rule.message,
          });
        }
      }
    });

    totalSymbols += symbols.length;
    filesSummary.push({
      fileId: file.id,
      name: file.name,
      folder: file.folder,
      quarantined: file.quarantined,
      lines: lines.length,
      symbols: symbols.slice(0, 8),
      alertsCount: fileAlerts,
    });
  }

  const report: TsumugiCodeReport = {
    filesCount: filesSummary.length,
    totalLines,
    totalSymbols,
    files: filesSummary,
    alerts,
  };

  const summary =
    filesSummary.length > 0
      ? `Tsumugi (紡) a inspecté statiquement ${filesSummary.length} fichier(s) de code transmis par Kura (${totalLines} ligne(s), ${totalSymbols} symbole(s), ${alerts.length} remarque(s)) sans aucune exécution.`
      : 'Tsumugi (紡) n’a trouvé aucun fichier de code (.py, .ts, .tsx, .js, .sh, .bat, .html, .css) dans les dossiers actuellement autorisés. Ajoutez un dossier de projet local pour lancer une analyse complète.';

  const auditEntry: AuditEntry = {
    id: `audit-${Math.random().toString(36).slice(2, 8)}`,
    timestamp: new Date().toISOString(),
    component: 'Tsumugi',
    operation: 'Analyse statique de code',
    resource: `${filesSummary.length} fichier(s) code`,
    outcome: 'Succès',
    confirmationRequired: false,
    detail: `${totalLines} lignes, ${totalSymbols} symbole(s), ${alerts.length} remarque(s).`,
  };

  return {
    report,
    analyzedFiles: codeFiles,
    summary,
    auditEntry,
  };
}
