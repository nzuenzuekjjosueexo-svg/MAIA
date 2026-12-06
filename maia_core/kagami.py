"""Agent Kagami (鏡) — Audit, vérification et contrôle (Phase 6 de CLAUDE.md)."""

from __future__ import annotations

from typing import Any

from .contracts import (
    AgentMission,
    AgentResult,
    AuditOutcome,
    ExecutionStatus,
)
from .journal import OperationJournal
from .permissions import PermissionManager

RISKY_EXTENSIONS = {".py", ".bat", ".sh", ".ps1", ".cmd", ".exe", ".vbs"}


class KagamiAgent:
    """Vérifie le journal, les permissions et l'intégrité sans jamais contacter Kura directement."""

    agent_id = "agent.kagami"

    def __init__(self, permissions: PermissionManager, journal: OperationJournal) -> None:
        self.permissions = permissions
        self.journal = journal

    def execute(self, mission: AgentMission) -> AgentResult:
        if mission.agent_id != self.agent_id:
            return AgentResult(
                mission_id=mission.mission_id,
                agent_id=self.agent_id,
                status=ExecutionStatus.DENIED,
                message="Identifiant d'Agent invalide pour Kagami.",
            )

        if mission.action not in ("audit_security", "audit_journal"):
            return AgentResult(
                mission_id=mission.mission_id,
                agent_id=self.agent_id,
                status=ExecutionStatus.ERROR,
                message=f"Action non supportée par Kagami : {mission.action}",
            )

        files_snapshot: list[dict[str, Any]] = list(mission.parameters.get("files", []))
        duplicate_groups: int = int(mission.parameters.get("duplicate_groups", 0))

        findings: list[dict[str, str]] = []

        if not self.permissions.allowed_roots:
            findings.append(
                {
                    "severity": "attention",
                    "category": "Permissions",
                    "title": "Aucun dossier autorisé",
                    "detail": "Le périmètre de Kura est vide.",
                }
            )
        else:
            findings.append(
                {
                    "severity": "info",
                    "category": "Permissions",
                    "title": f"{len(self.permissions.allowed_roots)} dossier(s) autorisé(s)",
                    "detail": "Confinement strict actif sur les racines déclarées.",
                }
            )

        risky_files = [
            f for f in files_snapshot
            if str(f.get("extension", "")).lower() in RISKY_EXTENSIONS
        ]
        if risky_files:
            names = ", ".join(str(f.get("name", "?")) for f in risky_files[:4])
            findings.append(
                {
                    "severity": "attention",
                    "category": "Fichiers",
                    "title": f"{len(risky_files)} script(s) exécutable(s) hors quarantaine",
                    "detail": f"Vérifiez leur provenance : {names}",
                }
            )

        if duplicate_groups > 0:
            findings.append(
                {
                    "severity": "attention",
                    "category": "Fichiers",
                    "title": f"{duplicate_groups} groupe(s) de doublons détecté(s)",
                    "detail": "Nettoyage réversible envisageable après validation.",
                }
            )

        records = self.journal.records
        denied_count = sum(1 for r in records if r.outcome == AuditOutcome.DENIED)
        if denied_count > 0:
            findings.append(
                {
                    "severity": "attention",
                    "category": "Journal",
                    "title": f"{denied_count} opération(s) refusée(s) dans le journal",
                    "detail": "Des tentatives hors périmètre ou non confirmées ont été bloquées.",
                }
            )
        else:
            findings.append(
                {
                    "severity": "info",
                    "category": "Journal",
                    "title": f"{len(records)} entrée(s) journalisée(s)",
                    "detail": "Aucune violation enregistrée.",
                }
            )

        attention_count = sum(1 for f in findings if f["severity"] != "info")
        score_label = "Vigilance requise" if attention_count > 0 else "Conforme"

        self.journal.log(
            component="Kagami",
            operation=f"Audit ({score_label})",
            resource=f"{len(files_snapshot)} fichiers · {len(records)} journaux",
            outcome=AuditOutcome.SUCCESS,
            detail=f"{len(findings)} point(s) vérifié(s) sans modification sur disque.",
            confirmation_required=False,
        )

        return AgentResult(
            mission_id=mission.mission_id,
            agent_id=self.agent_id,
            status=ExecutionStatus.SUCCESS,
            message=(
                f"Audit Kagami terminé ({score_label}) : "
                f"{len(files_snapshot)} fichier(s) inspecté(s), {attention_count} point(s) d'attention."
            ),
            data={
                "score_label": score_label,
                "findings": findings,
                "checked_files": len(files_snapshot),
                "checked_logs": len(records),
            },
        )
