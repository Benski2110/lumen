import pytest

from users import config


def test_the_default_secret_is_refused_without_the_flag(monkeypatch):
    monkeypatch.delenv("LUMEN_ALLOW_DEV_SECRET", raising=False)
    monkeypatch.delenv("JWT_SECRET", raising=False)
    with pytest.raises(RuntimeError, match="JWT_SECRET"):
        config.check_secret()
    monkeypatch.setenv("JWT_SECRET", config.DEV_SECRET)
    with pytest.raises(RuntimeError):
        config.check_secret()


def test_a_short_secret_is_refused(monkeypatch):
    monkeypatch.delenv("LUMEN_ALLOW_DEV_SECRET", raising=False)
    monkeypatch.setenv("JWT_SECRET", "too-short")
    with pytest.raises(RuntimeError):
        config.check_secret()


def test_a_proper_secret_starts(monkeypatch):
    monkeypatch.delenv("LUMEN_ALLOW_DEV_SECRET", raising=False)
    monkeypatch.setenv("JWT_SECRET", "x" * 40)
    config.check_secret()


def test_the_flag_allows_the_default_for_development(monkeypatch):
    monkeypatch.setenv("LUMEN_ALLOW_DEV_SECRET", "1")
    monkeypatch.delenv("JWT_SECRET", raising=False)
    config.check_secret()
