import React from 'react';
import { ROADMAP_PHASES } from '../data/initialState';

export const InspectionView: React.FC = () => {
  return (
    <div className="space-y-8">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
          Rapport d’inspection Phase 0 — Dépôt MAIA
        </h1>
        <p className="text-sm text-slate-600 max-w-3xl leading-relaxed">
          Synthèse structurée conforme aux consignes de <span className="font-mono text-slate-800">Message_Claude.txt</span> et à la section 14.1 de <span className="font-mono text-slate-800">CLAUDE.md</span>.
        </p>
      </div>

      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
          <h2 className="text-base font-semibold text-slate-900">
            1. État initial du dépôt GitHub importé
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            À l’importation de <span className="font-mono text-slate-800">nzuenzuekjjosueexo-svg/MAIA</span>, le dépôt contenait uniquement deux fichiers documentaires sans code Python ni configuration d’exécution :
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                  <th className="py-2 pr-4">Fichier</th>
                  <th className="py-2 pr-4 text-right">Volume</th>
                  <th className="py-2">Rôle constaté</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                <tr>
                  <td className="py-2 pr-4 font-mono text-xs text-slate-900">CLAUDE.md</td>
                  <td className="py-2 pr-4 text-right font-mono tabular-nums text-xs text-slate-600">
                    1 748 lignes
                  </td>
                  <td className="py-2 text-xs text-slate-600">
                    Spécification architecturale, contrats, sécurité, Skills, Plugins et feuille de route.
                  </td>
                </tr>
                <tr>
                  <td className="py-2 pr-4 font-mono text-xs text-slate-900">Message_Claude.txt</td>
                  <td className="py-2 pr-4 text-right font-mono tabular-nums text-xs text-slate-600">
                    16 lignes
                  </td>
                  <td className="py-2 text-xs text-slate-600">
                    Protocole d’inspection initiale Phase 0 en lecture seule.
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="text-xs text-slate-500 leading-relaxed">
            L’application Web démarre sur le port 3000 tandis que le cœur logique Python réel (<span className="font-mono text-slate-800">maia_core/</span> : contrats, permissions, journal atomique, registre, recherche avancée, Kura, Kaji et CLI) est prêt et vérifié via <span className="font-mono text-slate-800">python -m unittest discover -s tests -v</span>.
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
          <h2 className="text-base font-semibold text-slate-900">
            2. Contraintes matérielles cible (Section 2.1)
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            Spécifications communiquées pour le poste de développement Windows cible :
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <tbody className="divide-y divide-slate-100">
                <tr>
                  <td className="py-2 pr-4 text-slate-500 text-xs">Processeur</td>
                  <td className="py-2 font-mono text-xs text-slate-900">Intel Core i5-8350U</td>
                </tr>
                <tr>
                  <td className="py-2 pr-4 text-slate-500 text-xs">Circuit graphique</td>
                  <td className="py-2 font-mono text-xs text-slate-900">Intel UHD Graphics 630</td>
                </tr>
                <tr>
                  <td className="py-2 pr-4 text-slate-500 text-xs">Mémoire vive</td>
                  <td className="py-2 font-mono text-xs text-slate-900">16 Go RAM (Single channel)</td>
                </tr>
                <tr>
                  <td className="py-2 pr-4 text-slate-500 text-xs">GPU dédié</td>
                  <td className="py-2 font-mono text-xs text-slate-900">Aucun</td>
                </tr>
                <tr>
                  <td className="py-2 pr-4 text-slate-500 text-xs">Conséquence IA (Phase 4)</td>
                  <td className="py-2 text-xs text-slate-700">
                    Privilégier des modèles quantifiés 3–4B testés localement ; éviter les architectures 7–8B non mesurées.
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
        <h2 className="text-base font-semibold text-slate-900">
          3. Décisions non résolues & risques identifiés
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 text-sm">
          <div className="space-y-1">
            <h3 className="font-semibold text-slate-900">Interface cible (Section 11.1)</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Choix ouvert entre une CLI Python pure (bibliothèque standard / Rich) ou une TUI (Textual) pour la version locale Windows.
            </p>
          </div>
          <div className="space-y-1">
            <h3 className="font-semibold text-slate-900">Persistance atomique (Sections 9 & 10)</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Arbitrage requis entre SQLite (mode WAL résistant aux coupures électriques) et fichiers JSON écrits de manière atomique via fichier temporaire.
            </p>
          </div>
          <div className="space-y-1">
            <h3 className="font-semibold text-slate-900">Isolation des Plugins (Section 6.6)</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              L’exécution dans le même processus Python n’isole pas les extensions. Prévoir des sous-processus dédiés avant d’autoriser tout Plugin tiers.
            </p>
          </div>
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-slate-900">
          4. Feuille de route progressive (Section 20)
        </h2>
        <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-200">
          {ROADMAP_PHASES.map((item) => (
            <div key={item.phase} className="p-4 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-semibold text-slate-900">
                    {item.phase}
                  </span>
                  <span className="text-slate-400" aria-hidden="true">
                    ·
                  </span>
                  <span className="font-semibold text-sm text-slate-900">{item.title}</span>
                </div>
                <span className="text-xs font-medium text-slate-600">{item.status}</span>
              </div>
              <p className="text-xs text-slate-600">{item.objective}</p>
              <ul className="list-disc pl-5 space-y-0.5 text-xs text-slate-700">
                {item.items.map((bullet) => (
                  <li key={bullet}>{bullet}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
