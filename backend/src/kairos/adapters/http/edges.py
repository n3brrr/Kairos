"""Validation of what a client sends, before the domain sees it (slice 3 design §5.7).

The domain judges rules; it does not judge bytes. Text that cannot be stored or hashed safely
(a NUL byte, a lone surrogate) or that is only blank is refused here with a `422`, never a `500`.
"""

from typing import Annotated

from pydantic import AfterValidator, BaseModel, ConfigDict, Field

from kairos.domain.model import MAX_IDENTIFIER_LENGTH, is_identifier

# What lands in the append-only history can never be trimmed, and a task is sent back whole every
# time it is read, so text and lists have a size (slice 4 review of PR B).
MAX_TEXT = 10_000
"""Characters of a title, a reason or a label's text, after stripping."""
MAX_LONG_TEXT = 50_000
"""Characters of a comment or a piece of evidence (a log excerpt), after stripping."""
MAX_FREE_TEXT = 50_000
"""Characters of a description, a summary or notes."""
MAX_LABELS = 50
MAX_ITEMS = 100
"""Criteria or subtasks drafted with one task."""


def _check_characters(value: str) -> None:
    if "\x00" in value:
        raise ValueError("Text may not contain a NUL byte.")
    # A well-formed pair is already one code point in a Python string, so any surrogate left
    # is a lone one, which UTF-8 (and so SQLite and the event hash) cannot encode.
    if any("\ud800" <= char <= "\udfff" for char in value):
        raise ValueError("Text may not contain a lone surrogate.")


def _bounded(value: str, limit: int) -> str:
    if len(value) > limit:
        raise ValueError(f"Text may have at most {limit} characters.")
    return value


def clean_text(value: str, limit: int = MAX_TEXT) -> str:
    """Strip the text and refuse blank text, NUL bytes, lone surrogates and too much text."""
    _check_characters(value)
    stripped = value.strip()
    if not stripped:
        raise ValueError("Text may not be blank.")
    return _bounded(stripped, limit)


def _long_text(value: str) -> str:
    return clean_text(value, MAX_LONG_TEXT)


def _free_text(value: str) -> str:
    _check_characters(value)
    return _bounded(value, MAX_FREE_TEXT)


def _identifier(value: str) -> str:
    if not is_identifier(value):
        raise ValueError(
            f"An identifier is 1 to {MAX_IDENTIFIER_LENGTH} letters, digits, dots, colons, "
            "dashes or underscores, and starts with a letter or a digit."
        )
    return value


CleanText = Annotated[str, AfterValidator(clean_text)]
"""Stripped, non-blank text without NUL bytes or lone surrogates."""

Identifier = Annotated[str, AfterValidator(_identifier)]
"""A short, URL-safe word: letters, digits and `._:-`, starting with a letter or a digit."""

LongText = Annotated[str, AfterValidator(_long_text)]
"""Like `CleanText`, for a comment or a piece of evidence: up to 50,000 characters."""

FreeText = Annotated[str, AfterValidator(_free_text)]
"""Text that may be blank (a description), at most 50,000 characters, never a NUL byte or a lone
surrogate."""

Labels = Annotated[list[CleanText], Field(max_length=MAX_LABELS)]
"""At most 50 labels."""

Drafts = Field(max_length=MAX_ITEMS)
"""The bound of a list of criteria or subtasks drafted with a task."""


class Strict(BaseModel):
    """A request body: a field nobody declared (`via`, `actor`, `created_by`) is refused."""

    model_config = ConfigDict(extra="forbid")
