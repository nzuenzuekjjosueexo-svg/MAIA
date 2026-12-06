"""Agent Koyomi (暦) — Calendrier et rappels locaux avec stockage atomique (Phase 6)."""

from __future__ import annotations

import json
import os
import tempfile
import uuid
from datetime import date
from pathlib import Path
from typing import Any

from .contracts import AgentMission, AgentResult, AuditOutcome, ExecutionStatus
from .journal import OperationJournal


class KoyomiAgent:
    """Gère les événements et rappels locaux sans accès externe."""

    agent_id = "agent.koyomi"

    def __init__(self, storage_path: Path, journal: OperationJournal) -> None:
        self.storage_path = storage_path
        self.journal = journal
        self._events: list[dict[str, Any]] = self._load()

    def _load(self) -> list[dict[str, Any]]:
        if not self.storage_path.exists():
            return []
        try:
            data = json.loads(self.storage_path.read_text(encoding="utf-8"))
            if isinstance(data, list):
                return data
        except (OSError, json.JSONDecodeError):
            pass
        return []

    def _save_atomic(self) -> None:
        self.storage_path.parent.mkdir(parents=True, exist_ok=True)
        payload = json.dumps(self._events, ensure_ascii=False, indent=2)
        fd, tmp_name = tempfile.mkstemp(
            prefix=".koyomi-",
            suffix=".tmp",
            dir=str(self.storage_path.parent),
        )
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as fh:
                fh.write(payload)
                fh.flush()
                os.fsync(fh.fileno())
            os.replace(tmp_name, self.storage_path)
        except Exception:
            if os.path.exists(tmp_name):
                os.unlink(tmp_name)
            raise

    def execute(self, mission: AgentMission) -> AgentResult:
        if mission.agent_id != self.agent_id:
            return AgentResult(
                mission_id=mission.mission_id,
                agent_id=self.agent_id,
                status=ExecutionStatus.DENIED,
                message="Identifiant d'Agent invalide pour Koyomi.",
            )

        if mission.action == "list_events":
            ordered = sorted(self._events, key=lambda e: (e.get("date_iso", ""), e.get("time", "")))
            self.journal.log(
                component="Koyomi",
                operation="Consultation de l'agenda local",
                resource=f"{len(ordered)} événement(s)",
                outcome=AuditOutcome.SUCCESS,
                detail="Lecture des rappels enregistrés.",
                confirmation_required=False,
            )
            return AgentResult(
                mission_id=mission.mission_id,
                agent_id=self.agent_id,
                status=ExecutionStatus.SUCCESS,
                message=f"Koyomi a trouvé {len(ordered)} événement(s) dans votre agenda local.",
                data={"events": ordered},
            )

        if mission.action == "add_event":
            title = str(mission.parameters.get("title", "")).strip()
            if not title:
                return AgentResult(
                    mission_id=mission.mission_id,
                    agent_id=self.agent_id,
                    status=ExecutionStatus.ERROR,
                    message="Titre de l'événement ou du rappel manquant.",
                )
            date_iso = str(mission.parameters.get("date_iso") or date.today().isoformat()).strip()
            time_str = str(mission.parameters.get("time") or "09:00").strip()
            category = str(mission.parameters.get("category") or "Rappel").strip()

            event = {
                "id": f"evt-{uuid.uuid4().hex[:8]}",
                "title": title,
                "date_iso": date_iso,
                "time": time_str,
                "category": category,
            }
            self._events.append(event)
            self._save_atomic()

            self.journal.log(
                component="Koyomi",
                operation="Ajout d'un événement local",
                resource=title,
                outcome=AuditOutcome.SUCCESS,
                detail=f"Planifié le {date_iso} à {time_str}.",
                confirmation_required=False,
            )
            return AgentResult(
                mission_id=mission.mission_id,
                agent_id=self.agent_id,
                status=ExecutionStatus.SUCCESS,
                message=f"Événement « {title} » enregistré pour le {date_iso} à {time_str}.",
                data={"event": event, "events": list(self._events)},
            )

        if mission.action == "delete_event":
            target_id = str(mission.parameters.get("event_id", "")).strip()
            target_title = str(mission.parameters.get("title", "")).strip().lower()
            match = next(
                (
                    e
                    for e in self._events
                    if (target_id and e["id"] == target_id)
                    or (target_title and target_title in e["title"].lower())
                ),
                None,
            )
            if not match:
                return AgentResult(
                    mission_id=mission.mission_id,
                    agent_id=self.agent_id,
                    status=ExecutionStatus.ERROR,
                    message="Aucun événement correspondant trouvé dans l'agenda.",
                )
            if not mission.confirmed:
                self.journal.log(
                    component="Koyomi",
                    operation="Demande de suppression d'événement",
                    resource=match["title"],
                    outcome=AuditOutcome.PENDING,
                    detail="En attente de confirmation utilisateur.",
                    confirmation_required=True,
                )
                return AgentResult(
                    mission_id=mission.mission_id,
                    agent_id=self.agent_id,
                    status=ExecutionStatus.PENDING_CONFIRMATION,
                    message=f"Confirmez-vous la suppression de « {match['title']} » ?",
                    data={"event": match},
                )

            self._events = [e for e in self._events if e["id"] != match["id"]]
            self._save_atomic()
            self.journal.log(
                component="Koyomi",
                operation="Suppression d'événement confirmée",
                resource=match["title"],
                outcome=AuditOutcome.SUCCESS,
                detail="Retiré de l'agenda local (confirmation utilisateur validée).",
                confirmation_required=True,
            )
            return AgentResult(
                mission_id=mission.mission_id,
                agent_id=self.agent_id,
                status=ExecutionStatus.SUCCESS,
                message=f"Événement « {match['title']} » supprimé de l'agenda.",
                data={"deleted": match, "events": list(self._events)},
            )

        return AgentResult(
            mission_id=mission.mission_id,
            agent_id=self.agent_id,
            status=ExecutionStatus.ERROR,
            message=f"Action non supportée par Koyomi : {mission.action}",
        )
