import {
  AuditEntry,
  CalendarEvent,
  PendingConfirmation,
} from '../types/maia';
import { normalizeText } from './advancedSearch';

interface RunKoyomiInput {
  action: 'list' | 'add' | 'delete';
  events: CalendarEvent[];
  title?: string;
  dateIso?: string;
  time?: string;
}

export interface RunKoyomiOutput {
  events: CalendarEvent[];
  addedEvent?: CalendarEvent;
  pendingConfirmation?: PendingConfirmation;
  summary: string;
  auditEntry: AuditEntry;
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function tomorrowIso(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return d.toISOString().slice(0, 10);
}

export function parseFrenchCalendarInput(query: string): {
  action: 'list' | 'add' | 'delete';
  title: string;
  dateIso: string;
  time: string;
} {
  const norm = normalizeText(query).trim();
  const isDelete =
    norm.includes('supprimer') ||
    norm.includes('retirer') ||
    norm.includes('annuler') ||
    norm.includes('effacer');
  const isAdd =
    norm.includes('ajouter') ||
    norm.includes('ajoute') ||
    norm.includes('planifier') ||
    norm.includes('planifie') ||
    norm.includes('creer') ||
    norm.includes('nouveau rappel') ||
    norm.includes('note un rappel');

  let dateIso = todayIso();
  if (norm.includes('demain')) {
    dateIso = tomorrowIso();
  }
  const isoMatch = query.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  if (isoMatch) {
    dateIso = isoMatch[1];
  }

  let time = '09:00';
  const timeMatch = query.match(/\b(\d{1,2})\s*[h:]\s*(\d{2})?\b/i);
  if (timeMatch) {
    const hh = timeMatch[1].padStart(2, '0');
    const mm = (timeMatch[2] ?? '00').padStart(2, '0');
    time = `${hh}:${mm}`;
  }

  const cleanedTitle = query
    .replace(/\b(koyomi|ajouter|ajoute|planifier|planifie|supprimer|retirer|effacer|annuler|un|le|la|mon|ma|rappel|evenement|événement|rendez-vous|agenda|calendrier|demain|aujourd'hui|pour|de|à)\b/gi, ' ')
    .replace(/\b\d{1,2}\s*[h:]\s*\d{0,2}\b/gi, ' ')
    .replace(/\b\d{4}-\d{2}-\d{2}\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (isDelete) {
    return { action: 'delete', title: cleanedTitle || query.trim(), dateIso, time };
  }
  if (isAdd) {
    return {
      action: 'add',
      title: cleanedTitle || 'Rappel MAIA',
      dateIso,
      time,
    };
  }
  return { action: 'list', title: '', dateIso, time };
}

export function runKoyomiAction({
  action,
  events,
  title,
  dateIso,
  time,
}: RunKoyomiInput): RunKoyomiOutput {
  const timestamp = new Date().toISOString();

  if (action === 'add') {
    const cleanTitle = (title ?? '').trim() || 'Rappel MAIA';
    const cleanDate = (dateIso ?? '').trim() || todayIso();
    const cleanTime = (time ?? '').trim() || '09:00';

    const newEvent: CalendarEvent = {
      id: `evt-${Math.random().toString(36).slice(2, 8)}`,
      title: cleanTitle,
      dateIso: cleanDate,
      time: cleanTime,
      category: 'Rappel',
    };

    const nextEvents = [...events, newEvent].sort((a, b) =>
      `${a.dateIso} ${a.time}`.localeCompare(`${b.dateIso} ${b.time}`),
    );

    return {
      events: nextEvents,
      addedEvent: newEvent,
      summary: `Koyomi (暦) a ajouté « ${cleanTitle} » à votre agenda local pour le ${cleanDate} à ${cleanTime}.`,
      auditEntry: {
        id: `audit-${Math.random().toString(36).slice(2, 8)}`,
        timestamp,
        component: 'Koyomi',
        operation: 'Ajout d’un rappel local',
        resource: cleanTitle,
        outcome: 'Succès',
        confirmationRequired: false,
        detail: `Planifié le ${cleanDate} à ${cleanTime}.`,
      },
    };
  }

  if (action === 'delete') {
    const needle = normalizeText(title ?? '');
    const target = events.find(
      (e) =>
        (needle && normalizeText(e.title).includes(needle)) ||
        (needle && normalizeText(e.id) === needle),
    );

    if (!target) {
      return {
        events,
        summary:
          'Koyomi n’a trouvé aucun rappel correspondant à supprimer. Précisez le titre exact du rappel.',
        auditEntry: {
          id: `audit-${Math.random().toString(36).slice(2, 8)}`,
          timestamp,
          component: 'Koyomi',
          operation: 'Suppression de rappel',
          resource: title || '(non précisé)',
          outcome: 'Refusé',
          confirmationRequired: false,
          detail: 'Aucun événement correspondant dans l’agenda local.',
        },
      };
    }

    return {
      events,
      pendingConfirmation: {
        id: `conf-${Math.random().toString(36).slice(2, 8)}`,
        actionType: 'delete_event',
        eventId: target.id,
        fileName: target.title,
        sourceFolder: 'Agenda Koyomi',
        targetFolder: 'Suppression',
        reason: `Supprimer le rappel « ${target.title} » prévu le ${target.dateIso} à ${target.time} ?`,
        agentId: 'agent.koyomi',
        skillId: 'agent.koyomi.calendar',
      },
      summary: `Koyomi a localisé « ${target.title} » (${target.dateIso} à ${target.time}). Confirmez-vous sa suppression ?`,
      auditEntry: {
        id: `audit-${Math.random().toString(36).slice(2, 8)}`,
        timestamp,
        component: 'Koyomi',
        operation: 'Demande de suppression de rappel',
        resource: target.title,
        outcome: 'En attente',
        confirmationRequired: true,
        detail: 'En attente de validation explicite de l’utilisateur.',
      },
    };
  }

  const ordered = [...events].sort((a, b) =>
    `${a.dateIso} ${a.time}`.localeCompare(`${b.dateIso} ${b.time}`),
  );

  return {
    events: ordered,
    summary:
      ordered.length > 0
        ? `Koyomi (暦) a consulté votre agenda local : ${ordered.length} événement(s) planifié(s).`
        : 'Koyomi (暦) a consulté votre agenda local : aucun événement enregistré pour le moment.',
    auditEntry: {
      id: `audit-${Math.random().toString(36).slice(2, 8)}`,
      timestamp,
      component: 'Koyomi',
      operation: 'Consultation de l’agenda local',
      resource: `${ordered.length} événement(s)`,
      outcome: 'Succès',
      confirmationRequired: false,
      detail: 'Lecture locale sans accès réseau.',
    },
  };
}
