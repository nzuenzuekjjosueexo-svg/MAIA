"""MAIA — Multi-Agent Intelligent Assistant (Cœur logique Python Phases 1 à 3)."""

from .contracts import (
    AgentDescriptor,
    AgentMission,
    AgentResult,
    AuditOutcome,
    AuditRecord,
    ConfirmationRequest,
    ExecutionStatus,
)
from .journal import OperationJournal
from .kaji import KajiSupervisor
from .kura import KuraAgent
from .permissions import PermissionErrorMAIA, PermissionManager
from .registry import AgentRegistry

__all__ = [
    "AgentDescriptor",
    "AgentMission",
    "AgentRegistry",
    "AgentResult",
    "AuditOutcome",
    "AuditRecord",
    "ConfirmationRequest",
    "ExecutionStatus",
    "KajiSupervisor",
    "KuraAgent",
    "OperationJournal",
    "PermissionErrorMAIA",
    "PermissionManager",
]
