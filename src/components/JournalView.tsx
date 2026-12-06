import React, { useState } from 'react';
import { Download, RotateCcw } from 'lucide-react';
import { AuditEntry, AuditOutcome } from '../types/maia';
import { formatIsoDate } from '../core/kajiEngine';

interface JournalViewProps {
  entries: AuditEntry[];
  onResetSandbox: () => void;
}

type FilterOutcome = 'ALL' | AuditOutcome;

export const JournalView: React.FC<JournalViewProps> = ({
  entries,
  onResetSandbox,
}) => {
  const [filter, setFilter] = useState<FilterOutcome>('ALL');

  const visibleEntries = entries.filter((e) =>
    filter === 'ALL' ? true : e.outcome === filter,
  );

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(entries, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `maia-journal-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Journal des opérations et traçabilité
          </h1>
          <p className="text-sm text-slate-600 max-w-2xl leading-relaxed">
            Enregistre les opérations importantes (composant, ressource, confirmation utilisateur et résultat) conformément aux sections 8.6 et 9.3, sans stocker de secrets.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportJson}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Exporter JSON</span>
          </button>
          <button
            type="button"
            onClick={onResetSandbox}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Réinitialiser le bac à sable</span>
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {(['ALL', 'Succès', 'En attente', 'Refusé', 'Annulé'] as const).map(
          (status) => (
            <button
              key={status}
              type="button"
              onClick={() => setFilter(status)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                filter === status
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {status === 'ALL' ? `Tout (${entries.length})` : status}
            </button>
          ),
        )}
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
        {visibleEntries.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            Aucune entrée de journal pour ce filtre.
          </div>
        ) : (
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                <th className="py-2.5 px-4">Horodatage</th>
                <th className="py-2.5 px-3">Composant</th>
                <th className="py-2.5 px-3">Opération</th>
                <th className="py-2.5 px-3">Ressource</th>
                <th className="py-2.5 px-3">Détail</th>
                <th className="py-2.5 px-4 text-right">Résultat</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visibleEntries.map((entry) => (
                <tr key={entry.id} className="align-top hover:bg-slate-50/60">
                  <td className="py-2.5 px-4 font-mono tabular-nums text-xs text-slate-500 whitespace-nowrap">
                    {formatIsoDate(entry.timestamp)}
                  </td>
                  <td className="py-2.5 px-3 font-medium text-slate-900 whitespace-nowrap">
                    {entry.component}
                  </td>
                  <td className="py-2.5 px-3 text-slate-800">{entry.operation}</td>
                  <td className="py-2.5 px-3 font-mono text-xs text-slate-600">
                    {entry.resource}
                  </td>
                  <td className="py-2.5 px-3 text-xs text-slate-600 max-w-xs">
                    {entry.detail}
                  </td>
                  <td className="py-2.5 px-4 text-right whitespace-nowrap text-xs font-medium">
                    {entry.outcome === 'Succès' ? (
                      <span className="text-emerald-700">Succès</span>
                    ) : entry.outcome === 'En attente' ? (
                      <span className="text-amber-700">En attente</span>
                    ) : entry.outcome === 'Refusé' ? (
                      <span className="text-red-700">Refusé</span>
                    ) : (
                      <span className="text-slate-500">Annulé</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};
