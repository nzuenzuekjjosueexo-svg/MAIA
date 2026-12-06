"""Interface CLI minimale pour tester le cerveau logique Python de MAIA en local."""

from __future__ import annotations

import argparse
from pathlib import Path

from .contracts import ExecutionStatus
from .journal import OperationJournal
from .kaji import KajiSupervisor
from .kura import KuraAgent
from .permissions import PermissionManager
from .registry import AgentRegistry


def main() -> None:
    parser = argparse.ArgumentParser(description="MAIA CLI — Superviseur Kaji & Agent Kura")
    parser.add_argument(
        "--root",
        type=Path,
        default=Path.cwd(),
        help="Dossier autorisé pour Kura (défaut : dossier courant)",
    )
    args = parser.parse_args()

    registry = AgentRegistry()
    permissions = PermissionManager(allowed_roots=[args.root])
    journal = OperationJournal()
    kura = KuraAgent(permissions=permissions, journal=journal)
    kaji = KajiSupervisor(registry=registry, permissions=permissions, journal=journal, kura=kura)

    print(f"MAIA CLI initialise. Dossier autorise pour Kura : {args.root.resolve()}")
    print("Tapez 'quitter' pour fermer.\n")

    while True:
        try:
            text = input("Vous > ").strip()
        except (EOFError, KeyboardInterrupt):
            print("\nArret de MAIA.")
            break

        if not text:
            continue
        if text.lower() in {"quitter", "exit", "quit"}:
            print("Au revoir.")
            break

        result = kaji.handle_request(text, confirmed=False)
        for step in result.trace:
            print(f"  [flux] {step}")
        print(f"Kaji > {result.message}")

        if result.status == ExecutionStatus.PENDING_CONFIRMATION:
            answer = input("Confirmer cette operation ? (o/n) > ").strip().lower()
            if answer in {"o", "oui", "y", "yes"}:
                confirmed_res = kaji.handle_request(text, confirmed=True)
                print(f"Kaji > {confirmed_res.message}")
            else:
                print("Kaji > Operation annulee.")
        elif "hits" in result.data:
            for hit in result.data["hits"][:15]:
                reasons = ", ".join(hit["reasons"])
                print(f"  - {hit['name']} ({reasons})")
        print()


if __name__ == "__main__":
    main()
