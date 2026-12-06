import hmac
from typing import Annotated

from fastapi import Depends, Header, HTTPException

from app.core.config import Settings, get_settings


def require_service_token(
    settings: Annotated[Settings, Depends(get_settings)],
    x_service_token: Annotated[str | None, Header()] = None,
    authorization: Annotated[str | None, Header()] = None,
) -> None:
    given = x_service_token
    if given is None and authorization and authorization.lower().startswith("bearer "):
        given = authorization[7:]
    expected = settings.ai_service_token.get_secret_value()
    if not given or not hmac.compare_digest(given.encode(), expected.encode()):
        raise HTTPException(401, "Invalid or missing service token", {"WWW-Authenticate": "Bearer"})
