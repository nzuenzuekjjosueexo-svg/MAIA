"""Superviseur central Kaji — Routeur déterministe Phase 3 (Section 4 de CLAUDE.md)."""

from __future__ import annotations

import re
import uuid
from pathlib import Path

from .contracts import AgentMission, AgentResult, ExecutionStatus
from .journal import OperationJournal
from .kura import KuraAgent
from .permissions import PermissionManager
from .registry import AgentRegistry
from .search import normalize_text


class KajiSupervisor:
    """Coordonne les Agents sans jamais laisser les Agents communiquer entre eux."""

    def __init__(
        self,
        registry: AgentRegistry,
        permissions: PermissionManager,
        journal: OperationJournal,
        kura: KuraAgent,
    ) -> None:
        self.registry = registry
        self.permissions = permissions
        self.journal = journal
        self.kura = kura

    @staticmethod
    def _new_mission_id() -> str:
        return f"mission-{uuid.uuid4().hex[:8]}"

    def handle_request(
        self,
        user_text: str,
        confirmed: bool = False,
    ) -> AgentResult:
        trace = [
            f"Utilisateur -> Kaji : « {user_text.strip()} »",
            "Kaji : analyse d'intention déterministe",
        ]
        norm = normalize_text(user_text).strip()

        if not norm:
            return AgentResult(
                mission_id=self._new_mission_id(),
                agent_id="supervisor.kaji",
                status=ExecutionStatus.ERROR,
                message="Veuillez saisir une demande pour Kaji.",
                trace=trace,
            )

        if "registre" in norm or "agents" in norm:
            agents = self.registry.list_all()
            active = [a.display_name for a in agents if a.status == "active"]
            planned = [a.display_name for a in agents if a.status == "planned"]
            trace.append("Kaji : consultation du registre central")
            return AgentResult(
                mission_id=self._new_mission_id(),
                agent_id="supervisor.kaji",
                status=ExecutionStatus.SUCCESS,
                message=f"Actifs : {', '.join(active)}. Planifiés : {', '.join(planned)}.",
                data={"active": active, "planned": planned},
                trace=trace,
            )

        if not self.registry.is_active("agent.kura"):
            return AgentResult(
                mission_id=self._new_mission_id(),
                agent_id="supervisor.kaji",
                status=ExecutionStatus.DENIED,
                message="L'Agent Kura n'est pas actif dans le registre central.",
                trace=trace,
            )

        # Routage vers Kura
        mission_id = self._new_mission_id()

        if "doublon" in norm:
            trace.append("Kaji -> Kura : mission find_duplicates")
            res = self.kura.execute(
                AgentMission(mission_id=mission_id, agent_id="agent.kura", action="find_duplicates")
            )
            res.trace = trace + ["Kura -> Kaji : rapport des doublons reçu"]
            return res

        if "organiser" in norm or "ranger" in norm or "simuler" in norm:
            roots = self.permissions.allowed_roots
            if not roots:
                return AgentResult(
                    mission_id=mission_id,
                    agent_id="supervisor.kaji",
                    status=ExecutionStatus.DENIED,
                    message="Aucun dossier autorisé pour Kura.",
                    trace=trace,
                )
            trace.append("Kaji -> Kura : mission organize (simulation)")
            res = self.kura.execute(
                AgentMission(
                    mission_id=mission_id,
                    agent_id="agent.kura",
                    action="organize",
                    parameters={"root": str(roots[0])},
                    confirmed=confirmed,
                )
            )
            res.trace = trace + [f"Kura -> Kaji : {res.message}"]
            return res

        if "renommer" in norm:
            match = re.search(r"renomm(?:er|e)\s+([^\s]+)\s+(?:en|vers)\s+([^\s]+)", user_text, re.I)
            if not match:
                return AgentResult(
                    mission_id=mission_id,
                    agent_id="supervisor.kaji",
                    status=ExecutionStatus.ERROR,
                    message="Format attendu : Renommer <ancien_nom> en <nouveau_nom>",
                    trace=trace,
                )
            old_name, new_name = match.group(1), match.group(2)
            search_res = self.kura.execute(
                AgentMission(
                    mission_id=mission_id,
                    agent_id="agent.kura",
                    action="search",
                    parameters={"query": old_name},
                )
            )
            hits = search_res.data.get("hits", [])
            exact = next((h for h in hits if Path(h["path"]).name.lower() == old_name.lower()), None)
            if not exact:
                return AgentResult(
                    mission_id=mission_id,
                    agent_id="supervisor.kaji",
                    status=ExecutionStatus.ERROR,
                    message=f"Fichier introuvable dans les dossiers autorisés : {old_name}",
                    trace=trace,
                )
            trace.append(f"Kaji -> Kura : mission rename ({old_name} -> {new_name})")
            res = self.kura.execute(
                AgentMission(
                    mission_id=mission_id,
                    agent_id="agent.kura",
                    action="rename",
                    parameters={"source": exact["path"], "new_name": new_name},
                    confirmed=confirmed,
                )
            )
            res.trace = trace + [f"Kura -> Kaji : {res.message}"]
            return res

        if "tri" in norm:
            by = "name" if "nom" in norm else "size" if "taille" in norm else "date"
            trace.append(f"Kaji -> Kura : mission sort ({by})")
            res = self.kura.execute(
                AgentMission(
                    mission_id=mission_id,
                    agent_id="agent.kura",
                    action="sort",
                    parameters={"by": by},
                )
            )
            res.trace = trace + [f"Kura -> Kaji : {res.message}"]
            return res

        # Par défaut : recherche avancée via Kura
        trace.append("Kaji -> Kura : mission search (noms, orthographe proche et équivalents)")
        res = self.kura.execute(
            AgentMission(
                mission_id=mission_id,
                agent_id="agent.kura",
                action="search",
                parameters={"query": user_text},
            )
        )
        res.trace = trace + [f"Kura -> Kaji : {res.message}"]
        return res
