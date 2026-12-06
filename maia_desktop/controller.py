"""Contrôleur logique de l'application native MAIA (Fenêtre Windows + Dock style Ueli)."""

from __future__ import annotations

from dataclasses import dataclass, field
from pathlib import Path
from typing import Literal

from maia_core import (
    AgentRegistry,
    AgentResult,
    ExecutionStatus,
    KajiSupervisor,
    KuraAgent,
    OperationJournal,
    PermissionManager,
)
from maia_core.search import normalize_text, search_paths

ViewMode = Literal["window", "dock"]
WindowTab = Literal["chat", "files", "registry", "journal"]


@dataclass
class DesktopMessage:
    role: Literal["user", "kaji"]
    text: str
    trace: list[str] = field(default_factory=list)
    files: list[str] = field(default_factory=list)


@dataclass(frozen=True)
class UeliSuggestion:
    kind: Literal["command", "file", "action"]
    title: str
    subtitle: str
    payload: str


class DesktopController:
    """Gère l'état conversationnel, le mode Fenêtre Windows et le lanceur style Ueli."""

    def __init__(self, initial_root: Path | None = None) -> None:
        self.registry = AgentRegistry()
        roots = [initial_root] if initial_root is not None else []
        self.permissions = PermissionManager(allowed_roots=roots)
        self.journal = OperationJournal()
        self.kura = KuraAgent(permissions=self.permissions, journal=self.journal)
        self.kaji = KajiSupervisor(
            registry=self.registry,
            permissions=self.permissions,
            journal=self.journal,
            kura=self.kura,
        )
        self.mode: ViewMode = "window"
        self.active_tab: WindowTab = "chat"
        self.messages: list[DesktopMessage] = []
        self.pending_query: str | None = None
        self.pending_result: AgentResult | None = None

    def toggle_mode(self) -> ViewMode:
        self.mode = "dock" if self.mode == "window" else "window"
        return self.mode

    @staticmethod
    def window_geometry(screen_w: int, screen_h: int) -> str:
        w = min(1040, max(740, screen_w - 140))
        h = min(740, max(540, screen_h - 140))
        x = max(0, (screen_w - w) // 2)
        y = max(0, (screen_h - h) // 2)
        return f"{w}x{h}+{x}+{y}"

    @staticmethod
    def dock_geometry(screen_w: int, screen_h: int, item_count: int = 0, has_reply: bool = False) -> str:
        """Géométrie centrée style Ueli / Spotlight (tiers supérieur de l'écran)."""
        w = min(680, max(500, screen_w - 80))
        base_h = 104
        rows_h = min(6, item_count) * 46
        reply_h = 140 if has_reply else 0
        h = min(screen_h - 120, base_h + rows_h + reply_h)
        x = max(0, (screen_w - w) // 2)
        y = max(40, int(screen_h * 0.16))
        return f"{w}x{h}+{x}+{y}"

    def authorize_folder(self, folder: Path) -> Path:
        resolved = self.permissions.authorize_root(folder)
        self.messages.append(
            DesktopMessage(
                role="kaji",
                text=(
                    f"Dossier autorisé pour Kura : {resolved}. "
                    "Vous pouvez maintenant rechercher des fichiers, détecter les doublons ou simuler un rangement."
                ),
            )
        )
        return resolved

    def list_allowed_files(self) -> list[Path]:
        files: list[Path] = []
        for root in self.permissions.allowed_roots:
            if not root.exists():
                continue
            for item in root.rglob("*"):
                if item.is_file() and "_Quarantaine" not in item.parts:
                    files.append(item)
        return sorted(set(files))

    def live_suggest(self, query: str) -> list[UeliSuggestion]:
        """Suggestions instantanées style Ueli pendant la frappe."""
        q = query.strip()
        norm = normalize_text(q)
        suggestions: list[UeliSuggestion] = []

        quick_commands = [
            UeliSuggestion(
                kind="command",
                title="Détecter les doublons (Kura)",
                subtitle="Comparer les empreintes SHA-256 sans rien supprimer",
                payload="Détecter les doublons",
            ),
            UeliSuggestion(
                kind="command",
                title="Organiser les fichiers par type (simulation)",
                subtitle="Préparer un plan de rangement réversible avec confirmation",
                payload="Organiser les fichiers par type",
            ),
            UeliSuggestion(
                kind="command",
                title="Trier les fichiers par date",
                subtitle="Classer du plus récent au plus ancien",
                payload="Trier par date",
            ),
            UeliSuggestion(
                kind="action",
                title="Ajouter un dossier de votre PC",
                subtitle="Autoriser Kura à naviguer dans un nouveau répertoire",
                payload="__PICK_FOLDER__",
            ),
            UeliSuggestion(
                kind="action",
                title="Ouvrir la fenêtre complète MAIA",
                subtitle="Basculer vers l'interface bureau complète",
                payload="__OPEN_WINDOW__",
            ),
        ]

        if not q:
            return quick_commands[:5]

        # Recherche instantanée dans les fichiers autorisés via Kura (noms, fautes, équivalents)
        allowed_files = self.list_allowed_files()
        if allowed_files:
            hits, _ = search_paths(q, allowed_files)
            for hit in hits[:4]:
                reasons = " · ".join(hit.reasons)
                suggestions.append(
                    UeliSuggestion(
                        kind="file",
                        title=hit.path.name,
                        subtitle=f"{hit.path.parent}  ({reasons})",
                        payload=str(hit.path),
                    )
                )

        # Commandes correspondantes
        for cmd in quick_commands:
            if norm in normalize_text(cmd.title) or norm in normalize_text(cmd.subtitle):
                suggestions.append(cmd)

        # Toujours proposer d'envoyer la phrase libre à Kaji
        suggestions.append(
            UeliSuggestion(
                kind="command",
                title=f"Demander à Kaji : « {q} »",
                subtitle="Transmettre la requête au superviseur Kaji → Kura",
                payload=q,
            )
        )
        return suggestions[:6]

    @staticmethod
    def build_progress_steps(query: str) -> list[str]:
        norm = normalize_text(query)
        if "doublon" in norm:
            return [
                "Kaji analyse la demande...",
                "Kaji parle à Kura (détection de doublons)...",
                "Kura calcule les empreintes SHA-256...",
                "Kaji reçoit les résultats de Kura...",
            ]
        if "organiser" in norm or "ranger" in norm or "simuler" in norm:
            return [
                "Kaji analyse la demande...",
                "Kaji parle à Kura (simulation d'organisation)...",
                "Kura prépare le plan de classement...",
                "Kaji reçoit le plan de Kura...",
            ]
        if "renommer" in norm:
            return [
                "Kaji analyse la demande...",
                "Kaji parle à Kura (vérification de collision)...",
                "Kaji reçoit la simulation de Kura...",
            ]
        return [
            "Kaji analyse la demande...",
            "Kaji parle à Kura...",
            "Kura recherche les noms et équivalents...",
            "Kaji reçoit les résultats de Kura...",
        ]

    def submit(self, query: str) -> AgentResult:
        clean = query.strip()
        self.messages.append(DesktopMessage(role="user", text=clean))
        result = self.kaji.handle_request(clean, confirmed=False)

        files_list: list[str] = []
        if "hits" in result.data:
            files_list = [f"{h['name']} ({', '.join(h['reasons'])})" for h in result.data["hits"][:10]]
        elif "files" in result.data:
            files_list = [Path(p).name for p in result.data["files"][:10]]
        elif "groups" in result.data:
            for g in result.data["groups"]:
                files_list.append("Doublons : " + ", ".join(Path(p).name for p in g["files"]))

        self.messages.append(
            DesktopMessage(
                role="kaji",
                text=result.message,
                trace=result.trace,
                files=files_list,
            )
        )

        if result.status == ExecutionStatus.PENDING_CONFIRMATION:
            self.pending_query = clean
            self.pending_result = result
        else:
            self.pending_query = None
            self.pending_result = None

        return result

    def confirm_pending(self) -> AgentResult | None:
        if not self.pending_query:
            return None
        query = self.pending_query
        self.pending_query = None
        self.pending_result = None
        res = self.kaji.handle_request(query, confirmed=True)
        self.messages.append(DesktopMessage(role="kaji", text=res.message, trace=res.trace))
        return res

    def cancel_pending(self) -> None:
        if not self.pending_query:
            return
        self.pending_query = None
        self.pending_result = None
        self.messages.append(
            DesktopMessage(
                role="kaji",
                text="Opération annulée. Kura n'a effectué aucune modification.",
            )
        )
