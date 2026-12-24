from dataclasses import dataclass

from fastapi import HTTPException, status
from google.auth.exceptions import GoogleAuthError
from google.auth.transport.requests import Request
from google.oauth2 import id_token


@dataclass(frozen=True)
class GoogleIdentityClaims:
    subject: str
    email: str
    full_name: str


def verify_google_credential(credential: str, client_id: str) -> GoogleIdentityClaims:
    try:
        claims = id_token.verify_oauth2_token(credential, Request(), audience=client_id)
    except ValueError as error:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Google sign-in could not be verified") from error
    except GoogleAuthError as error:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Google sign-in verification is temporarily unavailable") from error

    issuer = claims.get("iss")
    subject = claims.get("sub")
    email = claims.get("email")
    if issuer not in {"accounts.google.com", "https://accounts.google.com"}:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Google sign-in could not be verified")
    if not isinstance(subject, str) or not subject or not isinstance(email, str) or not email:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Google sign-in could not be verified")
    if claims.get("email_verified") is not True:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Google sign-in requires a verified email address")

    full_name = claims.get("name")
    return GoogleIdentityClaims(
        subject=subject,
        email=email.strip().lower(),
        full_name=full_name.strip() if isinstance(full_name, str) and full_name.strip() else email.split("@", 1)[0],
    )
