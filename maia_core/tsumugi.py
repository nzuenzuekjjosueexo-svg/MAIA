"""Agent Tsumugi (紡) — Assistance au développement & analyse statique de code (Phase 6)."""

from __future__ import annotations

import re
from pathlib import Path
from typing import Any

from .contracts import AgentMission, AgentResult, AuditOutcome, ExecutionStatus
from .journal import OperationJournal
from .permissions import PermissionManager

CODE_EXTENSIONS = {".py", ".ts", ".tsx", ".js", ".jsx", ".html", ".css", ".sh", ".bat"}

STATIC_RULES: list[tuple[str, str, str]] = [
    (r"\bshell\s*=\s*True\b", "critique", "Usage de shell=True détecté (risque d'injection de commande)"),
    (r"\beval\s*\(", "attention", "Appel eval() détecté (évaluation dynamique risquée)"),
    (r"\bexec\s*\(", "attention", "Appel exec() détecté (exécution dynamique risquée)"),
    (r"innerHTML\s*=|dangerouslySetInnerHTML", "attention", "Injection HTML directe détectée"),
    (r"\b(TODO|FIXME)\b", "info", "Marqueur TODO/FIXME à traiter"),
]


class TsumugiAgent:
    """Analyse statiquement les fichiers de code transmis par Kaji sans jamais exécuter de code."""

    agent_id = "agent.tsumugi"

    def __init__(self, permissions: PermissionManager, journal: OperationJournal) -> None:
        self.permissions = permissions
        self.journal = journal

    def execute(self, mission: AgentMission) -> AgentResult:
        if mission.agent_id != self.agent_id:
            return AgentResult(
                mission_id=mission.mission_id,
                agent_id=self.agent_id,
                status=ExecutionStatus.DENIED,
                message="Identifiant d'Agent invalide pour Tsumugi.",
            )

        if mission.action != "analyze_code":
            return AgentResult(
                mission_id=mission.mission_id,
                agent_id=self.agent_id,
                status=ExecutionStatus.ERROR,
                message=f"Action non supportée par Tsumugi : {mission.action}",
            )

        raw_paths: list[str] = list(mission.parameters.get("paths", []))
        files_report: list[dict[str, Any]] = []
        alerts: list[dict[str, str]] = []
        total_lines = 0
        total_symbols = 0

        for raw in raw_paths:
            p = Path(raw)
            if p.suffix.lower() not in CODE_EXTENSIONS:
                continue
            try:
                self.permissions.validate_path(p)
                text = p.read_text(encoding="utf-8", errors="replace")
            except Exception:
                continue

            lines = text.splitlines()
            total_lines += len(lines)
            defs = re.findall(r"^\s*(?:async\s+)?(?:def|class|function)\s+([A-Za-z_][A-Za-z0-9_]*)", text, re.M)
            total_symbols += len(defs)

            file_alerts = 0
            for idx, line in enumerate(lines, start=1):
                for pattern, severity, label in STATIC_RULES:
                    if re.search(pattern, line):
                        file_alerts += 1
                        alerts.append(
                            {
                                "file": p.name,
                                "line": str(idx),
                                "severity": severity,
                                "message": label,
                            }
                        )

            files_report.append(
                {
                    "name": p.name,
                    "lines": len(lines),
                    "symbols": defs[:8],
                    "alerts_count": file_alerts,
                }
            )

        self.journal.log(
            component="Tsumugi",
            operation="Analyse statique de code",
            resource=f"{len(files_report)} fichier(s) code",
            outcome=AuditOutcome.SUCCESS,
            detail=f"{total_lines} lignes, {total_symbols} symboles, {len(alerts)} remarque(s).",
            confirmation_required=False,
        )

        return AgentResult(
            mission_id=mission.mission_id,
            agent_id=self.agent_id,
            status=ExecutionStatus.SUCCESS,
            message=(
                f"Tsumugi a analysé {len(files_report)} fichier(s) de code "
                f"({total_lines} lignes, {total_symbols} symbole(s), {len(alerts)} remarque(s))."
            ),
            data={
                "files": files_report,
                "total_lines": total_lines,
                "total_symbols": total_symbols,
                "alerts": alerts,
            },
        )
