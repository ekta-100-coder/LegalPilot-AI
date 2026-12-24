from app.security import hash_password, verify_password, refresh_token_hash


def test_password_hash_is_not_plaintext_and_verifies():
    password = "strong-test-password"
    hashed = hash_password(password)
    assert hashed != password
    assert verify_password(password, hashed)
    assert not verify_password("wrong-password", hashed)


def test_refresh_token_hash_is_deterministic():
    assert refresh_token_hash("session-token") == refresh_token_hash("session-token")
    assert refresh_token_hash("session-token") != refresh_token_hash("other-token")
