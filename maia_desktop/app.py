"""Interface desktop native MAIA (Windows 11 style Gestionnaire des tâches + Dock style Ueli)."""

from __future__ import annotations

import ctypes
import hashlib
import sys
import threading
from pathlib import Path

if sys.platform == "win32":
    try:
        ctypes.windll.shcore.SetProcessDpiAwareness(1)
    except Exception:
        try:
            ctypes.windll.user32.SetProcessDPIAware()
        except Exception:
            pass

try:
    import tkinter as tk
    from tkinter import filedialog, simpledialog
except ImportError as exc:  # pragma: no cover - dépend de l'OS graphique
    raise SystemExit(
        "Tkinter est requis pour l'interface graphique native (inclus avec Python sur Windows)."
    ) from exc

from maia_core import AgentMission, ExecutionStatus
from maia_core.search import search_paths
from maia_desktop.controller import DesktopController, UeliSuggestion, WindowTab

WM_HOTKEY = 0x0312
MOD_ALT = 0x0001
MOD_CONTROL = 0x0002
MOD_SHIFT = 0x0004
VK_SPACE = 0x20
VK_M = 0x4D


def _apply_win11_effects(root: tk.Tk) -> None:
    """Active les coins arrondis Windows 11 via DWM si disponible."""
    if sys.platform != "win32":
        return
    try:
        hwnd = ctypes.windll.user32.GetParent(root.winfo_id()) or root.winfo_id()
        dwm_window_corner_preference = 33
        dwmwcp_round = ctypes.c_int(2)
        ctypes.windll.dwmapi.DwmSetWindowAttribute(
            hwnd,
            dwm_window_corner_preference,
            ctypes.byref(dwmwcp_round),
            ctypes.sizeof(dwmwcp_round),
        )
    except Exception:
        pass


