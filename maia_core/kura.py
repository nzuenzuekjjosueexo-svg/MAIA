"""Agent Kura — Gestion sécurisée et réversible des fichiers (Section 5 de CLAUDE.md)."""

from __future__ import annotations

import hashlib
import json
import os
import shutil
from pathlib import Path
from tempfile import NamedTemporaryFile

from .contracts import (
    AgentMission,
    AgentResult,
    AuditOutcome,
    ConfirmationRequest,
    ExecutionStatus,
)
from .journal import OperationJournal
from .permissions import PermissionErrorMAIA, PermissionManager
from .search import search_paths

EXTENSION_CATEGORIES: dict[str, str] = {
    "pdf": "PDF",
    "md": "Notes",
    "txt": "Notes",
    "doc": "Documents",
    "docx": "Documents",
    "py": "Scripts",
    "ts": "Scripts",
    "js": "Scripts",
    "json": "Donnees",
    "csv": "Donnees",
    "png": "Images",
    "jpg": "Images",
    "jpeg": "Images",
}


class KuraAgent:
    """Premier Agent métier de MAIA : opère uniquement dans les chemins autorisés."""

    agent_id = "agent.kura"

    def __init__(self, permissions: PermissionManager, journal: OperationJournal) -> None:
        self._permissions = permissions
        self._journal = journal

    def _collect_allowed_files(self, include_quarantine: bool = False) -> list[Path]:
        files: list[Path] = []
        for root in self._permissions.allowed_roots:
            if not root.exists():
                continue
            for item in root.rglob("*"):
                if not item.is_file():
                    continue
                if not include_quarantine and "_Quarantaine" in item.parts:
                    continue
                files.append(item)
        return sorted(set(files))

    @staticmethod
    def _sha256(path: Path) -> str:
        digest = hashlib.sha256()
        with path.open("rb") as handle:
            for chunk in iter(lambda: handle.read(65536), b""):
                digest.update(chunk)
        return digest.hexdigest()[:12]

    def execute(self, mission: AgentMission) -> AgentResult:
        try:
            if mission.action == "search":
                return self._handle_search(mission)
            if mission.action == "sort":
                return self._handle_sort(mission)
            if mission.action == "find_duplicates":
                return self._handle_duplicates(mission)
            if mission.action == "rename":
                return self._handle_rename(mission)
            if mission.action == "organize":
                return self._handle_organize(mission)
            if mission.action == "quarantine":
                return self._handle_quarantine(mission)
            if mission.action == "restore":
                return self._handle_restore(mission)

            return AgentResult(
                mission_id=mission.mission_id,
                agent_id=self.agent_id,
                status=ExecutionStatus.ERROR,
                message=f"Action inconnue pour Kura : {mission.action}",
            )
        except PermissionErrorMAIA as exc:
            self._journal.log(
                component="Permissions",
                operation=f"Kura.{mission.action}",
                resource=str(mission.parameters),
                outcome=AuditOutcome.DENIED,
                detail=str(exc),
                confirmation_required=False,
            )
            return AgentResult(
                mission_id=mission.mission_id,
                agent_id=self.agent_id,
                status=ExecutionStatus.DENIED,
                message=str(exc),
            )

    def _handle_search(self, mission: AgentMission) -> AgentResult:
        query = str(mission.parameters.get("query", ""))
        files = self._collect_allowed_files()
        hits, expanded = search_paths(query, files)
        self._journal.log(
            component="Kura",
            operation="Recherche avancée",
            resource=query,
            outcome=AuditOutcome.SUCCESS,
            detail=f"{len(hits)} fichier(s) trouvé(s).",
        )
        return AgentResult(
            mission_id=mission.mission_id,
            agent_id=self.agent_id,
            status=ExecutionStatus.SUCCESS,
            message=f"{len(hits)} fichier(s) trouvé(s).",
            data={
                "hits": [
                    {
                        "path": str(h.path),
                        "name": h.path.name,
                        "score": h.score,
                        "reasons": list(h.reasons),
                    }
                    for h in hits
                ],
                "expanded_labels": expanded,
            },
        )

    def _handle_sort(self, mission: AgentMission) -> AgentResult:
        by = str(mission.parameters.get("by", "date"))
        files = self._collect_allowed_files()
        if by == "name":
            ordered = sorted(files, key=lambda p: p.name.lower())
        elif by == "size":
            ordered = sorted(files, key=lambda p: p.stat().st_size, reverse=True)
        else:
            ordered = sorted(files, key=lambda p: p.stat().st_mtime, reverse=True)

        self._journal.log(
            component="Kura",
            operation=f"Tri par {by}",
            resource=f"{len(ordered)} fichier(s)",
            outcome=AuditOutcome.SUCCESS,
            detail="Tri en lecture seule.",
        )
        return AgentResult(
            mission_id=mission.mission_id,
            agent_id=self.agent_id,
            status=ExecutionStatus.SUCCESS,
            message=f"{len(ordered)} fichier(s) trié(s) par {by}.",
            data={"files": [str(p) for p in ordered]},
        )

    def _handle_duplicates(self, mission: AgentMission) -> AgentResult:
        by_hash: dict[str, list[Path]] = {}
        for path in self._collect_allowed_files():
            digest = self._sha256(path)
            by_hash.setdefault(digest, []).append(path)

        groups = [
            {"hash": h, "files": [str(p) for p in paths]}
            for h, paths in by_hash.items()
            if len(paths) > 1
        ]
        self._journal.log(
            component="Kura",
            operation="Détection de doublons",
            resource=f"{len(groups)} groupe(s)",
            outcome=AuditOutcome.SUCCESS,
            detail="Comparaison SHA-256 sans suppression.",
        )
        return AgentResult(
            mission_id=mission.mission_id,
            agent_id=self.agent_id,
            status=ExecutionStatus.SUCCESS,
            message=f"{len(groups)} groupe(s) de doublons détecté(s).",
            data={"groups": groups},
        )

    def _handle_rename(self, mission: AgentMission) -> AgentResult:
        source = self._permissions.validate_path(Path(mission.parameters["source"]))
        new_name = Path(str(mission.parameters["new_name"])).name
        if not source.exists() or not source.is_file():
            return AgentResult(
                mission_id=mission.mission_id,
                agent_id=self.agent_id,
                status=ExecutionStatus.ERROR,
                message=f"Fichier introuvable : {source}",
            )

        target = self._permissions.validate_path(source.with_name(new_name))
        if target.exists():
            return AgentResult(
                mission_id=mission.mission_id,
                agent_id=self.agent_id,
                status=ExecutionStatus.DENIED,
                message=f"Collision détectée : {target.name} existe déjà.",
            )

        if not mission.confirmed and self._permissions.require_confirmation_for_mutations:
            return AgentResult(
                mission_id=mission.mission_id,
                agent_id=self.agent_id,
                status=ExecutionStatus.PENDING_CONFIRMATION,
                message=f"Confirmez-vous le renommage de {source.name} en {target.name} ?",
                confirmation_request=ConfirmationRequest(
                    action_type="rename",
                    target_path=str(source),
                    destination_path=str(target),
                    reason="Renommage réversible simulé sans collision.",
                ),
            )

        os.replace(source, target)
        self._journal.log(
            component="Kura",
            operation="Renommage",
            resource=str(source),
            outcome=AuditOutcome.SUCCESS,
            confirmation_required=True,
            detail=f"Renommé en {target.name}.",
        )
        return AgentResult(
            mission_id=mission.mission_id,
            agent_id=self.agent_id,
            status=ExecutionStatus.SUCCESS,
            message=f"Renommé : {source.name} -> {target.name}",
            data={"previous": str(source), "current": str(target)},
        )

    def _handle_organize(self, mission: AgentMission) -> AgentResult:
        root = self._permissions.validate_path(Path(mission.parameters["root"]))
        plan: list[dict[str, str]] = []
        for item in sorted(root.iterdir()):
            if not item.is_file():
                continue
            ext = item.suffix.lstrip(".").lower()
            category = EXTENSION_CATEGORIES.get(ext, "Divers")
            dest_dir = self._permissions.validate_path(root / category)
            dest_file = dest_dir / item.name
            if item.parent != dest_dir and not dest_file.exists():
                plan.append({"from": str(item), "to": str(dest_file), "category": category})

        if not mission.confirmed and self._permissions.require_confirmation_for_mutations:
            return AgentResult(
                mission_id=mission.mission_id,
                agent_id=self.agent_id,
                status=ExecutionStatus.PENDING_CONFIRMATION,
                message=f"Simulation prête : {len(plan)} fichier(s) à organiser.",
                data={"plan": plan},
                confirmation_request=ConfirmationRequest(
                    action_type="organize",
                    target_path=str(root),
                    destination_path=str(root),
                    reason=f"Classement par catégorie de {len(plan)} fichier(s).",
                    payload={"plan": plan},
                ),
            )

        for move in plan:
            dest_path = Path(move["to"])
            dest_path.parent.mkdir(parents=True, exist_ok=True)
            shutil.move(move["from"], str(dest_path))

        self._journal.log(
            component="Kura",
            operation="Organisation par type",
            resource=str(root),
            outcome=AuditOutcome.SUCCESS,
            confirmation_required=True,
            detail=f"{len(plan)} fichier(s) rangé(s).",
        )
        return AgentResult(
            mission_id=mission.mission_id,
            agent_id=self.agent_id,
            status=ExecutionStatus.SUCCESS,
            message=f"{len(plan)} fichier(s) organisé(s).",
            data={"moved": plan},
        )

    def _handle_quarantine(self, mission: AgentMission) -> AgentResult:
        source = self._permissions.validate_path(Path(mission.parameters["source"]))
        if not source.exists() or not source.is_file():
            return AgentResult(
                mission_id=mission.mission_id,
                agent_id=self.agent_id,
                status=ExecutionStatus.ERROR,
                message=f"Fichier introuvable : {source}",
            )

        root = self._find_root_for(source)
        quarantine_dir = self._permissions.validate_path(root / "_Quarantaine")
        dest = quarantine_dir / source.name

        if not mission.confirmed and self._permissions.require_confirmation_for_mutations:
            return AgentResult(
                mission_id=mission.mission_id,
                agent_id=self.agent_id,
                status=ExecutionStatus.PENDING_CONFIRMATION,
                message=f"Confirmez-vous la mise en quarantaine réversible de {source.name} ?",
                confirmation_request=ConfirmationRequest(
                    action_type="quarantine",
                    target_path=str(source),
                    destination_path=str(dest),
                    reason="Isolement réversible (aucune suppression définitive).",
                ),
            )

        quarantine_dir.mkdir(parents=True, exist_ok=True)
        shutil.move(str(source), str(dest))
        self._save_quarantine_origin(quarantine_dir, source.name, str(source))
        self._journal.log(
            component="Kura",
            operation="Mise en quarantaine",
            resource=str(source),
            outcome=AuditOutcome.SUCCESS,
            confirmation_required=True,
            detail=f"Isolé dans {dest}.",
        )
        return AgentResult(
            mission_id=mission.mission_id,
            agent_id=self.agent_id,
            status=ExecutionStatus.SUCCESS,
            message=f"{source.name} placé en quarantaine réversible.",
            data={"quarantined_path": str(dest), "original_path": str(source)},
        )

    def _handle_restore(self, mission: AgentMission) -> AgentResult:
        quarantined = self._permissions.validate_path(Path(mission.parameters["source"]))
        if not quarantined.exists():
            return AgentResult(
                mission_id=mission.mission_id,
                agent_id=self.agent_id,
                status=ExecutionStatus.ERROR,
                message=f"Fichier absent de la quarantaine : {quarantined}",
            )

        origins = self._load_quarantine_origins(quarantined.parent)
        original = Path(origins.get(quarantined.name, str(quarantined.parent.parent / quarantined.name)))
        dest = self._permissions.validate_path(original)

        if not mission.confirmed and self._permissions.require_confirmation_for_mutations:
            return AgentResult(
                mission_id=mission.mission_id,
                agent_id=self.agent_id,
                status=ExecutionStatus.PENDING_CONFIRMATION,
                message=f"Confirmez-vous la restauration de {quarantined.name} vers {dest} ?",
                confirmation_request=ConfirmationRequest(
                    action_type="restore",
                    target_path=str(quarantined),
                    destination_path=str(dest),
                    reason="Restauration vers le chemin d'origine.",
                ),
            )

        dest.parent.mkdir(parents=True, exist_ok=True)
        shutil.move(str(quarantined), str(dest))
        self._journal.log(
            component="Kura",
            operation="Restauration depuis quarantaine",
            resource=str(dest),
            outcome=AuditOutcome.SUCCESS,
            confirmation_required=True,
            detail="Restauré à son emplacement d'origine.",
        )
        return AgentResult(
            mission_id=mission.mission_id,
            agent_id=self.agent_id,
            status=ExecutionStatus.SUCCESS,
            message=f"{quarantined.name} restauré vers {dest}.",
            data={"restored_path": str(dest)},
        )

    def _find_root_for(self, path: Path) -> Path:
        resolved = path.resolve()
        for root in self._permissions.allowed_roots:
            if resolved == root or resolved.is_relative_to(root):
                return root
        raise PermissionErrorMAIA(f"Racine autorisée introuvable pour {path}")

    @staticmethod
    def _load_quarantine_origins(quarantine_dir: Path) -> dict[str, str]:
        manifest = quarantine_dir / "manifest.json"
        if not manifest.exists():
            return {}
        try:
            data = json.loads(manifest.read_text(encoding="utf-8"))
            return data if isinstance(data, dict) else {}
        except (OSError, ValueError):
            return {}

    @classmethod
    def _save_quarantine_origin(
        cls, quarantine_dir: Path, filename: str, original_path: str
    ) -> None:
        origins = cls._load_quarantine_origins(quarantine_dir)
        origins[filename] = original_path
        manifest = quarantine_dir / "manifest.json"
        with NamedTemporaryFile(
            mode="w",
            encoding="utf-8",
            dir=str(quarantine_dir),
            prefix=".manifest_",
            suffix=".tmp",
            delete=False,
        ) as tmp:
            tmp_path = Path(tmp.name)
            tmp.write(json.dumps(origins, ensure_ascii=False, indent=2))
            tmp.flush()
            os.fsync(tmp.fileno())
        os.replace(tmp_path, manifest)
