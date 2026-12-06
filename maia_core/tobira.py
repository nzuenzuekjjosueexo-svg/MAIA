"""Agent Tobira (扉) — Interaction contrôlée avec applications et vues sur liste blanche (Phase 6)."""

from __future__ import annotations

from .contracts import AgentMission, AgentResult, AuditOutcome, ExecutionStatus
from .journal import OperationJournal

WHITELISTED_APPS: dict[str, dict[str, str]] = {
    "dock": {"label": "Mode Dock MAIA", "category": "Interface"},
    "window": {"label": "Fenêtre complète MAIA", "category": "Interface"},
    "settings_files": {"label": "Explorateur Kura", "category": "Outil interne"},
    "settings_registry": {"label": "Registre & Permissions", "category": "Sécurité"},
    "settings_journal": {"label": "Journal d'audit", "category": "Traçabilité"},
    "settings_inspection": {"label": "Inspection Phase 0", "category": "Architecture"},
}


class TobiraAgent:
    """Ouvre uniquement des cibles figurant dans une liste blanche explicite (Section 8.3)."""

    agent_id = "agent.tobira"

    def __init__(self, journal: OperationJournal) -> None:
        self.journal = journal

    def execute(self, mission: AgentMission) -> AgentResult:
        if mission.agent_id != self.agent_id:
            return AgentResult(
                mission_id=mission.mission_id,
                agent_id=self.agent_id,
                status=ExecutionStatus.DENIED,
                message="Identifiant d'Agent invalide pour Tobira.",
            )

        if mission.action == "list_whitelisted":
            return AgentResult(
                mission_id=mission.mission_id,
                agent_id=self.agent_id,
                status=ExecutionStatus.SUCCESS,
                message=f"Tobira autorise {len(WHITELISTED_APPS)} cibles vérifiées.",
                data={"apps": WHITELISTED_APPS},
            )

        if mission.action == "open_whitelisted":
            target = str(mission.parameters.get("target", "")).strip()
            if target not in WHITELISTED_APPS:
                self.journal.log(
                    component="Tobira",
                    operation="Tentative d'ouverture hors liste blanche",
                    resource=target or "(vide)",
                    outcome=AuditOutcome.DENIED,
                    detail="Cible bloquée conformément à la Section 8.3 (aucune exécution arbitraire).",
                    confirmation_required=False,
                )
                return AgentResult(
                    mission_id=mission.mission_id,
                    agent_id=self.agent_id,
                    status=ExecutionStatus.DENIED,
                    message=f"Action refusée par Tobira : « {target or 'cible inconnue'} » ne figure pas dans la liste blanche.",
                )

            app_info = WHITELISTED_APPS[target]
            self.journal.log(
                component="Tobira",
                operation="Ouverture d'application autorisée",
                resource=app_info["label"],
                outcome=AuditOutcome.SUCCESS,
                detail=f"Cible liste blanche : {target} ({app_info['category']}).",
                confirmation_required=False,
            )
            return AgentResult(
                mission_id=mission.mission_id,
                agent_id=self.agent_id,
                status=ExecutionStatus.SUCCESS,
                message=f"Tobira a préparé l'ouverture sécurisée de « {app_info['label']} ».",
                data={"target": target, "app": app_info},
            )

        return AgentResult(
            mission_id=mission.mission_id,
            agent_id=self.agent_id,
            status=ExecutionStatus.ERROR,
            message=f"Action non supportée par Tobira : {mission.action}",
        )
