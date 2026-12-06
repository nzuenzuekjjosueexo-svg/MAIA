"""Moteur de recherche avancée de Kura : accents, fautes de frappe et équivalents."""

from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass
from pathlib import Path

FRENCH_STOP_WORDS = frozenset(
    {
        "rechercher",
        "recherche",
        "cherche",
        "chercher",
        "trouver",
        "trouve",
        "afficher",
        "affiche",
        "montre",
        "lister",
        "liste",
        "les",
        "des",
        "mes",
        "mon",
        "nos",
        "vos",
        "une",
        "avec",
        "dans",
        "pour",
        "sur",
        "par",
        "tous",
        "tout",
        "toutes",
        "qui",
        "que",
        "quoi",
        "quel",
        "quels",
        "quelle",
        "fichier",
        "fichiers",
        "equivalent",
        "equivalents",
        "kaji",
        "kura",
    }
)

EQUIVALENCE_GROUPS: tuple[dict[str, object], ...] = (
    {
        "label": "document / texte",
        "terms": ("document", "documents", "doc", "texte", "textes", "note", "notes", "ecrit", "fiche"),
        "extensions": ("pdf", "md", "txt", "doc", "docx", "odt", "rtf"),
    },
    {
        "label": "image / visuel",
        "terms": ("image", "images", "photo", "photos", "visuel", "visuels", "capture", "illustration", "logo"),
        "extensions": ("png", "jpg", "jpeg", "webp", "gif", "svg", "bmp"),
    },
    {
        "label": "code / script",
        "terms": ("code", "script", "scripts", "programme", "programmes", "source", "sources", "python"),
        "extensions": ("py", "ts", "tsx", "js", "jsx", "html", "css", "sh", "bat"),
    },
    {
        "label": "données / tableur",
        "terms": ("tableau", "tableaux", "tableur", "feuille", "donnees", "data", "excel"),
        "extensions": ("csv", "xlsx", "xls", "json", "ods"),
    },
    {
        "label": "facturation / finance",
        "terms": ("facture", "factures", "devis", "recu", "paiement", "achat", "comptabilite", "frais", "invoice"),
        "extensions": ("pdf",),
    },
    {
        "label": "brouillon / temporaire",
        "terms": ("brouillon", "brouillons", "draft", "drafts", "temporaire", "temp", "essai", "obsolete"),
        "extensions": (),
    },
    {
        "label": "architecture / documentation",
        "terms": ("architecture", "conception", "structure", "schema", "spec", "specification", "documentation", "guide"),
        "extensions": ("md", "txt", "pdf"),
    },
)


def normalize_text(value: str) -> str:
    nfkd = unicodedata.normalize("NFKD", value)
    without_accents = "".join(ch for ch in nfkd if not unicodedata.combining(ch))
    return without_accents.lower()


def tokenize(value: str) -> list[str]:
    return [t for t in re.split(r"[^a-z0-9]+", normalize_text(value)) if len(t) >= 2]


def levenshtein(a: str, b: str) -> int:
    if a == b:
        return 0
    if not a:
        return len(b)
    if not b:
        return len(a)

    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a, start=1):
        curr = [i]
        for j, cb in enumerate(b, start=1):
            cost = 0 if ca == cb else 1
            curr.append(min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost))
        prev = curr
    return prev[-1]


def is_fuzzy_match(query_token: str, candidate_token: str) -> bool:
    if query_token == candidate_token:
        return False
    if len(query_token) >= 3 and len(candidate_token) >= 3:
        if query_token in candidate_token or candidate_token in query_token:
            return True
    max_dist = 1 if len(query_token) <= 4 else 2
    if abs(len(query_token) - len(candidate_token)) > max_dist:
        return False
    return levenshtein(query_token, candidate_token) <= max_dist


@dataclass(frozen=True)
class SearchHit:
    path: Path
    score: int
    reasons: tuple[str, ...]


def search_paths(query: str, candidates: list[Path]) -> tuple[list[SearchHit], list[str]]:
    """Recherche avancée par nom exact, tolérance orthographique et équivalents."""
    norm_q = normalize_text(query).strip()
    raw_tokens = [t for t in tokenize(query) if t not in FRENCH_STOP_WORDS]
    explicit_exts = set(
        re.findall(r"\b(pdf|md|txt|py|json|csv|docx?|xlsx?|png|jpe?g|webp|zip|mp3|mp4|ts|js)\b", norm_q)
    )

    active_groups = [
        group
        for group in EQUIVALENCE_GROUPS
        if any(
            qt == term or (len(qt) >= 4 and is_fuzzy_match(qt, term))
            for qt in raw_tokens
            for term in group["terms"]  # type: ignore[attr-defined]
        )
    ]
    expanded_labels = [str(g["label"]) for g in active_groups]
    eq_terms: set[str] = set()
    eq_exts: set[str] = set()
    for g in active_groups:
        eq_terms.update(g["terms"])  # type: ignore[arg-type]
        eq_exts.update(g["extensions"])  # type: ignore[arg-type]

    if not raw_tokens and not explicit_exts:
        return (
            [SearchHit(path=p, score=1, reasons=("Liste du périmètre autorisé",)) for p in candidates],
            [],
        )

    hits: list[SearchHit] = []
    for path in candidates:
        score = 0
        reasons: list[str] = []
        norm_name = normalize_text(path.name)
        name_tokens = tokenize(path.name)
        ext = path.suffix.lstrip(".").lower()

        if ext in explicit_exts:
            score += 50
            reasons.append(f"Extension .{ext}")

        for qt in raw_tokens:
            if norm_name == qt or qt in name_tokens:
                score += 60
                reasons.append(f"Nom exact (« {qt} »)")
            elif qt in norm_name:
                score += 42
                reasons.append(f"Nom contient « {qt} »")
            elif any(is_fuzzy_match(qt, nt) for nt in name_tokens):
                score += 28
                reasons.append(f"Orthographe proche (« {qt} »)")

        if ext in eq_exts:
            score += 24
            reasons.append(f"Type équivalent (.{ext})")

        for eq in eq_terms:
            if eq in raw_tokens:
                continue
            if any(eq == nt or eq in nt for nt in name_tokens):
                score += 26
                reasons.append(f"Équivalent sémantique (« {eq} »)")

        if score > 0:
            dedup_reasons = tuple(dict.fromkeys(reasons))[:3]
            hits.append(SearchHit(path=path, score=score, reasons=dedup_reasons))

    hits.sort(key=lambda h: (-h.score, h.path.name.lower()))
    return hits, expanded_labels
