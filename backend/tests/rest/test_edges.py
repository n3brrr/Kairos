"""Text that arrives from a client is cleaned or refused before the domain sees it."""

import pytest
from pydantic import BaseModel, ValidationError

from kairos.adapters.http.edges import CleanText, FreeText, Identifier, clean_text


class Body(BaseModel):
    text: CleanText
    ident: Identifier = "x"


class FreeBody(BaseModel):
    free: FreeText


def test_surrounding_whitespace_is_stripped():
    assert clean_text("  hello  ") == "hello"


def test_an_emoji_and_inner_spaces_are_kept():
    assert clean_text("fix 🐛 now") == "fix 🐛 now"


@pytest.mark.parametrize("value", ["", "   ", "\n\t "])
def test_blank_text_is_refused(value: str):
    with pytest.raises(ValueError, match="blank"):
        clean_text(value)


@pytest.mark.parametrize("value", ["a\x00b", "\x00", "ok\x00"])
def test_a_nul_byte_is_refused(value: str):
    with pytest.raises(ValueError, match="NUL"):
        clean_text(value)


@pytest.mark.parametrize("value", ["\ud800", "a\udfffb", "ok\ud83d"])
def test_a_lone_surrogate_is_refused(value: str):
    with pytest.raises(ValueError, match="surrogate"):
        clean_text(value)


def test_a_valid_surrogate_pair_is_just_an_emoji():
    assert clean_text("\U0001f41b") == "\U0001f41b"


def test_the_clean_text_type_applies_the_rules_in_a_model():
    assert Body(text="  hi ").text == "hi"
    for bad in ("", "a\x00", "\ud800"):
        with pytest.raises(ValidationError):
            Body(text=bad)


@pytest.mark.parametrize("value", ["t1", "KAI-12", "a" * 128, "uuid-0123_abc.def:9"])
def test_a_plain_identifier_is_accepted(value: str):
    assert Body(text="x", ident=value).ident == value


@pytest.mark.parametrize(
    "value",
    [
        *["", "   ", "t 1", "t\t1", "t\n1", "a" * 129, "a\x00b", "\ud800", " t1", "t1 "],
        "t1\n",  # a `$` anchor would let a trailing newline through
        *["a/b", "a\\b", "a?b", "a#b", "a%b", ".", "..", ".hidden", "-lead", ":lead"],
        *["t​1", "t\x071", "\x1b[31m", "café", "t 1"],
    ],
)
def test_an_identifier_must_be_one_short_word(value: str):
    with pytest.raises(ValidationError):
        Body(text="x", ident=value)


def test_free_text_may_be_blank_and_is_kept_as_written():
    assert FreeBody(free="").free == ""
    assert FreeBody(free="  two  spaces\n").free == "  two  spaces\n"


@pytest.mark.parametrize("value", ["a\x00b", "\ud800"])
def test_free_text_still_refuses_what_cannot_be_stored(value: str):
    with pytest.raises(ValidationError):
        FreeBody(free=value)
