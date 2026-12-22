import pytest
from pydantic import ValidationError

from app.modules.brands.schemas import BrandUpdate


@pytest.mark.parametrize("raw,clean", [("https://example.com/a.png", "https://example.com/a.png"), ("  ", None), ("", None), (None, None)])
def test_logo_url_accepts_https_or_blank(raw, clean):
    assert BrandUpdate(logo_url=raw).logo_url == clean


@pytest.mark.parametrize("raw", ["http://example.com/a.png", "javascript:alert(1)", "data:image/png;base64,AAAA", "https://user:pw@example.com/a.png", "example.com/a.png"])
def test_logo_url_rejects_everything_else(raw):
    with pytest.raises(ValidationError):
        BrandUpdate(logo_url=raw)


@pytest.mark.parametrize("raw,clean", [("#1F2937", "#1f2937"), ("#fff", "#ffffff"), ("  #A0b ", "#aa00bb"), ("", None), (None, None)])
def test_logo_bg_normalises_hex(raw, clean):
    assert BrandUpdate(logo_bg=raw).logo_bg == clean


@pytest.mark.parametrize("raw", ["red", "1f2937", "#12345", "#gggggg", "rgb(0,0,0)", "url(x)"])
def test_logo_bg_rejects_non_hex(raw):
    with pytest.raises(ValidationError):
        BrandUpdate(logo_bg=raw)
