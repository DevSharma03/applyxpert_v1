"""Output schema (JSON Schema or Pydantic). LLM output is untrusted (R3): always validate."""

from typing import Any

from jsonschema import Draft202012Validator
from jsonschema.exceptions import best_match
from pydantic import BaseModel, ValidationError


class SchemaError(ValueError):
    pass


class Schema:
    def __init__(
        self, json_schema: dict[str, Any], version: str = "1", model: type[BaseModel] | None = None
    ):
        self.json_schema, self.version, self.model = json_schema, version, model
        if model is None:
            Draft202012Validator.check_schema(json_schema)

    @classmethod
    def from_json(cls, json_schema: dict[str, Any], version: str = "1") -> "Schema":
        return cls(json_schema, version)

    @classmethod
    def from_model(cls, model: type[BaseModel], version: str = "1") -> "Schema":
        return cls(model.model_json_schema(), version, model)

    def validate(self, data: Any) -> Any:
        """Return JSON-able validated data or raise SchemaError (message is length-capped)."""
        if self.model is not None:
            try:
                return self.model.model_validate(data).model_dump(mode="json")
            except ValidationError as e:
                msg = "; ".join(f"{'.'.join(map(str, x['loc']))}: {x['msg']}" for x in e.errors())
                raise SchemaError(msg[:400]) from None
        err = best_match(Draft202012Validator(self.json_schema).iter_errors(data))
        if err is not None:
            raise SchemaError(f"{'/'.join(map(str, err.absolute_path))}: {err.message}"[:400])
        return data
