"""Contrats communs du cœur logique MAIA (Section 5.5 et 8.6 de CLAUDE.md)."""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, timezone
from enum import Enum
from typing import Any


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


class ExecutionStatus(str, Enum):
    SUCCESS = "success"
    PENDING_CONFIRMATION = "pending_confirmation"
    DENIED = "denied"
    ERROR = "error"


class AuditOutcome(str, Enum):
    SUCCESS = "Succès"
    PENDING = "En attente"
    DENIED = "Refusé"
    CANCELLED = "Annulé"


@dataclass(frozen=True)
class AgentDescriptor:
    """Description enregistrée d'un Agent (registre != permission)."""

    agent_id: str
    display_name: str
    role: str
    status: str  # "active" | "planned"
    contract_version: str = "1.0"
    required_permissions: tuple[str, ...] = ()
    capabilities: tuple[str, ...] = ()


@dataclass(frozen=True)
class ConfirmationRequest:
    """Demande explicite avant toute action sensible (Section 8.4)."""

    action_type: str
    target_path: str
    destination_path: str
    reason: str
    payload: dict[str, Any] = field(default_factory=dict)


@dataclass(frozen=True)
class AgentMission:
    """Mission structurée envoyée par Kaji vers un Agent."""

    mission_id: str
    agent_id: str
    action: str
    parameters: dict[str, Any] = field(default_factory=dict)
    confirmed: bool = False
    contract_version: str = "1.0"


@dataclass
class AgentResult:
    """Résultat structuré retourné par un Agent à Kaji."""

    mission_id: str
    agent_id: str
    status: ExecutionStatus
    message: str
    data: dict[str, Any] = field(default_factory=dict)
    confirmation_request: ConfirmationRequest | None = None
    trace: list[str] = field(default_factory=list)
    timestamp: str = field(default_factory=utc_now_iso)


@dataclass(frozen=True)
class AuditRecord:
    """Entrée structurée du journal des opérations (sans secrets)."""

    timestamp: str
    component: str
    operation: str
    resource: str
    outcome: AuditOutcome
    confirmation_required: bool
    detail: str
