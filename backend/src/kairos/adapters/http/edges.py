"""Validation of what a client sends, before the domain sees it (slice 3 design §5.7).

The domain judges rules; it does not judge bytes. Text that cannot be stored or hashed safely
(a NUL byte, a lone surrogate) or that is only blank is refused here with a `422`, never a `500`.
"""

from typing import Annotated

from pydantic import AfterValidator, BaseModel, ConfigDict

MAX_IDENTIFIER_LENGTH = 128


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
    _check_characters(value)
    if not value:
        raise ValueError("An identifier may not be blank.")
    if len(value) > MAX_IDENTIFIER_LENGTH:
        raise ValueError(f"An identifier has at most {MAX_IDENTIFIER_LENGTH} characters.")
    if any(char.isspace() for char in value):
        raise ValueError("An identifier may not contain whitespace.")
    return value


CleanText = Annotated[str, AfterValidator(clean_text)]
"""Stripped, non-blank text without NUL bytes or lone surrogates."""

Identifier = Annotated[str, AfterValidator(_identifier)]
"""One word of at most 128 characters: no whitespace, NUL or lone surrogate."""

FreeText = Annotated[str, AfterValidator(_free_text)]
"""Text that may be blank (a description) but never holds a NUL byte or a lone surrogate."""


class Strict(BaseModel):
    """A request body: a field nobody declared (`via`, `actor`, `created_by`) is refused."""

    model_config = ConfigDict(extra="forbid")
