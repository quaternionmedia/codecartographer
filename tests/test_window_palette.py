"""The window opens in the corpus's palette, and offers its light scheme.

`governance/qm/ci/palette.py` is the one palette QM draws with. The window
states its values in `web/src/styles/root/root.css`, since a browser cannot read
a Python module, and this holds the two equal. The dock's own stylesheet names
tokens and never a colour outside a fallback, so a theme changes all of it.
"""

import importlib.util
import re
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
PALETTE = ROOT / "governance" / "qm" / "ci" / "palette.py"
STYLES = ROOT / "web" / "src" / "styles"
ROOT_CSS = STYLES / "root" / "root.css"
DOCK_CSS = ROOT / "web" / "src" / "layout" / "golden_layout_theme.css"

# The window's name for each of the palette's, in both schemes.
NAMES = {
    "--c-primary": "ground", "--c-primary-light": "surface", "--c-bar": "sunken",
    "--c-font": "ink", "--c-font-muted": "muted", "--c-border": "line",
    "--c-secondary": "accent", "--c-border-active": "accent", "--c-focus-color": "accent",
}


@pytest.fixture(scope="module")
def palette():
    if not PALETTE.exists():
        pytest.skip("governance/qm is not checked out")
    spec = importlib.util.spec_from_file_location("palette", PALETTE)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def declared(selector: str) -> dict[str, str]:
    text = re.sub(r"/\*.*?\*/", "", ROOT_CSS.read_text(encoding="utf-8"), flags=re.S)
    block = text[text.index(selector + " {"):].split("}")[0]
    return dict(re.findall(r"(--[\w-]+):\s*([^;]+);", block))


@pytest.mark.parametrize("theme, scheme", [("qm", "DARK"), ("light", "LIGHT")])
def test_a_theme_is_the_palettes_scheme(palette, theme, scheme):
    """Mutation: give either theme a ground of its own and this fails."""
    said = declared(f'[data-theme="{theme}"]')
    for name, token in NAMES.items():
        assert said[name] == palette.NEUTRAL[token][getattr(palette, scheme)], name
    assert said["--c-warning"] == palette.STATE["warn"][getattr(palette, scheme)]
    assert said["--c-accent"] == palette.FAMILY["core"][getattr(palette, scheme)]


def test_the_fonts_are_the_palettes_and_are_served_with_the_page(palette):
    """Mutation: name a font file that is not there, or another stack."""
    said = declared(":root")
    for name, stack in palette.FONTS.items():
        assert said[f"--f-palette-{name}"] == stack
    files = re.findall(r"url\('([^']+)'\)", ROOT_CSS.read_text(encoding="utf-8"))
    assert files and all((ROOT_CSS.parent / file).is_file() for file in files)


def test_the_window_opens_in_it():
    """Mutation: open in another theme and this fails."""
    context = (ROOT / "web" / "src" / "layout" / "layout_context.ts").read_text(encoding="utf-8")
    assert re.search(r"currentTheme: '(\w+)'", context).group(1) == "qm"


def test_the_docks_frame_names_tokens_and_no_colour():
    """The frame is what Golden Layout draws, the header and the menu, above the
    panels' own rules. Mutation: write a tab's colour as #999 and this fails."""
    text = re.sub(r"/\*.*?\*/", "", DOCK_CSS.read_text(encoding="utf-8"), flags=re.S)
    rules = re.findall(r"([^{}]+)\{([^{}]*)\}", text)
    frame = [(s.strip(), b) for s, b in rules if re.search(r"\.lm_|\.gl-panels-menu|panels-btn|\.gl-app-header \{?$", s)]
    assert len(frame) > 20
    for selector, body in frame:
        bare = re.sub(r"var\([^()]*\)|rgba\(0, 0, 0, [\d.]+\)", "", body)
        assert not re.search(r"#[0-9a-fA-F]{3,8}\b|rgba?\(", bare), selector
