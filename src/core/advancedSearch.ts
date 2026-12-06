import { SearchMatchDetail, VirtualFile } from '../types/maia';

export function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export function tokenize(value: string): string[] {
  return normalizeText(value)
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 2);
}

const FRENCH_STOP_WORDS = new Set([
  'rechercher',
  'recherche',
  'cherche',
  'chercher',
  'trouver',
  'trouve',
  'afficher',
  'affiche',
  'montre',
  'montrer',
  'lister',
  'liste',
  'ouvrir',
  'ouvre',
  'les',
  'des',
  'mes',
  'mon',
  'nos',
  'vos',
  'une',
  'avec',
  'dans',
  'pour',
  'sur',
  'par',
  'tous',
  'tout',
  'toutes',
  'qui',
  'que',
  'quoi',
  'quel',
  'quels',
  'quelle',
  'quelles',
  'sont',
  'est',
  'kaji',
  'kura',
  'equivalent',
  'equivalents',
  'similaire',
  'similaires',
  'proche',
  'proches',
  'nom',
  'noms',
  'fichier',
  'fichiers',
]);

// Groupes d'équivalents sémantiques et d'extensions associées
const EQUIVALENCE_GROUPS: Array<{
  terms: string[];
  extensions?: string[];
  label: string;
}> = [
  {
    terms: ['document', 'documents', 'doc', 'texte', 'textes', 'note', 'notes', 'ecrit', 'fiche', 'article'],
    extensions: ['pdf', 'md', 'txt', 'doc', 'docx', 'odt', 'rtf'],
    label: 'document / texte',
  },
  {
    terms: ['image', 'images', 'photo', 'photos', 'visuel', 'visuels', 'illustration', 'capture', 'screenshot', 'logo', 'icone'],
    extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'bmp'],
    label: 'image / visuel',
  },
  {
    terms: ['code', 'script', 'scripts', 'programme', 'programmes', 'source', 'sources', 'dev', 'developpement', 'python'],
    extensions: ['py', 'ts', 'tsx', 'js', 'jsx', 'html', 'css', 'sh', 'bat'],
    label: 'code / script',
  },
  {
    terms: ['tableau', 'tableaux', 'tableur', 'feuille', 'donnees', 'data', 'stats', 'statistique', 'statistiques', 'excel'],
    extensions: ['csv', 'xlsx', 'xls', 'json', 'ods'],
    label: 'données / tableur',
  },
  {
    terms: ['archive', 'archives', 'compresse', 'compressee', 'sauvegarde', 'backup', 'paquet'],
    extensions: ['zip', 'rar', '7z', 'tar', 'gz'],
    label: 'archive',
  },
  {
    terms: ['video', 'videos', 'film', 'films', 'clip', 'clips'],
    extensions: ['mp4', 'mov', 'mkv', 'avi', 'webm'],
    label: 'vidéo',
  },
  {
    terms: ['audio', 'son', 'sons', 'musique', 'vocal', 'voix', 'enregistrement'],
    extensions: ['mp3', 'wav', 'flac', 'ogg', 'm4a'],
    label: 'audio',
  },
  {
    terms: ['facture', 'factures', 'devis', 'recu', 'paiement', 'achat', 'comptabilite', 'depense', 'frais', 'invoice'],
    extensions: ['pdf'],
    label: 'facturation / finance',
  },
  {
    terms: ['brouillon', 'brouillons', 'draft', 'drafts', 'temporaire', 'temp', 'essai', 'essais', 'obsolete', 'ancien'],
    label: 'brouillon / temporaire',
  },
  {
    terms: ['architecture', 'conception', 'structure', 'schema', 'spec', 'specification', 'documentation', 'reference', 'manuel', 'guide'],
    extensions: ['md', 'txt', 'pdf'],
    label: 'architecture / documentation',
  },
  {
    terms: ['materiel', 'hardware', 'ordinateur', 'pc', 'poste', 'machine', 'processeur', 'cpu', 'ram', 'memoire', 'config', 'configuration'],
    label: 'matériel / configuration',
  },
  {
    terms: ['superviseur', 'orchestrateur', 'routeur', 'cerveau', 'kaji'],
    label: 'superviseur Kaji',
  },
  {
    terms: ['quarantaine', 'isole', 'isolement', 'suspect', 'securite', 'externe'],
    label: 'sécurité / quarantaine',
  },
];

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;

  const prev = new Array<number>(b.length + 1);
  const curr = new Array<number>(b.length + 1);

  for (let j = 0; j <= b.length; j++) prev[j] = j;

  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(
        curr[j - 1] + 1,
        prev[j] + 1,
        prev[j - 1] + cost,
      );
    }
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j];
  }

  return prev[b.length];
}

