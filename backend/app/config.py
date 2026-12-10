from dataclasses import dataclass, field
from os import environ
from pathlib import Path

from dotenv import dotenv_values


ROOT = Path(__file__).resolve().parents[2]
APP_VERSION = "0.1.0"


@dataclass(frozen=True)
class Settings:
    db_path: Path
    llm_base_url: str = ""
    llm_model: str = ""
    llm_api_key: str = field(default="", repr=False)

    @property
    def provider_mode(self) -> str:
        if self.llm_base_url and self.llm_model and self.llm_api_key:
            return "configured"
        return "demo"


def load_settings() -> Settings:
    file_values = dotenv_values(ROOT / ".env")

    def setting(key: str, default: str = "") -> str:
        return environ.get(key, file_values.get(key) or default).strip()

    db = Path(setting("AFTERIF_DB", str(ROOT / ".afterif" / "afterif.sqlite3")))
    return Settings(
        db_path=ROOT / db,
        llm_base_url=setting("AFTERIF_LLM_BASE_URL"),
        llm_model=setting("AFTERIF_LLM_MODEL"),
        llm_api_key=setting("AFTERIF_LLM_API_KEY"),
    )
