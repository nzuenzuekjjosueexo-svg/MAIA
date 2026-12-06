"""Registre central des Agents MAIA (Section 4.4 de CLAUDE.md)."""

from __future__ import annotations

from .contracts import AgentDescriptor


class AgentRegistry:
    """Répertorie les Agents natifs et externes sans accorder de droits implicites."""

    def __init__(self) -> None:
        self._agents: dict[str, AgentDescriptor] = {}
        self._register_defaults()

    def _register_defaults(self) -> None:
        defaults = [
            AgentDescriptor(
                agent_id="supervisor.kaji",
                display_name="Kaji",
                role="Superviseur central",
                status="active",
                required_permissions=("registry:read", "audit:write"),
                capabilities=("routing", "orchestration", "permission_check"),
            ),
            AgentDescriptor(
                agent_id="agent.kura",
                display_name="Kura",
                role="Gestion sécurisée des fichiers",
                status="active",
                required_permissions=("fs:read_allowed", "fs:quarantine_with_confirm"),
                capabilities=(
                    "search_advanced",
                    "sort",
                    "find_duplicates",
                    "rename",
                    "organize",
                    "quarantine",
                    "restore",
                ),
            ),
            AgentDescriptor(
                agent_id="agent.ami",
                display_name="Ami",
                role="Recherche et navigation Web",
                status="planned",
            ),
            AgentDescriptor(
                agent_id="agent.koyomi",
                display_name="Koyomi",
                role="Calendrier et rappels",
                status="planned",
            ),
            AgentDescriptor(
                agent_id="agent.tsumugi",
                display_name="Tsumugi",
                role="Assistance au développement logiciel",
                status="planned",
            ),
            AgentDescriptor(
                agent_id="agent.kodo",
                display_name="Kodo",
                role="Informations et opérations système",
                status="planned",
            ),
            AgentDescriptor(
                agent_id="agent.tobira",
                display_name="Tobira",
                role="Interaction avec les applications autorisées",
                status="planned",
            ),
            AgentDescriptor(
                agent_id="agent.kagami",
                display_name="Kagami",
                role="Audit, vérification et contrôle",
                status="planned",
            ),
        ]
        for descriptor in defaults:
            self.register(descriptor)

    def register(self, descriptor: AgentDescriptor) -> None:
        self._agents[descriptor.agent_id] = descriptor

    def get(self, agent_id: str) -> AgentDescriptor | None:
        return self._agents.get(agent_id)

    def list_all(self) -> list[AgentDescriptor]:
        return list(self._agents.values())

    def is_active(self, agent_id: str) -> bool:
        desc = self._agents.get(agent_id)
        return desc is not None and desc.status == "active"
