"""Gestionnaire de permissions et protection des chemins (Section 8 de CLAUDE.md)."""

from __future__ import annotations

from pathlib import Path


class PermissionErrorMAIA(PermissionError):
    """Erreur levée lorsqu'une opération sort du périmètre autorisé."""


class PermissionManager:
    """Applique le principe du moindre privilège sur les chemins et actions sensibles."""

    def __init__(
        self,
        allowed_roots: list[Path] | None = None,
        require_confirmation_for_mutations: bool = True,
    ) -> None:
        self._allowed_roots: list[Path] = []
        self.require_confirmation_for_mutations = require_confirmation_for_mutations
        if allowed_roots:
            for root in allowed_roots:
                self.authorize_root(root)

    @property
    def allowed_roots(self) -> tuple[Path, ...]:
        return tuple(self._allowed_roots)

    def authorize_root(self, path: Path) -> Path:
        resolved = path.expanduser().resolve()
        if resolved not in self._allowed_roots:
            self._allowed_roots.append(resolved)
        return resolved

    def revoke_root(self, path: Path) -> None:
        resolved = path.expanduser().resolve()
        self._allowed_roots = [r for r in self._allowed_roots if r != resolved]

    def validate_path(self, target: Path) -> Path:
        """Vérifie qu'un chemin résolu appartient bien à un répertoire autorisé.

        Prévient les traversées de répertoires (ex. ../../etc/passwd) et les liens
        sortant du périmètre autorisé.
        """
        if not self._allowed_roots:
            raise PermissionErrorMAIA("Aucun répertoire n'est autorisé pour Kura.")

        resolved = target.expanduser().resolve()
        for root in self._allowed_roots:
            if resolved == root or resolved.is_relative_to(root):
                return resolved

        raise PermissionErrorMAIA(
            f"Accès refusé hors périmètre autorisé : {resolved}"
        )

    def ensure_confirmed(self, action_name: str, confirmed: bool) -> None:
        if self.require_confirmation_for_mutations and not confirmed:
            raise PermissionErrorMAIA(
                f"Confirmation utilisateur requise pour l'action sensible : {action_name}"
            )
