def test_settings_defaults():
    from app.config import get_settings
    s = get_settings()
    assert s.llm_provider is not None
    assert s.max_upload_mb > 0
    assert s.opencode_timeout > 0


def test_invalid_max_upload_rejected():
    import pytest
    from pydantic import ValidationError
    from app.config import Settings
    with pytest.raises(ValidationError):
        Settings(max_upload_mb=0)


def test_no_raw_getenv_for_critical_keys():
    import pathlib
    cfg = pathlib.Path("app/config.py").read_text()
    assert "os.getenv" not in cfg