function isFuzzyTokenMatch(queryToken: string, candidateToken: string): boolean {
  if (queryToken === candidateToken) return false; // exact handled separately
  if (candidateToken.includes(queryToken) || queryToken.includes(candidateToken)) {
    return queryToken.length >= 3 && candidateToken.length >= 3;
  }
  const maxDist = queryToken.length <= 4 ? 1 : 2;
  if (Math.abs(queryToken.length - candidateToken.length) > maxDist) return false;
  return levenshtein(queryToken, candidateToken) <= maxDist;
}

export interface AdvancedSearchOutcome {
  files: VirtualFile[];
  matches: SearchMatchDetail[];
  expandedLabels: string[];
}

export function runAdvancedSearch(
  query: string,
  candidates: VirtualFile[],
): AdvancedSearchOutcome {
  const normalizedQuery = normalizeText(query).trim();
  const rawTokens = tokenize(query).filter((t) => !FRENCH_STOP_WORDS.has(t));

  // Détecter extensions explicitement citées (.pdf, pdf, md, etc.)
  const explicitExtMatches = new Set<string>();
  const extRegex = /\b(pdf|md|txt|py|json|csv|docx?|xlsx?|png|jpe?g|webp|zip|mp3|mp4|ts|tsx|js)\b/g;
  let m: RegExpExecArray | null;
  while ((m = extRegex.exec(normalizedQuery)) !== null) {
    explicitExtMatches.add(m[1]);
  }

  // Identifier les groupes sémantiques activés par la requête (exact ou proche)
  const activeGroups = EQUIVALENCE_GROUPS.filter((group) =>
    rawTokens.some((qt) =>
      group.terms.some((term) => term === qt || (qt.length >= 4 && isFuzzyTokenMatch(qt, term))),
    ),
  );

  const expandedLabels = activeGroups.map((g) => g.label);
  const equivalentTerms = new Set<string>();
  const equivalentExts = new Set<string>();
  for (const g of activeGroups) {
    for (const t of g.terms) equivalentTerms.add(t);
    if (g.extensions) {
      for (const ext of g.extensions) equivalentExts.add(ext);
    }
  }

  if (rawTokens.length === 0 && explicitExtMatches.size === 0) {
    return {
      files: candidates,
      matches: candidates.map((f) => ({
        fileId: f.id,
        score: 1,
        reasons: ['Liste complète du périmètre autorisé'],
      })),
      expandedLabels: [],
    };
  }

  const scored: Array<{ file: VirtualFile; score: number; reasons: string[] }> = [];

  for (const file of candidates) {
    let score = 0;
    const reasons = new Set<string>();

    const normName = normalizeText(file.name);
    const nameTokens = tokenize(file.name);
    const folderTokens = tokenize(file.folder);
    const contentNorm = normalizeText(file.content);
    const ext = file.extension.toLowerCase();

    // 1. Extension explicite
    if (explicitExtMatches.has(ext)) {
      score += 50;
      reasons.add(`Extension .${ext}`);
    }

    // 2. Correspondance directe et approchée sur le nom
    for (const qt of rawTokens) {
      if (normName === qt || nameTokens.includes(qt)) {
        score += 60;
        reasons.add(`Nom exact (« ${qt} »)`);
      } else if (normName.includes(qt)) {
        score += 42;
        reasons.add(`Nom contient « ${qt} »`);
      } else if (nameTokens.some((nt) => isFuzzyTokenMatch(qt, nt))) {
        score += 28;
        reasons.add(`Orthographe proche (« ${qt} »)`);
      }

      if (folderTokens.some((ft) => ft === qt || isFuzzyTokenMatch(qt, ft))) {
        score += 20;
        reasons.add(`Chemin (« ${file.folder} »)`);
      }

      if (contentNorm.includes(qt)) {
        score += 18;
        reasons.add(`Contenu mentionne « ${qt} »`);
      }
    }

    // 3. Équivalents sémantiques (synonymes / familles de formats)
    if (equivalentExts.has(ext)) {
      score += 24;
      reasons.add(`Type équivalent (.${ext})`);
    }

    for (const eqTerm of equivalentTerms) {
      if (rawTokens.includes(eqTerm)) continue;
      if (nameTokens.some((nt) => nt === eqTerm || nt.includes(eqTerm))) {
        score += 26;
        reasons.add(`Équivalent dans le nom (« ${eqTerm} »)`);
      } else if (contentNorm.includes(eqTerm)) {
        score += 14;
        reasons.add(`Équivalent dans le contenu (« ${eqTerm} »)`);
      }
    }

    if (score > 0) {
      scored.push({
        file,
        score,
        reasons: Array.from(reasons).slice(0, 3),
      });
    }
  }

  scored.sort((a, b) => b.score - a.score || a.file.name.localeCompare(b.file.name, 'fr'));

  return {
    files: scored.map((s) => s.file),
    matches: scored.map((s) => ({
      fileId: s.file.id,
      score: s.score,
      reasons: s.reasons,
    })),
    expandedLabels,
  };
}
