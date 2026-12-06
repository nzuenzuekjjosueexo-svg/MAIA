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
from .kagami import KagamiAgent
from .kaji import KajiSupervisor
from .kodo import KodoAgent
from .koyomi import KoyomiAgent
from .kura import KuraAgent
from .permissions import PermissionErrorMAIA, PermissionManager
from .registry import AgentRegistry
from .tobira import TobiraAgent
from .tsumugi import TsumugiAgent

__all__ = [
    "AgentDescriptor",
    "AgentMission",
    "AgentRegistry",
    "AgentResult",
    "AuditOutcome",
    "AuditRecord",
    "ConfirmationRequest",
    "ExecutionStatus",
    "KagamiAgent",
    "KajiSupervisor",
    "KodoAgent",
    "KoyomiAgent",
    "KuraAgent",
    "OperationJournal",
    "PermissionErrorMAIA",
    "PermissionManager",
    "TobiraAgent",
    "TsumugiAgent",
]
