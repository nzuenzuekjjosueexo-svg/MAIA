"""Superviseur central Kaji — Routeur déterministe Phase 3 (Section 4 de CLAUDE.md)."""

from __future__ import annotations

import re
import uuid
from pathlib import Path

from .contracts import AgentMission, AgentResult, ExecutionStatus
from .journal import OperationJournal
from .kagami import KagamiAgent
from .kodo import KodoAgent
from .koyomi import KoyomiAgent
from .kura import KuraAgent
from .permissions import PermissionManager
from .registry import AgentRegistry
from .search import normalize_text
from .tobira import TobiraAgent
from .tsumugi import TsumugiAgent


class KajiSupervisor:
    """Coordonne les Agents sans jamais laisser les Agents communiquer entre eux."""

    def __init__(
        self,
        registry: AgentRegistry,
        permissions: PermissionManager,
        journal: OperationJournal,
        kura: KuraAgent,
        kagami: KagamiAgent | None = None,
        tsumugi: TsumugiAgent | None = None,
        koyomi: KoyomiAgent | None = None,
        kodo: KodoAgent | None = None,
        tobira: TobiraAgent | None = None,
    ) -> None:
        self.registry = registry
        self.permissions = permissions
        self.journal = journal
        self.kura = kura
        self.kagami = kagami or KagamiAgent(permissions=permissions, journal=journal)
        self.tsumugi = tsumugi or TsumugiAgent(permissions=permissions, journal=journal)
        default_calendar_path = (
            permissions.allowed_roots[0] / "_koyomi_agenda.json"
            if permissions.allowed_roots
            else Path("_koyomi_agenda.json")
        )
        self.koyomi = koyomi or KoyomiAgent(storage_path=default_calendar_path, journal=journal)
        self.kodo = kodo or KodoAgent(
            journal=journal,
            workspace_root=permissions.allowed_roots[0] if permissions.allowed_roots else None,
        )
        self.tobira = tobira or TobiraAgent(journal=journal)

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

        # Routage vers Kura / Kagami
        mission_id = self._new_mission_id()

        if any(kw in norm for kw in ("tsumugi", "analyser le code", "analyse de code", "audit code", "scripts")):
            if not self.registry.is_active("agent.tsumugi"):
                return AgentResult(
                    mission_id=mission_id,
                    agent_id="supervisor.kaji",
                    status=ExecutionStatus.DENIED,
                    message="L'Agent Tsumugi n'est pas actif dans le registre central.",
                    trace=trace,
                )
            trace.append("Kaji -> Kura : recherche des fichiers de code autorisés")
            sort_res = self.kura.execute(
                AgentMission(mission_id=f"{mission_id}-code", agent_id="agent.kura", action="sort", parameters={"by": "name"})
            )
            paths = list(sort_res.data.get("files", []))
            trace.append(f"Kura -> Kaji : {len(paths)} chemin(s) transmis")
            trace.append("Kaji -> Tsumugi : mission analyze_code (lecture statique uniquement)")
            code_res = self.tsumugi.execute(
                AgentMission(
                    mission_id=f"{mission_id}-tsumugi",
                    agent_id="agent.tsumugi",
                    action="analyze_code",
                    parameters={"paths": paths},
                )
            )
            code_res.trace = trace + [f"Tsumugi -> Kaji : {code_res.message}"]
            return code_res

        if any(kw in norm for kw in ("koyomi", "agenda", "calendrier", "rappel", "rendez-vous", "echeance")):
            if not self.registry.is_active("agent.koyomi"):
                return AgentResult(
                    mission_id=mission_id,
                    agent_id="supervisor.kaji",
                    status=ExecutionStatus.DENIED,
                    message="L'Agent Koyomi n'est pas actif dans le registre central.",
                    trace=trace,
                )
            add_match = re.search(r"(?:ajouter|planifier|creer|note)\s+(?:un\s+)?(?:rappel|evenement)\s+(?:pour\s+)?(.+)", user_text, re.I)
            if add_match:
                title = add_match.group(1).strip()
                trace.append(f"Kaji -> Koyomi : mission add_event (« {title} »)")
                k_res = self.koyomi.execute(
                    AgentMission(
                        mission_id=f"{mission_id}-koyomi",
                        agent_id="agent.koyomi",
                        action="add_event",
                        parameters={"title": title},
                    )
                )
                k_res.trace = trace + [f"Koyomi -> Kaji : {k_res.message}"]
                return k_res

            trace.append("Kaji -> Koyomi : mission list_events")
            k_res = self.koyomi.execute(
                AgentMission(
                    mission_id=f"{mission_id}-koyomi",
                    agent_id="agent.koyomi",
                    action="list_events",
                )
            )
            k_res.trace = trace + [f"Koyomi -> Kaji : {k_res.message}"]
            return k_res

        if any(kw in norm for kw in ("kodo", "metrique", "cpu", "ram", "memoire", "systeme", "disque")):
            if not self.registry.is_active("agent.kodo"):
                return AgentResult(
                    mission_id=mission_id,
                    agent_id="supervisor.kaji",
                    status=ExecutionStatus.DENIED,
                    message="L'Agent Kodo n'est pas actif dans le registre central.",
                    trace=trace,
                )
            trace.append("Kaji -> Kodo : mission system_metrics (lecture seule)")
            m_res = self.kodo.execute(
                AgentMission(
                    mission_id=f"{mission_id}-kodo",
                    agent_id="agent.kodo",
                    action="system_metrics",
                )
            )
            m_res.trace = trace + [f"Kodo -> Kaji : {m_res.message}"]
            return m_res

        if any(kw in norm for kw in ("tobira", "ouvrir l'application", "mode dock", "journal d'audit")):
            if not self.registry.is_active("agent.tobira"):
                return AgentResult(
                    mission_id=mission_id,
                    agent_id="supervisor.kaji",
                    status=ExecutionStatus.DENIED,
                    message="L'Agent Tobira n'est pas actif dans le registre central.",
                    trace=trace,
                )
            target = (
                "dock"
                if "dock" in norm
                else "settings_journal"
                if "journal" in norm
                else "settings_registry"
                if "registre" in norm
                else "settings_files"
                if "fichier" in norm or "kura" in norm
                else "unknown_app"
            )
            trace.append(f"Kaji -> Tobira : mission open_whitelisted ({target})")
            t_res = self.tobira.execute(
                AgentMission(
                    mission_id=f"{mission_id}-tobira",
                    agent_id="agent.tobira",
                    action="open_whitelisted",
                    parameters={"target": target},
                )
            )
            t_res.trace = trace + [f"Tobira -> Kaji : {t_res.message}"]
            return t_res

        if any(kw in norm for kw in ("audit", "kagami", "securite", "integrite", "controle")):
            if not self.registry.is_active("agent.kagami"):
                return AgentResult(
                    mission_id=mission_id,
                    agent_id="supervisor.kaji",
                    status=ExecutionStatus.DENIED,
                    message="L'Agent Kagami n'est pas actif dans le registre central.",
                    trace=trace,
                )

            trace.append("Kaji -> Kura : collecte d'inventaire et empreintes (lecture seule)")
            sort_res = self.kura.execute(
                AgentMission(mission_id=f"{mission_id}-inv", agent_id="agent.kura", action="sort", parameters={"by": "date"})
            )
            dup_res = self.kura.execute(
                AgentMission(mission_id=f"{mission_id}-dup", agent_id="agent.kura", action="find_duplicates")
            )
            file_paths = [Path(p) for p in sort_res.data.get("files", [])]
            snapshot = [{"name": p.name, "extension": p.suffix.lower()} for p in file_paths]
            dup_count = len(dup_res.data.get("groups", []))
            trace.append(f"Kura -> Kaji : {len(snapshot)} fichier(s) et {dup_count} groupe(s) transmis")

            trace.append("Kaji -> Kagami : mission audit_security sur le journal et l'inventaire")
            audit_res = self.kagami.execute(
                AgentMission(
                    mission_id=f"{mission_id}-audit",
                    agent_id="agent.kagami",
                    action="audit_security",
                    parameters={"files": snapshot, "duplicate_groups": dup_count},
                )
            )
            audit_res.trace = trace + [f"Kagami -> Kaji : {audit_res.message}"]
            return audit_res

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
