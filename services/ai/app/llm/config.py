"""YAML router config: providers, models, limits, task chains."""

import os
from pathlib import Path

import yaml
from pydantic import BaseModel, ConfigDict, model_validator


class Defaults(BaseModel):
    breaker_failures: int = 3
    breaker_reset_s: float = 60
    cooldown_s: float = 60
    timeout_s: float = 30


class ModelCfg(BaseModel):
    id: str
    rpm: int | None = None
    tpm: int | None = None
    rpd: int | None = None
    json_schema: bool = False


class ProviderCfg(BaseModel):
    base_url: str
    key_env: str | None = None
    local: bool = False
    models: dict[str, ModelCfg]

    def api_key(self) -> str | None:
        return os.environ.get(self.key_env) if self.key_env else None

    @property
    def disabled(self) -> bool:
        return bool(self.key_env) and not self.api_key()


class TaskCfg(BaseModel):
    chain: list[str]  # "provider/alias"
    cache_ttl_s: int = 0  # 0 = no cache
    local_only: bool = False


class RouterConfig(BaseModel):
    model_config = ConfigDict(extra="forbid")
    defaults: Defaults = Defaults()
    providers: dict[str, ProviderCfg]
    tasks: dict[str, TaskCfg]

    @model_validator(mode="after")
    def _chains_resolve(self) -> "RouterConfig":
        for task, t in self.tasks.items():
            for ref in t.chain:
                prov, _, alias = ref.partition("/")
                if alias not in getattr(self.providers.get(prov), "models", {}):
                    raise ValueError(f"task {task}: unknown chain entry {ref}")
        return self


def load_config(path: str | Path) -> RouterConfig:
    return RouterConfig.model_validate(yaml.safe_load(Path(path).read_text("utf-8")))
