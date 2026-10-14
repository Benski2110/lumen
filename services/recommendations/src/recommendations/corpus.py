"""The advisor's source texts: course titles and catalog descriptions, each with its page."""

from __future__ import annotations

import hashlib
from dataclasses import dataclass
from pathlib import Path

import yaml


@dataclass(frozen=True)
class Chunk:
    code: str
    title: str
    credits: int
    page: int  # catalog page of the description
    text: str  # what is embedded and quoted back as the citation

    @property
    def digest(self) -> str:
        return hashlib.sha256(f"{self.code}|{self.title}|{self.text}".encode()).hexdigest()


def catalog_codes(data_dir: Path) -> set[str]:
    """Every course code in every catalog edition (to spot a course a model made up)."""
    codes: set[str] = set()
    for courses in sorted((data_dir / "catalog").glob("*/courses.yaml")):
        codes |= set(yaml.safe_load(courses.read_text())["courses"])
    return codes


def load_corpus(data_dir: Path, edition: str) -> list[Chunk]:
    """One chunk per course of the catalog edition that has a catalog description.

    Placeholder slots are not courses, and a course without catalog text cannot be searched
    or cited, so the advisor leaves it to the "Still needed" list."""
    folder = data_dir / "catalog" / edition
    catalog = yaml.safe_load((folder / "courses.yaml").read_text())["courses"]
    descriptions = yaml.safe_load((folder / "descriptions.yaml").read_text()) or {}
    chunks = []
    for code, course in catalog.items():
        if code.startswith(("MINOR", "FREE")):
            continue
        found = descriptions.get(code)
        if not found:
            continue
        chunks.append(
            Chunk(
                code=code,
                title=course["title"],
                credits=course["credits"],
                page=found["page"],
                text=f"{course['title']}. {found['description']}".strip(),
            )
        )
    return chunks
