"""Agent Kodo (鼓) — Informations et métriques système en lecture seule (Phase 6)."""

from __future__ import annotations

import os
import platform
import shutil
import sys
from pathlib import Path

from .contracts import AgentMission, AgentResult, AuditOutcome, ExecutionStatus
from .journal import OperationJournal


class KodoAgent:
    """Fournit des métriques système en lecture seule sans jamais exécuter de commande shell."""

    agent_id = "agent.kodo"

    def __init__(self, journal: OperationJournal, workspace_root: Path | None = None) -> None:
        self.journal = journal
        self.workspace_root = workspace_root or Path.cwd()

    def execute(self, mission: AgentMission) -> AgentResult:
        if mission.agent_id != self.agent_id:
            return AgentResult(
                mission_id=mission.mission_id,
                agent_id=self.agent_id,
                status=ExecutionStatus.DENIED,
                message="Identifiant d'Agent invalide pour Kodo.",
            )

        if mission.action != "system_metrics":
            return AgentResult(
                mission_id=mission.mission_id,
                agent_id=self.agent_id,
                status=ExecutionStatus.ERROR,
                message=f"Action non supportée par Kodo : {mission.action}",
            )

        disk = shutil.disk_usage(self.workspace_root)
        metrics = {
            "os": f"{platform.system()} {platform.release()}",
            "architecture": platform.machine(),
            "python_version": sys.version.split()[0],
            "cpu_count": os.cpu_count() or 1,
            "disk_total_gb": round(disk.total / (1024 ** 3), 2),
            "disk_free_gb": round(disk.free / (1024 ** 3), 2),
        }

        self.journal.log(
            component="Kodo",
            operation="Lecture des métriques système",
            resource=metrics["os"],
            outcome=AuditOutcome.SUCCESS,
            detail=f"{metrics['cpu_count']} cœurs, {metrics['disk_free_gb']} Go libres (lecture seule).",
            confirmation_required=False,
        )

        return AgentResult(
            mission_id=mission.mission_id,
            agent_id=self.agent_id,
            status=ExecutionStatus.SUCCESS,
            message=(
                f"Kodo : {metrics['os']} ({metrics['architecture']}), "
                f"{metrics['cpu_count']} cœurs logiques, "
                f"{metrics['disk_free_gb']} Go disponibles sur {metrics['disk_total_gb']} Go."
            ),
            data=metrics,
        )
