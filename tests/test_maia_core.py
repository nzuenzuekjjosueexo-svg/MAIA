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
        self.assertTrue(self.registry.is_active("agent.ami"))
        self.assertTrue(self.registry.is_active("agent.koyomi"))
        self.assertTrue(self.registry.is_active("agent.kodo"))
        self.assertTrue(self.registry.is_active("agent.tobira"))
        self.assertFalse(self.registry.is_active("agent.inexistant"))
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

    def test_kaji_multi_agent_kura_and_kagami_without_direct_link(self) -> None:
        (self.root / "script_test.py").write_text("print('ok')", encoding="utf-8")
        self.assertTrue(self.registry.is_active("agent.kagami"))

        res = self.kaji.handle_request("Fais un audit sécurité avec Kagami")
        self.assertEqual(res.status, ExecutionStatus.SUCCESS)
        self.assertEqual(res.agent_id, "agent.kagami")
        self.assertEqual(res.data["score_label"], "Vigilance requise")
        self.assertTrue(any("Kaji -> Kura" in step for step in res.trace))
        self.assertTrue(any("Kaji -> Kagami" in step for step in res.trace))
        self.assertTrue(
            any("script" in f["title"].lower() for f in res.data["findings"])
        )

    def test_kaji_multi_agent_kura_and_tsumugi_code_analysis(self) -> None:
        (self.root / "unsafe_demo.py").write_text(
            "import subprocess\ndef run_cmd(x):\n    return subprocess.run(x, shell=True)\n",
            encoding="utf-8",
        )
        self.assertTrue(self.registry.is_active("agent.tsumugi"))

        res = self.kaji.handle_request("Demande à Tsumugi d'analyser le code")
        self.assertEqual(res.status, ExecutionStatus.SUCCESS)
        self.assertEqual(res.agent_id, "agent.tsumugi")
        self.assertTrue(any("Kaji -> Kura" in step for step in res.trace))
        self.assertTrue(any("Kaji -> Tsumugi" in step for step in res.trace))
        self.assertTrue(any("shell=True" in a["message"] for a in res.data["alerts"]))

    def test_kaji_koyomi_calendar_add_list_and_confirm_delete(self) -> None:
        add_res = self.kaji.handle_request("Ajouter un rappel Sauvegarde hebdomadaire")
        self.assertEqual(add_res.status, ExecutionStatus.SUCCESS)
        self.assertEqual(add_res.agent_id, "agent.koyomi")

        list_res = self.kaji.handle_request("Affiche mon agenda Koyomi")
        self.assertEqual(list_res.status, ExecutionStatus.SUCCESS)
        self.assertEqual(len(list_res.data["events"]), 1)
        evt_id = list_res.data["events"][0]["id"]

        del_pending = self.kaji.koyomi.execute(
            AgentMission(
                mission_id="m-del-1",
                agent_id="agent.koyomi",
                action="delete_event",
                parameters={"event_id": evt_id},
                confirmed=False,
            )
        )
        self.assertEqual(del_pending.status, ExecutionStatus.PENDING_CONFIRMATION)

        del_done = self.kaji.koyomi.execute(
            AgentMission(
                mission_id="m-del-2",
                agent_id="agent.koyomi",
                action="delete_event",
                parameters={"event_id": evt_id},
                confirmed=True,
            )
        )
        self.assertEqual(del_done.status, ExecutionStatus.SUCCESS)
        self.assertEqual(len(del_done.data["events"]), 0)

    def test_kaji_kodo_and_tobira_whitelist(self) -> None:
        kodo_res = self.kaji.handle_request("Demande à Kodo les métriques système CPU et disque")
        self.assertEqual(kodo_res.status, ExecutionStatus.SUCCESS)
        self.assertEqual(kodo_res.agent_id, "agent.kodo")
        self.assertGreaterEqual(kodo_res.data["cpu_count"], 1)

        tobira_ok = self.kaji.handle_request("Tobira passe en mode dock")
        self.assertEqual(tobira_ok.status, ExecutionStatus.SUCCESS)
        self.assertEqual(tobira_ok.data["target"], "dock")

        tobira_deny = self.kaji.tobira.execute(
            AgentMission(
                mission_id="m-deny-app",
                agent_id="agent.tobira",
                action="open_whitelisted",
                parameters={"target": "cmd.exe"},
            )
        )
        self.assertEqual(tobira_deny.status, ExecutionStatus.DENIED)


if __name__ == "__main__":
    unittest.main()
