"""Tests unitaires isolés du cœur logique MAIA (Phase 1 à 3)."""

from __future__ import annotations

import tempfile
import unittest
from pathlib import Path

from maia_core import (
    AgentMission,
    AgentRegistry,
    ExecutionStatus,
    KajiSupervisor,
    KuraAgent,
    OperationJournal,
    PermissionErrorMAIA,
    PermissionManager,
)


class TestMaiaCore(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self.root = Path(self._tmp.name)
        self.journal_path = self.root / "_journal.json"

        # Fichiers de test factices isolés (Section 12.2 : jamais sur fichiers réels)
        (self.root / "facture_materiel_2026.pdf").write_bytes(b"%PDF-1.4 facture test")
        (self.root / "facture_materiel_copie.pdf").write_bytes(b"%PDF-1.4 facture test")
        (self.root / "notes_architecture_kaji.md").write_text("Architecture MAIA", encoding="utf-8")
        (self.root / "rapport_brouillon.txt").write_text("Brouillon", encoding="utf-8")
        (self.root / "capture_ecran.png").write_bytes(b"\x89PNG\r\n")

        self.registry = AgentRegistry()
        self.permissions = PermissionManager(allowed_roots=[self.root])
        self.journal = OperationJournal(storage_path=self.journal_path)
        self.kura = KuraAgent(permissions=self.permissions, journal=self.journal)
        self.kaji = KajiSupervisor(
            registry=self.registry,
            permissions=self.permissions,
            journal=self.journal,
            kura=self.kura,
        )

    def tearDown(self) -> None:
        self._tmp.cleanup()

    def test_permission_blocks_directory_traversal(self) -> None:
        outside = self.root.parent / "secret.txt"
        with self.assertRaises(PermissionErrorMAIA):
            self.permissions.validate_path(outside)

        traversal = self.root / ".." / ".." / "etc" / "passwd"
        with self.assertRaises(PermissionErrorMAIA):
            self.permissions.validate_path(traversal)

    def test_registry_separation_from_permissions(self) -> None:
        self.assertTrue(self.registry.is_active("agent.kura"))
        self.assertFalse(self.registry.is_active("agent.ami"))
        empty_perms = PermissionManager(allowed_roots=[])
        restricted_kura = KuraAgent(permissions=empty_perms, journal=self.journal)
        with self.assertRaises(PermissionErrorMAIA):
            empty_perms.validate_path(self.root / "rapport_brouillon.txt")
        res = restricted_kura.execute(
            AgentMission(
                mission_id="m-deny",
                agent_id="agent.kura",
                action="rename",
                parameters={"source": str(self.root / "rapport_brouillon.txt"), "new_name": "x.txt"},
            )
        )
        self.assertEqual(res.status, ExecutionStatus.DENIED)

    def test_kura_advanced_search_fuzzy_and_equivalents(self) -> None:
        # Faute de frappe : "fature" doit trouver les factures
        res_typo = self.kaji.handle_request("fature")
        self.assertEqual(res_typo.status, ExecutionStatus.SUCCESS)
        names_typo = [h["name"] for h in res_typo.data["hits"]]
        self.assertIn("facture_materiel_2026.pdf", names_typo)

        # Équivalent sémantique : "photo" doit trouver .png
        res_equiv = self.kaji.handle_request("Trouver les photos")
        names_equiv = [h["name"] for h in res_equiv.data["hits"]]
        self.assertIn("capture_ecran.png", names_equiv)

        # Équivalent sémantique : "draft" doit trouver rapport_brouillon.txt
        res_draft = self.kaji.handle_request("draft")
        names_draft = [h["name"] for h in res_draft.data["hits"]]
        self.assertIn("rapport_brouillon.txt", names_draft)

    def test_kura_duplicate_detection_sha256(self) -> None:
        res = self.kaji.handle_request("Détecter les doublons")
        self.assertEqual(res.status, ExecutionStatus.SUCCESS)
        groups = res.data["groups"]
        self.assertEqual(len(groups), 1)
        self.assertEqual(len(groups[0]["files"]), 2)

    def test_kura_rename_requires_confirmation_and_checks_collision(self) -> None:
        # Sans confirmation -> demande confirmation
        res_pending = self.kaji.handle_request("Renommer rapport_brouillon.txt en rapport_final.txt")
        self.assertEqual(res_pending.status, ExecutionStatus.PENDING_CONFIRMATION)
        self.assertTrue((self.root / "rapport_brouillon.txt").exists())

        # Avec confirmation -> renomme réellement
        res_done = self.kaji.handle_request(
            "Renommer rapport_brouillon.txt en rapport_final.txt",
            confirmed=True,
        )
        self.assertEqual(res_done.status, ExecutionStatus.SUCCESS)
        self.assertFalse((self.root / "rapport_brouillon.txt").exists())
        self.assertTrue((self.root / "rapport_final.txt").exists())

        # Collision bloquée
        res_collision = self.kaji.handle_request(
            "Renommer rapport_final.txt en capture_ecran.png",
            confirmed=True,
        )
        self.assertEqual(res_collision.status, ExecutionStatus.DENIED)

    def test_kura_organize_simulation_and_quarantine_restore(self) -> None:
        # Simulation avant déplacement
        sim = self.kaji.handle_request("Organiser les fichiers par type")
        self.assertEqual(sim.status, ExecutionStatus.PENDING_CONFIRMATION)
        self.assertGreaterEqual(len(sim.data["plan"]), 4)

        # Exécution confirmée
        applied = self.kaji.handle_request("Organiser les fichiers par type", confirmed=True)
        self.assertEqual(applied.status, ExecutionStatus.SUCCESS)
        self.assertTrue((self.root / "PDF" / "facture_materiel_2026.pdf").exists())
        self.assertTrue((self.root / "Notes" / "rapport_brouillon.txt").exists())

        # Quarantaine puis restauration
        note_path = self.root / "Notes" / "rapport_brouillon.txt"
        q_pending = self.kura.execute(
            AgentMission(
                mission_id="m-q1",
                agent_id="agent.kura",
                action="quarantine",
                parameters={"source": str(note_path)},
                confirmed=False,
            )
        )
        self.assertEqual(q_pending.status, ExecutionStatus.PENDING_CONFIRMATION)

        q_done = self.kura.execute(
            AgentMission(
                mission_id="m-q2",
                agent_id="agent.kura",
                action="quarantine",
                parameters={"source": str(note_path)},
                confirmed=True,
            )
        )
        self.assertEqual(q_done.status, ExecutionStatus.SUCCESS)
        q_file = Path(q_done.data["quarantined_path"])
        self.assertTrue(q_file.exists())

        r_done = self.kura.execute(
            AgentMission(
                mission_id="m-r1",
                agent_id="agent.kura",
                action="restore",
                parameters={"source": str(q_file)},
                confirmed=True,
            )
        )
        self.assertEqual(r_done.status, ExecutionStatus.SUCCESS)
        self.assertTrue(note_path.exists())

    def test_atomic_journal_persists_records(self) -> None:
        self.kaji.handle_request("Détecter les doublons")
        self.assertTrue(self.journal_path.exists())
        reloaded = OperationJournal(storage_path=self.journal_path)
        self.assertGreaterEqual(len(reloaded.records), 1)

    def test_desktop_controller_window_and_dock_modes(self) -> None:
        from maia_desktop import DesktopController

        ctrl = DesktopController(initial_root=self.root)
        self.assertEqual(ctrl.mode, "window")
        self.assertEqual(ctrl.toggle_mode(), "dock")
        self.assertEqual(
            ctrl.dock_geometry(1920, 1080, item_count=0, has_reply=False),
            "680x104+620+172",
        )
        self.assertEqual(
            ctrl.dock_geometry(1920, 1080, item_count=4, has_reply=True),
            "680x428+620+172",
        )

        # Suggestions style Ueli à vide, sur faute de frappe et sur commande
        empty_suggestions = ctrl.live_suggest("")
        self.assertGreaterEqual(len(empty_suggestions), 4)

        typo_suggestions = ctrl.live_suggest("fature")
        self.assertTrue(
            any(s.kind == "file" and "facture_materiel_2026.pdf" in s.title for s in typo_suggestions)
        )

        cmd_suggestions = ctrl.live_suggest("doublon")
        self.assertTrue(
            any(s.kind == "command" and "doublon" in s.title.lower() for s in cmd_suggestions)
        )

        res = ctrl.submit("Renommer rapport_brouillon.txt en rapport_dock.txt")
        self.assertEqual(res.status, ExecutionStatus.PENDING_CONFIRMATION)
        confirmed = ctrl.confirm_pending()
        self.assertIsNotNone(confirmed)
        assert confirmed is not None
        self.assertEqual(confirmed.status, ExecutionStatus.SUCCESS)
        self.assertTrue((self.root / "rapport_dock.txt").exists())


if __name__ == "__main__":
    unittest.main()
