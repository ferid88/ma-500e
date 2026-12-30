"""Connexion par passkey (Face ID sur iPhone)."""
from __future__ import annotations

import json
import secrets
import time
from pathlib import Path

from webauthn import (
    generate_authentication_options,
    generate_registration_options,
    options_to_json,
    verify_authentication_response,
    verify_registration_response,
)
from webauthn.helpers import base64url_to_bytes, bytes_to_base64url
from webauthn.helpers.structs import (
    AuthenticatorSelectionCriteria,
    PublicKeyCredentialDescriptor,
    ResidentKeyRequirement,
    UserVerificationRequirement,
)

SESSION_SECONDS = 600
CHALLENGE_SECONDS = 120


class Auth:
    def __init__(self, path: Path, rp_id: str, origin: str, setup_code: str):
        self.path, self.rp_id, self.origin, self.setup_code = path, rp_id, origin, setup_code
        self.keys: list[dict] = json.loads(path.read_text()) if path.exists() else []
        self.sessions: dict[str, float] = {}
        self._challenges: dict[str, tuple[bytes, float]] = {}
        self.bad_codes = 0

    def _take(self, kind: str) -> bytes:
        challenge, expiry = self._challenges.pop(kind, (b"", 0))
        if time.time() > expiry:
            raise ValueError("Demande expirée, recommencez")
        return challenge

    def _keep(self, kind: str, options) -> dict:
        self._challenges[kind] = (options.challenge, time.time() + CHALLENGE_SECONDS)
        return json.loads(options_to_json(options))

    def register_options(self, code: str) -> dict:
        # Un seul appareil ; pour en changer, supprimer data/passkeys.json.
        if self.keys:
            raise ValueError("Un appareil est déjà enregistré")
        if self.bad_codes >= 5:
            raise ValueError("Trop d'essais : redémarrez le serveur")
        if not secrets.compare_digest(code.encode(), self.setup_code.encode()):
            self.bad_codes += 1
            raise ValueError("Code d'installation incorrect")
        return self._keep("register", generate_registration_options(
            rp_id=self.rp_id,
            rp_name="Chauffage 500e",
            user_name="conducteur",
            authenticator_selection=AuthenticatorSelectionCriteria(
                resident_key=ResidentKeyRequirement.PREFERRED,
                user_verification=UserVerificationRequirement.REQUIRED,
            ),
        ))

    def register(self, credential: dict) -> str:
        challenge = self._take("register")
        if self.keys:
            raise ValueError("Un appareil est déjà enregistré")
        v = verify_registration_response(
            credential=credential, expected_challenge=challenge, expected_rp_id=self.rp_id,
            expected_origin=self.origin, require_user_verification=True,
        )
        self.keys.append({
            "id": bytes_to_base64url(v.credential_id),
            "public_key": bytes_to_base64url(v.credential_public_key),
            "sign_count": v.sign_count,
        })
        self._save()
        return self._session()

    def login_options(self) -> dict:
        return self._keep("login", generate_authentication_options(
            rp_id=self.rp_id,
            allow_credentials=[PublicKeyCredentialDescriptor(id=base64url_to_bytes(k["id"])) for k in self.keys],
            user_verification=UserVerificationRequirement.REQUIRED,
        ))

    def confirm_options(self, action: str) -> dict:
        """Demande Face ID liée à une action précise, utilisable une seule fois."""
        options = self.login_options()
        self._challenges["confirm:" + action] = self._challenges.pop("login")
        return options

    def confirm(self, action: str, credential: dict) -> None:
        self._verify(self._take("confirm:" + action), credential)

    def login(self, credential: dict) -> str:
        self._verify(self._take("login"), credential)
        return self._session()

    def _verify(self, challenge: bytes, credential: dict) -> None:
        key = next((k for k in self.keys if k["id"] == credential.get("id")), None)
        if key is None:
            raise ValueError("Appareil inconnu")
        v = verify_authentication_response(
            credential=credential, expected_challenge=challenge, expected_rp_id=self.rp_id,
            expected_origin=self.origin, credential_public_key=base64url_to_bytes(key["public_key"]),
            credential_current_sign_count=key["sign_count"], require_user_verification=True,
        )
        key["sign_count"] = v.new_sign_count
        self._save()

    def _save(self) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self.path.write_text(json.dumps(self.keys))
        self.path.chmod(0o600)

    def _session(self) -> str:
        token = secrets.token_urlsafe(32)
        self.sessions[token] = time.time() + SESSION_SECONDS
        return token

    def valid(self, token: str | None) -> bool:
        return bool(token) and self.sessions.get(token, 0) > time.time()
