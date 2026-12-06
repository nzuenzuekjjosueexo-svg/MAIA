import {
  AmiWebSource,
  ChatMessage,
  KajiBrainPlan,
  KodoSystemMetrics,
  SecurityPolicy,
  SkillContract,
  VirtualFile,
} from '../types/maia';
import { isFolderAllowedByPolicy } from './kajiEngine';

export type BrainResult<T> =
  | { ok: true; data: T; model: string }
  | { ok: false; errorCode: string; errorMessage: string };

interface UnderstandPayload {
  query: string;
  history: ChatMessage[];
  files: VirtualFile[];
  skills: SkillContract[];
  policy: SecurityPolicy;
}

interface SynthesizePayload {
  query: string;
  intent: string;
  reasoningSummary: string;
  matchedFiles: VirtualFile[];
  duplicateGroupsCount: number;
  blockedReason?: string;
}

async function postJson<T>(url: string, body: unknown, timeoutMs = 25000): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const text = await res.text();
    let json: Record<string, unknown> = {};
    if (text) {
      try {
        json = JSON.parse(text) as Record<string, unknown>;
      } catch {
        throw Object.assign(
          new Error(`Réponse non-JSON reçue du serveur (${res.status})`),
          { errorCode: 'INVALID_RESPONSE' },
        );
      }
    }
    if (!res.ok) {
      const errCode = typeof json.errorCode === 'string' ? json.errorCode : `HTTP_${res.status}`;
      const errMsg =
        typeof json.error === 'string'
          ? json.error
          : `Erreur serveur (${res.status})`;
      throw Object.assign(new Error(errMsg), { errorCode: errCode });
    }
    return json as T;
  } finally {
    window.clearTimeout(timer);
  }
}

export async function understandWithKajiBrain({
  query,
  history,
  files,
  skills,
  policy,
}: UnderstandPayload): Promise<BrainResult<KajiBrainPlan>> {
  const allowedCatalog = files
    .filter((f) => isFolderAllowedByPolicy(f.folder, policy.allowedFolders))
    .slice(0, 150)
    .map((f) => ({
      name: f.name,
      folder: f.folder,
      extension: f.extension,
    }));

  const recentHistory = history
    .filter((m) => !m.isLoading && m.text.trim().length > 0)
    .slice(-6)
    .map((m) => ({
      role: m.role,
      text: m.text.slice(0, 500),
    }));

  const enabledSkills = skills.filter((s) => s.enabled).map((s) => s.id);

  try {
    const resp = await postJson<{ plan?: KajiBrainPlan; model?: string }>(
      '/api/kaji/understand',
      {
        query,
        history: recentHistory,
        allowedFolders: policy.allowedFolders,
        availableFiles: allowedCatalog,
        enabledSkills,
      },
    );
    if (!resp?.plan || typeof resp.plan.intent !== 'string') {
      return {
        ok: false,
        errorCode: 'INVALID_PLAN',
        errorMessage: 'Réponse structurée invalide du cerveau IA.',
      };
    }
    return { ok: true, data: resp.plan, model: resp.model ?? 'gemini-4-hydrogen' };
  } catch (err) {
    const errorCode =
      (err as { errorCode?: string })?.errorCode ?? 'NETWORK_ERROR';
    const errorMessage =
      err instanceof Error
        ? err.name === 'AbortError'
          ? 'Délai dépassé lors de la consultation du cerveau IA.'
          : err.message
        : 'Erreur de communication avec le cerveau IA.';
    return { ok: false, errorCode, errorMessage };
  }
}

export async function synthesizeWithKajiBrain(
  payload: SynthesizePayload,
): Promise<BrainResult<string>> {
  try {
    const resp = await postJson<{ reply?: string; model?: string }>(
      '/api/kaji/synthesize',
      {
        query: payload.query,
        intent: payload.intent,
        reasoningSummary: payload.reasoningSummary,
        duplicateGroupsCount: payload.duplicateGroupsCount,
        blockedReason: payload.blockedReason,
        matchedFiles: payload.matchedFiles.slice(0, 6).map((f) => ({
          name: f.name,
          folder: f.folder,
          extension: f.extension,
          sizeBytes: f.sizeBytes,
          contentPreview: f.content.slice(0, 4000),
        })),
      },
    );
    if (typeof resp?.reply !== 'string' || !resp.reply.trim()) {
      return {
        ok: false,
        errorCode: 'EMPTY_REPLY',
        errorMessage: 'Réponse de synthèse vide.',
      };
    }
    return { ok: true, data: resp.reply, model: resp.model ?? 'gemini-4-hydrogen' };
  } catch (err) {
    const errorCode =
      (err as { errorCode?: string })?.errorCode ?? 'NETWORK_ERROR';
    const errorMessage =
      err instanceof Error ? err.message : 'Synthèse IA indisponible.';
    return { ok: false, errorCode, errorMessage };
  }
}

export async function searchWithAmiAgent(
  query: string,
): Promise<BrainResult<{ answer: string; sources: AmiWebSource[] }>> {
  try {
    const resp = await postJson<{
      answer?: string;
      sources?: Array<{ title?: string; url?: string }>;
      model?: string;
    }>('/api/ami/search', { query }, 30000);

    if (typeof resp?.answer !== 'string' || !resp.answer.trim()) {
      return {
        ok: false,
        errorCode: 'EMPTY_REPLY',
        errorMessage: 'Ami n’a reçu aucune réponse exploitable.',
      };
    }

    const safeSources: AmiWebSource[] = [];
    if (Array.isArray(resp.sources)) {
      for (const src of resp.sources) {
        if (!src || typeof src.url !== 'string') continue;
        try {
          const parsed = new URL(src.url);
          if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
            continue;
          }
          safeSources.push({
            title:
              typeof src.title === 'string' && src.title.trim()
                ? src.title.trim()
                : parsed.hostname,
            url: parsed.toString(),
          });
        } catch {
          // Ignore malformed URLs
        }
      }
    }

    return {
      ok: true,
      data: { answer: resp.answer.trim(), sources: safeSources },
      model: resp.model ?? 'gemini-4-hydrogen',
    };
  } catch (err) {
    const errorCode =
      (err as { errorCode?: string })?.errorCode ?? 'NETWORK_ERROR';
    const errorMessage =
      err instanceof Error
        ? err.name === 'AbortError'
          ? 'Délai dépassé lors de la recherche Web avec Ami.'
          : err.message
        : 'Recherche Web Ami indisponible.';
    return { ok: false, errorCode, errorMessage };
  }
}

export async function fetchKodoSystemMetrics(): Promise<
  BrainResult<KodoSystemMetrics>
> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 10000);
  try {
    const res = await fetch('/api/kodo/metrics', {
      method: 'GET',
      signal: controller.signal,
    });
    if (!res.ok) {
      return {
        ok: false,
        errorCode: `HTTP_${res.status}`,
        errorMessage: `Impossible de lire les métriques système (${res.status}).`,
      };
    }
    const json = (await res.json()) as { metrics?: KodoSystemMetrics };
    if (!json?.metrics || typeof json.metrics.cpuCount !== 'number') {
      return {
        ok: false,
        errorCode: 'INVALID_METRICS',
        errorMessage: 'Métriques système incomplètes.',
      };
    }
    return { ok: true, data: json.metrics, model: 'node:os' };
  } catch (err) {
    return {
      ok: false,
      errorCode: 'NETWORK_ERROR',
      errorMessage:
        err instanceof Error ? err.message : 'Erreur lecture métriques Kodo.',
    };
  } finally {
    window.clearTimeout(timer);
  }
}
