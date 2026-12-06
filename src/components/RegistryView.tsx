import React, { useState } from 'react';
import { Check, FolderPlus, Lock, Plus, Shield, Wrench } from 'lucide-react';
import {
  AgentContract,
  SecurityPolicy,
  SkillContract,
} from '../types/maia';

interface RegistryViewProps {
  agents: AgentContract[];
  skills: SkillContract[];
  policy: SecurityPolicy;
  allKnownFolders: string[];
  onToggleSkill: (skillId: string) => void;
  onToggleFolderPermission: (folder: string) => void;
  onAddCustomFolder: (folderPath: string) => void;
  onPickLocalFolder: () => void;
  onTogglePolicyFlag: (
    flag: 'requireConfirmationForQuarantine' | 'requireConfirmationForRestore',
  ) => void;
}

export const RegistryView: React.FC<RegistryViewProps> = ({
  agents,
  skills,
  policy,
  allKnownFolders,
  onToggleSkill,
  onToggleFolderPermission,
  onAddCustomFolder,
  onPickLocalFolder,
  onTogglePolicyFlag,
}) => {
  const [customPath, setCustomPath] = useState('');

  const handleAddPath = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customPath.trim()) return;
    onAddCustomFolder(customPath.trim());
    setCustomPath('');
  };

  return (
    <div className="space-y-8">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
          Registre central, Skills natifs et Permissions
        </h1>
        <p className="text-sm text-slate-600 max-w-3xl leading-relaxed">
          Un Agent inscrit au registre n’est pas autorisé par défaut (Section 4.4) : le système de permissions et l’activation des Skills déterminent les actions réellement exécutables.
        </p>
      </div>

      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <Shield className="w-4 h-4 text-slate-600" />
          <h2 className="text-base font-semibold text-slate-900">
            Chemins autorisés pour Kura et politique de sécurité (Section 8)
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900">
                Dossiers accessibles par Kura
              </h3>
              <button
                type="button"
                onClick={onPickLocalFolder}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <FolderPlus className="w-3.5 h-3.5" />
                <span>Dossier de mon PC</span>
              </button>
            </div>

            <p className="text-xs text-slate-600">
              Ajoutez un dossier réel depuis votre ordinateur ou déclarez un chemin autorisé pour Kura. Vous pouvez bloquer ou réautoriser chaque dossier à tout moment.
            </p>

            <form onSubmit={handleAddPath} className="flex items-center gap-2">
              <input
                type="text"
                value={customPath}
                onChange={(e) => setCustomPath(e.target.value)}
                placeholder="Ex. /MesProjets ou C:\Users\Moi\Documents"
                className="flex-1 min-w-0 px-3 py-1.5 text-xs font-mono bg-slate-50 border border-slate-200 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Ajouter</span>
              </button>
            </form>

            <div className="divide-y divide-slate-100 max-h-60 overflow-y-auto">
              {allKnownFolders.map((folder) => {
                const enabled = policy.allowedFolders.includes(folder);
                return (
                  <div
                    key={folder}
                    className="py-2.5 flex items-center justify-between gap-3 text-sm"
                  >
                    <span className="font-mono text-xs text-slate-800 truncate">
                      {folder}
                    </span>
                    <button
                      type="button"
                      onClick={() => onToggleFolderPermission(folder)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        enabled
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          : 'bg-slate-100 text-slate-600 border-slate-200'
                      }`}
                    >
                      {enabled ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span>Autorisé</span>
                        </>
                      ) : (
                        <>
                          <Lock className="w-3.5 h-3.5" />
                          <span>Bloqué</span>
                        </>
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">
              Garde-fous d’exécution et extensions
            </h3>
            <div className="divide-y divide-slate-100 text-sm">
              <div className="py-2.5 flex items-center justify-between gap-3">
                <div>
                  <div className="font-medium text-slate-900">
                    Confirmation avant quarantaine
                  </div>
                  <div className="text-xs text-slate-500">Section 8.4 — Actions sensibles</div>
                </div>
                <button
                  type="button"
                  onClick={() => onTogglePolicyFlag('requireConfirmationForQuarantine')}
                  className={`px-3 py-1 text-xs font-medium rounded border whitespace-nowrap shrink-0 cursor-pointer ${
                    policy.requireConfirmationForQuarantine
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-300'
                  }`}
                >
                  {policy.requireConfirmationForQuarantine ? 'Exigée' : 'Assouplie'}
                </button>
              </div>

              <div className="py-2.5 flex items-center justify-between gap-3">
                <div>
                  <div className="font-medium text-slate-900">
                    Confirmation avant restauration
                  </div>
                  <div className="text-xs text-slate-500">Section 8.4 — Sortie de quarantaine</div>
                </div>
                <button
                  type="button"
                  onClick={() => onTogglePolicyFlag('requireConfirmationForRestore')}
                  className={`px-3 py-1 text-xs font-medium rounded border whitespace-nowrap shrink-0 cursor-pointer ${
                    policy.requireConfirmationForRestore
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-300'
                  }`}
                >
                  {policy.requireConfirmationForRestore ? 'Exigée' : 'Assouplie'}
                </button>
              </div>

              <div className="py-2.5 flex items-center justify-between gap-3">
                <div>
                  <div className="font-medium text-slate-900">
                    Plugins externes non vérifiés
                  </div>
                  <div className="text-xs text-slate-500">Section 6.6 — Interdit par défaut</div>
                </div>
                <span className="text-xs font-medium text-red-700">Verrouillé</span>
              </div>

              <div className="py-2.5 flex items-center justify-between gap-3">
                <div>
                  <div className="font-medium text-slate-900">
                    Exécution shell=True / scripts tiers
                  </div>
                  <div className="text-xs text-slate-500">Section 8.3 — Strictement interdit</div>
                </div>
                <span className="text-xs font-medium text-red-700">Verrouillé</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-900">
            Registre central des Agents ({agents.length})
          </h2>
          <span className="text-xs text-slate-500">
            Communication inter-agents directe interdite · Flux via Kaji uniquement
          </span>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                <th className="py-2.5 px-4">Agent</th>
                <th className="py-2.5 px-3">Identifiant technique</th>
                <th className="py-2.5 px-3">Rôle et périmètre</th>
                <th className="py-2.5 px-3">Permissions requises</th>
                <th className="py-2.5 px-4 text-right">Statut</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {agents.map((agent) => (
                <tr key={agent.id} className="align-top hover:bg-slate-50/60">
                  <td className="py-3 px-4 whitespace-nowrap">
                    <div className="font-semibold text-slate-900">
                      {agent.displayName}{' '}
                      <span className="text-slate-400 font-normal">({agent.japaneseName})</span>
                    </div>
                    <div className="text-xs text-slate-500 font-mono">
                      {agent.provenance} · {agent.version}
                    </div>
                  </td>
                  <td className="py-3 px-3 font-mono text-xs text-slate-600 whitespace-nowrap">
                    {agent.id}
                  </td>
                  <td className="py-3 px-3 text-slate-700 max-w-md">
                    <div className="font-medium text-slate-900">{agent.role}</div>
                    <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                      {agent.description}
                    </p>
                  </td>
                  <td className="py-3 px-3 font-mono text-xs text-slate-600">
                    {agent.requiredPermissions.join(', ')}
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap text-xs font-medium">
                    {agent.status === 'active' ? (
                      <span className="text-emerald-700">Actif</span>
                    ) : (
                      <span className="text-slate-500">Planifié</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <Wrench className="w-4 h-4 text-slate-600" />
          <h2 className="text-base font-semibold text-slate-900">
            Gestionnaire de Skills natifs — Niveau 1 (Instructions)
          </h2>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-200">
          {skills.map((skill) => (
            <div
              key={skill.id}
              className="p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-4"
            >
              <div className="space-y-1.5 flex-1 min-w-0">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="font-semibold text-sm text-slate-900">{skill.name}</span>
                  <span className="text-slate-400" aria-hidden="true">
                    ·
                  </span>
                  <span className="font-mono text-xs text-slate-500">{skill.id}</span>
                  <span className="text-slate-400" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-xs text-slate-600">
                    {skill.origin} · v{skill.version}
                  </span>
                </div>
                <p className="text-sm text-slate-600 leading-relaxed">{skill.description}</p>
                <div className="text-xs text-slate-500 font-mono">
                  Agents compatibles : {skill.compatibleAgents.join(', ')} · Permissions :{' '}
                  {skill.requiredPermissions.join(', ')}
                </div>
              </div>

              <button
                type="button"
                onClick={() => onToggleSkill(skill.id)}
                className={`px-3.5 py-2 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  skill.enabled
                    ? 'bg-slate-900 text-white border-slate-900 hover:bg-slate-800'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                {skill.enabled ? 'Activé' : 'Désactivé'}
              </button>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
