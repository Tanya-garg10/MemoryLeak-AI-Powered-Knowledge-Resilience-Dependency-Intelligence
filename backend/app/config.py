"""Runtime configuration. Paths resolve against the repository root, not the CWD."""
from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def _resolve(value: str) -> Path:
    p = Path(value)
    return p if p.is_absolute() else (ROOT / p).resolve()


@dataclass(frozen=True)
class Settings:
    db_path: Path
    auto_seed: bool
    cors_origins: tuple[str, ...]

    @staticmethod
    def load() -> "Settings":
        return Settings(
            db_path=_resolve(os.getenv("MEMORYLEAK_DB_PATH", "data/relate-graph")),
            auto_seed=os.getenv("MEMORYLEAK_AUTO_SEED", "true").lower() in ("1", "true", "yes"),
            cors_origins=tuple(
                o.strip()
                for o in os.getenv(
                    "MEMORYLEAK_CORS", "http://localhost:5173,http://127.0.0.1:5173"
                ).split(",")
                if o.strip()
            ),
        )