class MaiaDesktopApp:
    """Application native MAIA : Forme 1 (Fenêtre Windows 11) + Forme 2 (Lanceur Ueli)."""

    def __init__(self) -> None:
        self.root = tk.Tk()
        self.root.title("MAIA — Superviseur Kaji")
        self.root.configure(bg="#FFFFFF")
        self.root.minsize(720, 520)

        self.controller = DesktopController()
        self._busy = False
        self._typing_phase = 0
        self._typing_job: str | None = None
        self._drag_offset = (0, 0)

        self._selected_file: Path | None = None
        self._file_filter_var = tk.StringVar(value="")

        self._dock_query_var = tk.StringVar(value="")
        self._suggestions: list[UeliSuggestion] = []
        self._selected_suggestion_idx = 0
        self._suggestion_rows: list[tk.Frame] = []
        self._show_dock_reply = False

        self._hotkey_label = "Alt+D"
        self._stop_hotkey_event = threading.Event()
        self._register_shortcuts()
        self._start_global_windows_hotkey()

        self.root.protocol("WM_DELETE_WINDOW", self._on_close)
        self._render_current_mode()

    def _register_shortcuts(self) -> None:
        self.root.bind("<Alt-d>", lambda _e: self._switch_mode())
        self.root.bind("<Control-k>", lambda _e: self._switch_mode())

    def _start_global_windows_hotkey(self) -> None:
        if sys.platform != "win32":
            return

        def worker() -> None:
            try:
                user32 = ctypes.windll.user32
                combos = [
                    (1, MOD_ALT, VK_SPACE, "Alt+Espace"),
                    (2, MOD_CONTROL | MOD_SHIFT, VK_SPACE, "Ctrl+Shift+Espace"),
                    (3, MOD_ALT, VK_M, "Alt+M"),
                ]
                registered_id: int | None = None
                for hk_id, mod, vk, label in combos:
                    if user32.RegisterHotKey(None, hk_id, mod, vk):
                        registered_id = hk_id
                        self.root.after(0, lambda lbl=label: self._set_hotkey_label(lbl))
                        break
                if registered_id is None:
                    return

                class MSG(ctypes.Structure):
                    _fields_ = [
                        ("hwnd", ctypes.c_void_p),
                        ("message", ctypes.c_uint),
                        ("wParam", ctypes.c_size_t),
                        ("lParam", ctypes.c_ssize_t),
                        ("time", ctypes.c_uint),
                        ("pt_x", ctypes.c_long),
                        ("pt_y", ctypes.c_long),
                    ]

                msg = MSG()
                while not self._stop_hotkey_event.is_set():
                    if user32.PeekMessageW(ctypes.byref(msg), None, 0, 0, 1):
                        if msg.message == WM_HOTKEY and msg.wParam == registered_id:
                            self.root.after(0, self._summon_dock)
                    else:
                        self._stop_hotkey_event.wait(0.05)

                user32.UnregisterHotKey(None, registered_id)
            except Exception:
                pass

        threading.Thread(target=worker, daemon=True).start()

    def _set_hotkey_label(self, label: str) -> None:
        self._hotkey_label = label

    def _summon_dock(self) -> None:
        self.root.deiconify()
        self.controller.mode = "dock"
        self._dock_query_var.set("")
        self._selected_suggestion_idx = 0
        self._render_current_mode()
        self.root.lift()
        self.root.focus_force()

    def _on_close(self) -> None:
        self._stop_hotkey_event.set()
        if self._typing_job is not None:
            try:
                self.root.after_cancel(self._typing_job)
            except Exception:
                pass
        self.root.destroy()

    def _clear_root(self) -> None:
        for child in self.root.winfo_children():
            child.destroy()

    def _render_current_mode(self) -> None:
        self._clear_root()
        sw = self.root.winfo_screenwidth()
        sh = self.root.winfo_screenheight()

        if self.controller.mode == "dock":
            self.root.minsize(480, 90)
            self.root.overrideredirect(True)
            self.root.attributes("-topmost", True)
            self._suggestions = self.controller.live_suggest(self._dock_query_var.get())
            self._build_dock_ui()
            self.root.geometry(
                self.controller.dock_geometry(
                    sw,
                    sh,
                    item_count=len(self._suggestions),
                    has_reply=self._show_dock_reply and bool(self.controller.messages),
                )
            )
        else:
            self.root.overrideredirect(False)
            self.root.attributes("-topmost", False)
            self.root.minsize(740, 540)
            self.root.geometry(self.controller.window_geometry(sw, sh))
            self._build_window_ui()

        self.root.after(20, lambda: _apply_win11_effects(self.root))

    def _switch_mode(self) -> None:
        self.controller.toggle_mode()
        if self.controller.mode == "dock":
            self._dock_query_var.set("")
            self._selected_suggestion_idx = 0
            self._show_dock_reply = bool(self.controller.pending_query)
        self._render_current_mode()

    def _switch_tab(self, tab: WindowTab) -> None:
        self.controller.mode = "window"
        self.controller.active_tab = tab
        self._render_current_mode()

    def _pick_folder(self) -> None:
        was_top = bool(self.root.attributes("-topmost"))
        if was_top:
            self.root.attributes("-topmost", False)
        selected = filedialog.askdirectory(
            title="Choisir un dossier autorisé pour Kura"
        )
        if was_top and self.controller.mode == "dock":
            self.root.attributes("-topmost", True)
        if selected:
            self.controller.authorize_folder(Path(selected))
            files = self.controller.list_allowed_files()
            if files:
                self._selected_file = files[0]
            if self.controller.mode == "dock":
                self._show_dock_reply = True
            self._render_current_mode()

    # =========================================================================
    # FORME 1 : FENETRE BUREAU WINDOWS 11 (Rail lateral + Vues dediees)
    # =========================================================================

    def _build_window_ui(self) -> None:
        shell = tk.Frame(self.root, bg="#FFFFFF")
        shell.pack(fill="both", expand=True)

        rail = tk.Frame(shell, bg="#F3F5F8", width=230)
        rail.pack(side="left", fill="y")
        rail.pack_propagate(False)

        tk.Frame(shell, bg="#E2E8F0", width=1).pack(side="left", fill="y")

        brand = tk.Frame(rail, bg="#F3F5F8", padx=16, pady=16)
        brand.pack(fill="x")
        tk.Label(
            brand,
            text="舵  MAIA",
            bg="#F3F5F8",
            fg="#0F172A",
            font=("Segoe UI", 13, "bold"),
            anchor="w",
        ).pack(fill="x")
        tk.Label(
            brand,
            text="Superviseur Kaji · Bureau Windows",
            bg="#F3F5F8",
            fg="#64748B",
            font=("Segoe UI", 8),
            anchor="w",
        ).pack(fill="x", pady=(2, 0))

        files_count = len(self.controller.list_allowed_files())
        nav_items: list[tuple[WindowTab, str]] = [
            ("chat", "Discussion Kaji"),
            ("files", f"Fichiers Kura ({files_count})"),
            ("registry", "Registre & Permissions"),
            ("journal", "Journal d'audit"),
        ]

        nav_box = tk.Frame(rail, bg="#F3F5F8", padx=10)
        nav_box.pack(fill="x", pady=(4, 12))
        for tab_id, label in nav_items:
            active = self.controller.active_tab == tab_id
            tk.Button(
                nav_box,
                text=label,
                command=lambda t=tab_id: self._switch_tab(t),
                bg="#DCE7F9" if active else "#F3F5F8",
                fg="#0F172A" if active else "#334155",
                activebackground="#D2E0F7",
                font=("Segoe UI", 9, "bold" if active else "normal"),
                relief="flat",
                anchor="w",
                padx=12,
                pady=8,
                cursor="hand2",
            ).pack(fill="x", pady=2)

        rail_bottom = tk.Frame(rail, bg="#F3F5F8", padx=12, pady=14)
        rail_bottom.pack(side="bottom", fill="x")

        tk.Button(
            rail_bottom,
            text="+ Ajouter un dossier PC",
            command=self._pick_folder,
            bg="#FFFFFF",
            fg="#0F172A",
            font=("Segoe UI", 9, "bold"),
            relief="flat",
            highlightbackground="#CBD5E1",
            highlightthickness=1,
            padx=10,
            pady=7,
            cursor="hand2",
        ).pack(fill="x", pady=(0, 8))

        tk.Button(
            rail_bottom,
            text=f"Dock style Ueli ({self._hotkey_label})",
            command=self._switch_mode,
            bg="#0F172A",
            fg="#FFFFFF",
            font=("Segoe UI", 9, "bold"),
            relief="flat",
            padx=10,
            pady=7,
            cursor="hand2",
        ).pack(fill="x")

        main = tk.Frame(shell, bg="#FFFFFF")
        main.pack(side="left", fill="both", expand=True)

        if self.controller.active_tab == "chat":
            self._build_chat_tab(main)
        elif self.controller.active_tab == "files":
            self._build_files_tab(main)
        elif self.controller.active_tab == "registry":
            self._build_registry_tab(main)
        else:
            self._build_journal_tab(main)

    def _build_chat_tab(self, parent: tk.Frame) -> None:
        topbar = tk.Frame(parent, bg="#FFFFFF", padx=20, pady=12)
        topbar.pack(fill="x")
        roots_count = len(self.controller.permissions.allowed_roots)
        tk.Label(
            topbar,
            text="Conversation avec Kaji",
            bg="#FFFFFF",
            fg="#0F172A",
            font=("Segoe UI", 12, "bold"),
        ).pack(side="left")
        tk.Label(
            topbar,
            text=f"{roots_count} dossier(s) autorisé(s)",
            bg="#F1F5F9",
            fg="#334155",
            font=("Segoe UI", 8),
            padx=8,
            pady=3,
        ).pack(side="right")

        tk.Frame(parent, bg="#E2E8F0", height=1).pack(fill="x")

        self._chat_frame = tk.Text(
            parent,
            wrap="word",
            bg="#FFFFFF",
            fg="#0F172A",
            font=("Segoe UI", 10),
            relief="flat",
            padx=24,
            pady=16,
        )
        self._chat_frame.pack(fill="both", expand=True)
        self._chat_frame.tag_configure("role_user", font=("Segoe UI", 10, "bold"), foreground="#1E293B")
        self._chat_frame.tag_configure("role_kaji", font=("Segoe UI", 10, "bold"), foreground="#1D4ED8")
        self._chat_frame.tag_configure("trace", font=("Consolas", 8), foreground="#64748B")
        self._populate_chat_text(self._chat_frame)

        self._status_var = tk.StringVar(value="")
        tk.Label(
            parent,
            textvariable=self._status_var,
            bg="#F8FAFC",
            fg="#1D4ED8",
            font=("Segoe UI", 9, "italic"),
            anchor="w",
            padx=24,
            pady=5,
        ).pack(fill="x")

        if self.controller.pending_query:
            self._build_confirmation_bar(parent)

        composer = tk.Frame(parent, bg="#F0F4F9", padx=12, pady=8)
        composer.pack(fill="x", padx=20, pady=(6, 16))

        self._entry = tk.Entry(
            composer,
            bg="#F0F4F9",
            fg="#0F172A",
            font=("Segoe UI", 11),
            relief="flat",
        )
        self._entry.pack(side="left", fill="x", expand=True, padx=(4, 8))
        self._entry.bind("<Return>", lambda _e: self._on_send(self._entry.get()))
        self._entry.focus_set()

        tk.Button(
            composer,
            text="Envoyer",
            command=lambda: self._on_send(self._entry.get()),
            bg="#0F172A",
            fg="#FFFFFF",
            font=("Segoe UI", 9, "bold"),
            relief="flat",
            padx=16,
            pady=6,
            cursor="hand2",
        ).pack(side="right")

    def _build_files_tab(self, parent: tk.Frame) -> None:
        header = tk.Frame(parent, bg="#FFFFFF", padx=20, pady=12)
        header.pack(fill="x")
        tk.Label(
            header,
            text="Explorateur sécurisé Kura",
            bg="#FFFFFF",
            fg="#0F172A",
            font=("Segoe UI", 12, "bold"),
        ).pack(side="left")

        filter_entry = tk.Entry(
            header,
            textvariable=self._file_filter_var,
            bg="#F1F5F9",
            fg="#0F172A",
            font=("Segoe UI", 9),
            relief="flat",
            width=28,
        )
        filter_entry.pack(side="right", ipady=4, padx=(8, 0))
        tk.Label(
            header,
            text="Filtrer (fautes/équivalents) :",
            bg="#FFFFFF",
            fg="#64748B",
            font=("Segoe UI", 8),
        ).pack(side="right")

        tk.Frame(parent, bg="#E2E8F0", height=1).pack(fill="x")

        body = tk.Frame(parent, bg="#FFFFFF")
        body.pack(fill="both", expand=True, padx=16, pady=12)

        left = tk.Frame(body, bg="#F8FAFC", width=290)
        left.pack(side="left", fill="y", padx=(0, 12))
        left.pack_propagate(False)

        listbox = tk.Listbox(
            left,
            bg="#F8FAFC",
            fg="#0F172A",
            font=("Segoe UI", 9),
            relief="flat",
            activestyle="none",
            selectbackground="#DCE7F9",
            selectforeground="#0F172A",
        )
        listbox.pack(fill="both", expand=True, padx=6, pady=6)

        right = tk.Frame(body, bg="#FFFFFF", highlightbackground="#E2E8F0", highlightthickness=1)
        right.pack(side="left", fill="both", expand=True)

        detail_box = tk.Frame(right, bg="#FFFFFF", padx=16, pady=14)
        detail_box.pack(fill="both", expand=True)

        displayed_files: list[Path] = []

        def refresh_list(*_args: object) -> None:
            listbox.delete(0, "end")
            displayed_files.clear()
            all_files = self.controller.list_allowed_files()
            q = self._file_filter_var.get().strip()
            if q and all_files:
                hits, _ = search_paths(q, all_files)
                candidates = [h.path for h in hits]
            else:
                candidates = all_files
            displayed_files.extend(candidates)
            for p in candidates:
                listbox.insert("end", f"{p.name}  —  {p.parent.name}")
            if self._selected_file and self._selected_file in displayed_files:
                idx = displayed_files.index(self._selected_file)
                listbox.selection_set(idx)
            render_detail()

        def render_detail() -> None:
            for child in detail_box.winfo_children():
                child.destroy()

            target = self._selected_file
            if target is None or not target.exists():
                tk.Label(
                    detail_box,
                    text="Autorisez un dossier PC puis sélectionnez un fichier pour inspecter ses métadonnées.",
                    bg="#FFFFFF",
                    fg="#64748B",
                    font=("Segoe UI", 9),
                    wraplength=360,
                    justify="left",
                ).pack(anchor="w")
                return

            tk.Label(
                detail_box,
                text=target.name,
                bg="#FFFFFF",
                fg="#0F172A",
                font=("Segoe UI", 11, "bold"),
                anchor="w",
            ).pack(fill="x")
            tk.Label(
                detail_box,
                text=str(target.parent),
                bg="#FFFFFF",
                fg="#64748B",
                font=("Consolas", 8),
                anchor="w",
            ).pack(fill="x", pady=(2, 8))

            raw = target.read_bytes()
            sha = hashlib.sha256(raw).hexdigest()[:20]
            tk.Label(
                detail_box,
                text=f"Taille : {len(raw)} octets  |  SHA-256 : {sha}…",
                bg="#F8FAFC",
                fg="#334155",
                font=("Consolas", 8),
                padx=8,
                pady=5,
                anchor="w",
            ).pack(fill="x", pady=(0, 8))

            actions = tk.Frame(detail_box, bg="#FFFFFF")
            actions.pack(fill="x", pady=(0, 10))
            tk.Button(
                actions,
                text="Renommer (avec confirmation)",
                command=lambda p=target: self._prompt_rename(p),
                bg="#F1F5F9",
                fg="#0F172A",
                relief="flat",
                padx=10,
                pady=4,
                cursor="hand2",
            ).pack(side="left", padx=(0, 6))
            tk.Button(
                actions,
                text="Quarantaine réversible",
                command=lambda p=target: self._request_quarantine(p),
                bg="#FEF3C7",
                fg="#78350F",
                relief="flat",
                padx=10,
                pady=4,
                cursor="hand2",
            ).pack(side="left")

            preview = tk.Text(detail_box, wrap="word", bg="#F8FAFC", fg="#0F172A", font=("Consolas", 9), relief="flat", padx=10, pady=8)
            preview.pack(fill="both", expand=True)
            try:
                text_content = raw[:8192].decode("utf-8")
            except UnicodeDecodeError:
                text_content = "[Fichier binaire — aperçu texte indisponible]"
            preview.insert("end", text_content)
            preview.configure(state="disabled")

        def on_select(_e: object) -> None:
            sel = listbox.curselection()
            if sel:
                self._selected_file = displayed_files[sel[0]]
                render_detail()

        listbox.bind("<<ListboxSelect>>", on_select)
        self._file_filter_var.trace_add("write", refresh_list)
        refresh_list()

    def _prompt_rename(self, target: Path) -> None:
        new_name = simpledialog.askstring(
            "Renommer avec Kura",
            f"Nouveau nom pour « {target.name} » :",
            initialvalue=target.name,
            parent=self.root,
        )
        if not new_name or new_name.strip() == target.name:
            return
        self.controller.active_tab = "chat"
        self.controller.submit(f"Renommer {target.name} en {new_name.strip()}")
        self._render_current_mode()

    def _request_quarantine(self, target: Path) -> None:
        self.controller.active_tab = "chat"
        res = self.controller.kura.execute(
            AgentMission(
                mission_id="ui-q",
                agent_id="agent.kura",
                action="quarantine",
                parameters={"source": str(target)},
                confirmed=False,
            )
        )
        self.controller.pending_query = f"Quarantaine:{target}"
        self.controller.pending_result = res
        self.controller.messages.append(
            self._make_kaji_msg(res.message, res.trace)
        )
        self._render_current_mode()

    def _make_kaji_msg(self, text: str, trace: list[str]):
        from maia_desktop.controller import DesktopMessage
        return DesktopMessage(role="kaji", text=text, trace=trace)

    def _build_registry_tab(self, parent: tk.Frame) -> None:
        header = tk.Frame(parent, bg="#FFFFFF", padx=20, pady=12)
        header.pack(fill="x")
        tk.Label(
            header,
            text="Registre des Agents & Permissions locales",
            bg="#FFFFFF",
            fg="#0F172A",
            font=("Segoe UI", 12, "bold"),
        ).pack(side="left")
        tk.Frame(parent, bg="#E2E8F0", height=1).pack(fill="x")

        body = tk.Frame(parent, bg="#FFFFFF", padx=20, pady=16)
        body.pack(fill="both", expand=True)

        tk.Label(
            body,
            text="Dossiers autorisés pour Kura",
            bg="#FFFFFF",
            fg="#0F172A",
            font=("Segoe UI", 10, "bold"),
            anchor="w",
        ).pack(fill="x")

        roots_box = tk.Listbox(body, height=5, font=("Consolas", 9), bg="#F8FAFC", relief="flat")
        roots_box.pack(fill="x", pady=(6, 8))
        for r in self.controller.permissions.allowed_roots:
            roots_box.insert("end", str(r))

        tk.Button(
            body,
            text="+ Autoriser un dossier de votre PC",
            command=self._pick_folder,
            bg="#0F172A",
            fg="#FFFFFF",
            relief="flat",
            padx=12,
            pady=6,
            cursor="hand2",
        ).pack(anchor="w", pady=(0, 16))

        tk.Label(
            body,
            text="Agents enregistrés dans le noyau MAIA",
            bg="#FFFFFF",
            fg="#0F172A",
            font=("Segoe UI", 10, "bold"),
            anchor="w",
        ).pack(fill="x", pady=(0, 6))

        for agent in self.controller.registry.list_all():
            status = "Actif" if agent.status == "active" else "Planifié"
            row = tk.Frame(body, bg="#F8FAFC", padx=10, pady=6)
            row.pack(fill="x", pady=2)
            tk.Label(
                row,
                text=f"{agent.display_name} ({agent.agent_id}) — {agent.role}",
                bg="#F8FAFC",
                fg="#0F172A" if agent.status == "active" else "#64748B",
                font=("Segoe UI", 9),
                anchor="w",
            ).pack(side="left")
            tk.Label(
                row,
                text=status,
                bg="#DCFCE7" if agent.status == "active" else "#E2E8F0",
                fg="#166534" if agent.status == "active" else "#475569",
                font=("Segoe UI", 8, "bold"),
                padx=8,
                pady=2,
            ).pack(side="right")

    def _build_journal_tab(self, parent: tk.Frame) -> None:
        header = tk.Frame(parent, bg="#FFFFFF", padx=20, pady=12)
        header.pack(fill="x")
        tk.Label(
            header,
            text="Journal d'audit local",
            bg="#FFFFFF",
            fg="#0F172A",
            font=("Segoe UI", 12, "bold"),
        ).pack(side="left")
        tk.Frame(parent, bg="#E2E8F0", height=1).pack(fill="x")

        log_text = tk.Text(parent, wrap="word", font=("Consolas", 9), bg="#F8FAFC", fg="#0F172A", relief="flat", padx=16, pady=12)
        log_text.pack(fill="both", expand=True, padx=16, pady=16)
        if not self.controller.journal.records:
            log_text.insert("end", "Aucune opération journalisée pour le moment.\n")
        else:
            for rec in reversed(self.controller.journal.records[-50:]):
                log_text.insert(
                    "end",
                    f"[{rec.timestamp[:19]}] {rec.component} | {rec.operation} | {rec.outcome.value} — {rec.detail}\n",
                )
        log_text.configure(state="disabled")

    # =========================================================================
    # FORME 2 : LANCEUR FLOTTANT STYLE UELI / APPLE SPOTLIGHT
    # =========================================================================

    def _build_dock_ui(self) -> None:
        container = tk.Frame(
            self.root,
            bg="#FFFFFF",
            highlightbackground="#94A3B8",
            highlightthickness=1,
        )
        container.pack(fill="both", expand=True)

        # Barre de recherche principale style Ueli
        top_bar = tk.Frame(container, bg="#FFFFFF", padx=14, pady=12)
        top_bar.pack(fill="x")
        top_bar.bind("<Button-1>", self._start_drag)
        top_bar.bind("<B1-Motion>", self._do_drag)

        badge = tk.Label(
            top_bar,
            text="舵",
            bg="#0F172A",
            fg="#FFFFFF",
            font=("Segoe UI", 11, "bold"),
            width=3,
            pady=4,
        )
        badge.pack(side="left", padx=(0, 10))
        badge.bind("<Button-1>", self._start_drag)
        badge.bind("<B1-Motion>", self._do_drag)

        self._entry = tk.Entry(
            top_bar,
            textvariable=self._dock_query_var,
            bg="#FFFFFF",
            fg="#0F172A",
            font=("Segoe UI", 13),
            relief="flat",
            insertbackground="#0F172A",
        )
        self._entry.pack(side="left", fill="x", expand=True, padx=(0, 8))
        self._entry.bind("<KeyRelease>", self._on_dock_key_release)
        self._entry.bind("<Up>", lambda _e: self._move_selection(-1))
        self._entry.bind("<Down>", lambda _e: self._move_selection(1))
        self._entry.bind("<Return>", lambda _e: self._execute_selected_suggestion())
        self._entry.bind("<Escape>", lambda _e: self._on_dock_escape())
        self._entry.focus_set()

        tk.Button(
            top_bar,
            text="Dossier",
            command=self._pick_folder,
            bg="#F1F5F9",
            fg="#0F172A",
            font=("Segoe UI", 8, "bold"),
            relief="flat",
            padx=9,
            pady=5,
            cursor="hand2",
        ).pack(side="left", padx=(0, 4))

        tk.Button(
            top_bar,
            text="Fenêtre",
            command=self._switch_mode,
            bg="#F1F5F9",
            fg="#0F172A",
            font=("Segoe UI", 8, "bold"),
            relief="flat",
            padx=9,
            pady=5,
            cursor="hand2",
        ).pack(side="left", padx=(0, 4))

        tk.Button(
            top_bar,
            text="×",
            command=self._on_close,
            bg="#F1F5F9",
            fg="#475569",
            font=("Segoe UI", 9, "bold"),
            relief="flat",
            padx=7,
            pady=4,
            cursor="hand2",
        ).pack(side="left")

        # Ligne d'état animée (Kaji <-> Kura)
        self._status_var = tk.StringVar(
            value=f"Lanceur MAIA (style Ueli · {self._hotkey_label}) — tapez un nom de fichier ou une commande"
        )
        tk.Label(
            container,
            textvariable=self._status_var,
            bg="#F8FAFC",
            fg="#475569",
            font=("Segoe UI", 8),
            anchor="w",
            padx=14,
            pady=4,
        ).pack(fill="x")

        tk.Frame(container, bg="#E2E8F0", height=1).pack(fill="x")

        # Liste dynamique des suggestions style Ueli
        self._suggestions_box = tk.Frame(container, bg="#FFFFFF")
        self._suggestions_box.pack(fill="x")
        self._render_suggestions_rows()

        # Volet de réponse / confirmation Kaji <-> Kura
        if self._show_dock_reply and self.controller.messages:
            tk.Frame(container, bg="#E2E8F0", height=1).pack(fill="x")
            if self.controller.pending_query:
                self._build_confirmation_bar(container)
            reply_text = tk.Text(
                container,
                wrap="word",
                height=5,
                bg="#F8FAFC",
                fg="#0F172A",
                font=("Segoe UI", 9),
                relief="flat",
                padx=14,
                pady=8,
            )
            reply_text.pack(fill="both", expand=True)
            self._populate_chat_text(reply_text, limit=2)

    def _render_suggestions_rows(self) -> None:
        for child in self._suggestions_box.winfo_children():
            child.destroy()
        self._suggestion_rows.clear()

        if not self._suggestions:
            return
        self._selected_suggestion_idx = min(
            self._selected_suggestion_idx, len(self._suggestions) - 1
        )

        kind_labels = {"file": "FICHIER", "command": "KAJI", "action": "ACTION"}

        for idx, item in enumerate(self._suggestions):
            selected = idx == self._selected_suggestion_idx
            bg = "#E8F0FE" if selected else "#FFFFFF"
            row = tk.Frame(self._suggestions_box, bg=bg, padx=14, pady=6, cursor="hand2")
            row.pack(fill="x")

            badge = tk.Label(
                row,
                text=kind_labels.get(item.kind, "KAJI"),
                bg="#1D4ED8" if selected else "#F1F5F9",
                fg="#FFFFFF" if selected else "#475569",
                font=("Consolas", 7, "bold"),
                width=8,
                pady=2,
            )
            badge.pack(side="left", padx=(0, 10))

            text_col = tk.Frame(row, bg=bg)
            text_col.pack(side="left", fill="x", expand=True)

            title_lbl = tk.Label(
                text_col,
                text=item.title,
                bg=bg,
                fg="#0F172A",
                font=("Segoe UI", 9, "bold"),
                anchor="w",
            )
            title_lbl.pack(fill="x")

            sub_lbl = tk.Label(
                text_col,
                text=item.subtitle,
                bg=bg,
                fg="#64748B",
                font=("Segoe UI", 8),
                anchor="w",
            )
            sub_lbl.pack(fill="x")

            for widget in (row, badge, text_col, title_lbl, sub_lbl):
                widget.bind("<Button-1>", lambda _e, i=idx: self._execute_suggestion_at(i))

            self._suggestion_rows.append(row)

    def _on_dock_key_release(self, event: tk.Event) -> None:  # type: ignore[type-arg]
        if event.keysym in ("Up", "Down", "Return", "Escape"):
            return
        if self._busy:
            return
        self._suggestions = self.controller.live_suggest(self._dock_query_var.get())
        self._selected_suggestion_idx = 0
        self._render_suggestions_rows()
        sw = self.root.winfo_screenwidth()
        sh = self.root.winfo_screenheight()
        self.root.geometry(
            self.controller.dock_geometry(
                sw,
                sh,
                item_count=len(self._suggestions),
                has_reply=self._show_dock_reply and bool(self.controller.messages),
            )
        )

    def _move_selection(self, delta: int) -> str:
        if not self._suggestions:
            return "break"
        self._selected_suggestion_idx = (
            self._selected_suggestion_idx + delta
        ) % len(self._suggestions)
        self._render_suggestions_rows()
        return "break"

    def _execute_selected_suggestion(self) -> None:
        if self._busy:
            return
        if self._suggestions and 0 <= self._selected_suggestion_idx < len(self._suggestions):
            self._execute_suggestion_at(self._selected_suggestion_idx)
        else:
            self._on_send(self._dock_query_var.get())

    def _execute_suggestion_at(self, idx: int) -> None:
        if self._busy or not (0 <= idx < len(self._suggestions)):
            return
        item = self._suggestions[idx]
        if item.payload == "__PICK_FOLDER__":
            self._pick_folder()
            return
        if item.payload == "__OPEN_WINDOW__":
            self._switch_mode()
            return
        if item.kind == "file":
            self._selected_file = Path(item.payload)
            self._switch_tab("files")
            return
        self._dock_query_var.set("")
        self._on_send(item.payload)

    def _on_dock_escape(self) -> None:
        if self._dock_query_var.get().strip():
            self._dock_query_var.set("")
            self._suggestions = self.controller.live_suggest("")
            self._selected_suggestion_idx = 0
            self._render_suggestions_rows()
            return
        self._switch_mode()

    def _start_drag(self, event: tk.Event) -> None:  # type: ignore[type-arg]
        self._drag_offset = (event.x, event.y)

    def _do_drag(self, event: tk.Event) -> None:  # type: ignore[type-arg]
        x = self.root.winfo_x() + event.x - self._drag_offset[0]
        y = self.root.winfo_y() + event.y - self._drag_offset[1]
        self.root.geometry(f"+{x}+{y}")

    def _build_confirmation_bar(self, parent: tk.Misc) -> None:
        bar = tk.Frame(parent, bg="#FEF3C7", padx=16, pady=8)
        bar.pack(fill="x")
        tk.Label(
            bar,
            text="Action sensible en attente de votre confirmation :",
            bg="#FEF3C7",
            fg="#78350F",
            font=("Segoe UI", 9, "bold"),
        ).pack(side="left")

        tk.Button(
            bar,
            text="Annuler",
            command=self._on_cancel,
            bg="#FFFFFF",
            fg="#0F172A",
            relief="flat",
            padx=10,
            pady=3,
            cursor="hand2",
        ).pack(side="right", padx=(6, 0))

        tk.Button(
            bar,
            text="Confirmer",
            command=self._on_confirm,
            bg="#0F172A",
            fg="#FFFFFF",
            relief="flat",
            padx=10,
            pady=3,
            cursor="hand2",
        ).pack(side="right")

    def _populate_chat_text(self, widget: tk.Text, limit: int | None = None) -> None:
        msgs = self.controller.messages[-limit:] if limit else self.controller.messages
        if not msgs:
            widget.insert(
                "end",
                "Bonjour, je suis Kaji (superviseur central de MAIA).\n"
                "Cliquez sur « + Ajouter un dossier PC » dans la barre de gauche pour autoriser un dossier, puis posez votre question.\n",
            )
        else:
            for msg in msgs:
                if msg.role == "user":
                    widget.insert("end", "Vous : ", "role_user")
                else:
                    widget.insert("end", "Kaji : ", "role_kaji")
                widget.insert("end", f"{msg.text}\n")
                for f in msg.files:
                    widget.insert("end", f"   • {f}\n")
                if msg.trace:
                    widget.insert("end", f"   [{' -> '.join(msg.trace)}]\n", "trace")
                widget.insert("end", "\n")
        widget.configure(state="disabled")
        widget.see("end")

    def _on_send(self, text: str) -> None:
        if self._busy or not text.strip():
            return
        self._busy = True
        if self.controller.mode == "dock":
            self._show_dock_reply = True
        else:
            self._entry.delete(0, "end")
        steps = self.controller.build_progress_steps(text)
        self._animate_steps(text.strip(), steps, 0)

    def _animate_steps(self, query: str, steps: list[str], idx: int) -> None:
        if idx < len(steps):
            frames = ["● ○ ○", "○ ● ○", "○ ○ ●"]
            anim = frames[self._typing_phase % len(frames)]
            self._typing_phase += 1
            self._status_var.set(f"{steps[idx]}  {anim}")
            self._typing_job = self.root.after(
                440, lambda: self._animate_steps(query, steps, idx + 1)
            )
            return

        self._status_var.set("")
        if self.controller.pending_query and self.controller.pending_query.startswith("Quarantaine:"):
            # Si une quarantaine était en attente depuis l'explorateur, on l'annule proprement si l'utilisateur envoie autre chose
            self.controller.pending_query = None
            self.controller.pending_result = None
        self.controller.submit(query)
        self._busy = False
        self._render_current_mode()

    def _on_confirm(self) -> None:
        if self.controller.pending_query and self.controller.pending_query.startswith("Quarantaine:"):
            target_str = self.controller.pending_query.split("Quarantaine:", 1)[1]
            self.controller.pending_query = None
            self.controller.pending_result = None
            res = self.controller.kura.execute(
                AgentMission(
                    mission_id="ui-q-ok",
                    agent_id="agent.kura",
                    action="quarantine",
                    parameters={"source": target_str},
                    confirmed=True,
                )
            )
            self.controller.messages.append(self._make_kaji_msg(res.message, res.trace))
        else:
            self.controller.confirm_pending()
        self._render_current_mode()

    def _on_cancel(self) -> None:
        self.controller.cancel_pending()
        self._render_current_mode()

    def run(self) -> None:
        self.root.mainloop()


def main() -> int:
    app = MaiaDesktopApp()
    app.run()
    return 0


if __name__ == "__main__":
    sys.exit(main())
