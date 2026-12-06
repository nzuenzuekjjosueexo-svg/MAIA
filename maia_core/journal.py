"""Journal des opérations avec écriture atomique (Section 8.6 et 9.2 de CLAUDE.md)."""

from __future__ import annotations

import json
import os
from dataclasses import asdict
from pathlib import Path
from tempfile import NamedTemporaryFile

from .contracts import AuditOutcome, AuditRecord, utc_now_iso


class OperationJournal:
    """Persiste les événements critiques de manière atomique contre les coupures."""

    def __init__(self, storage_path: Path | None = None) -> None:
        self._storage_path = storage_path
        self._records: list[AuditRecord] = []
        if storage_path and storage_path.exists():
            self._load()

    @property
    def records(self) -> list[AuditRecord]:
        return list(self._records)

    def log(
        self,
        component: str,
        operation: str,
        resource: str,
        outcome: AuditOutcome,
        detail: str,
        confirmation_required: bool = False,
    ) -> AuditRecord:
        record = AuditRecord(
            timestamp=utc_now_iso(),
            component=component,
            operation=operation,
            resource=resource,
            outcome=outcome,
            confirmation_required=confirmation_required,
            detail=detail,
        )
        self._records.append(record)
        if self._storage_path is not None:
            self._save_atomic()
        return record

    def _load(self) -> None:
        assert self._storage_path is not None
        try:
            raw = json.loads(self._storage_path.read_text(encoding="utf-8"))
            if isinstance(raw, list):
                self._records = [
                    AuditRecord(
                        timestamp=item["timestamp"],
                        component=item["component"],
                        operation=item["operation"],
                        resource=item["resource"],
                        outcome=AuditOutcome(item["outcome"]),
                        confirmation_required=bool(item["confirmation_required"]),
                        detail=item["detail"],
                    )
                    for item in raw
                ]
        except (OSError, ValueError, KeyError):
            self._records = []

    def _save_atomic(self) -> None:
        """Écriture atomique : fichier temporaire -> flush/fsync -> os.replace."""
        assert self._storage_path is not None
        self._storage_path.parent.mkdir(parents=True, exist_ok=True)
        payload = [
            {**asdict(r), "outcome": r.outcome.value} for r in self._records
        ]
        serialized = json.dumps(payload, ensure_ascii=False, indent=2)

        with NamedTemporaryFile(
            mode="w",
            encoding="utf-8",
            dir=str(self._storage_path.parent),
            prefix=".maia_journal_",
            suffix=".tmp",
            delete=False,
        ) as tmp:
            tmp_path = Path(tmp.name)
            tmp.write(serialized)
            tmp.flush()
            os.fsync(tmp.fileno())

        os.replace(tmp_path, self._storage_path)
