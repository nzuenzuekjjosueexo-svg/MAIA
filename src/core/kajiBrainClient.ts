import {
  ChatMessage,
  KajiBrainPlan,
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

async function postJson<T>(url: string, body: unknown, timeoutMs = 15000): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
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
    const resp = await postJson<{ plan: KajiBrainPlan; model: string }>(
      '/api/kaji/understand',
      {
        query,
        history: recentHistory,
        allowedFolders: policy.allowedFolders,
        availableFiles: allowedCatalog,
        enabledSkills,
      },
    );
    return { ok: true, data: resp.plan, model: resp.model };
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
    const resp = await postJson<{ reply: string; model: string }>(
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
    return { ok: true, data: resp.reply, model: resp.model };
  } catch (err) {
    const errorCode =
      (err as { errorCode?: string })?.errorCode ?? 'NETWORK_ERROR';
    const errorMessage =
      err instanceof Error ? err.message : 'Synthèse IA indisponible.';
    return { ok: false, errorCode, errorMessage };
  }
}
