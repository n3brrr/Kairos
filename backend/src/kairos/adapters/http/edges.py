"""Validation of what a client sends, before the domain sees it (slice 3 design §5.7).

The domain judges rules; it does not judge bytes. Text that cannot be stored or hashed safely
(a NUL byte, a lone surrogate) or that is only blank is refused here with a `422`, never a `500`.
"""

import re
from typing import Annotated

from pydantic import AfterValidator, BaseModel, ConfigDict

MAX_IDENTIFIER_LENGTH = 128
# An id appears in a URL path, so it may hold only characters every client sends unchanged:
# no `/`, `?`, `#` or `%`, no control or look-alike characters, and not `.` or `..` (clients
# resolve dot segments). It starts with a letter or a digit.
_IDENTIFIER = re.compile(rf"[A-Za-z0-9][A-Za-z0-9._:-]{{0,{MAX_IDENTIFIER_LENGTH - 1}}}")


def _check_characters(value: str) -> None:
    if "\x00" in value:
        raise ValueError("Text may not contain a NUL byte.")
    # A well-formed pair is already one code point in a Python string, so any surrogate left
    # is a lone one, which UTF-8 (and so SQLite and the event hash) cannot encode.
    if any("\ud800" <= char <= "\udfff" for char in value):
        raise ValueError("Text may not contain a lone surrogate.")


def clean_text(value: str) -> str:
    """Strip the text and refuse blank text, NUL bytes and lone surrogates."""
    _check_characters(value)
    stripped = value.strip()
    if not stripped:
        raise ValueError("Text may not be blank.")
    return stripped


def _free_text(value: str) -> str:
    _check_characters(value)
    return value


def _identifier(value: str) -> str:
    if _IDENTIFIER.fullmatch(value) is None:
        raise ValueError(
            f"An identifier is 1 to {MAX_IDENTIFIER_LENGTH} letters, digits, dots, colons, "
            "dashes or underscores, and starts with a letter or a digit."
        )
    return value


CleanText = Annotated[str, AfterValidator(clean_text)]
"""Stripped, non-blank text without NUL bytes or lone surrogates."""

Identifier = Annotated[str, AfterValidator(_identifier)]
"""A short, URL-safe word: letters, digits and `._:-`, starting with a letter or a digit."""

FreeText = Annotated[str, AfterValidator(_free_text)]
"""Text that may be blank (a description) but never holds a NUL byte or a lone surrogate."""


class Strict(BaseModel):
    """A request body: a field nobody declared (`via`, `actor`, `created_by`) is refused."""

    model_config = ConfigDict(extra="forbid")
