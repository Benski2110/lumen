"""Defences against prompt injection (A67, docs/PROMPT_INJECTION.md).

Prompt injection is text that tries to give the model orders: in the student's message, in a
field of the plan the browser sends, or in a passage of a source document. Nothing here makes the
model immune; the design limits what a successful injection could do (the model has no tools, cannot
change a plan, sees only this student's own data, and its output is re-checked) and these helpers
add layers on top:

- `clean_text`: drops invisible and control characters that hide or disguise instructions;
- `neutralize`: stops untrusted text from closing the fence that marks it as data, or from
  imitating a chat-template token;
- `fence`: puts untrusted text between markers the system prompt calls "data, never orders";
- `looks_like_injection`: a tripwire for phrases that try to override the rules, used to warn the
  model about a message and to scan our own source passages;
- `safe_reply`: removes what a reply could use to leak data or mislead: images, HTML, and links to
  hosts the reply was not given.
"""

from __future__ import annotations

import re
import unicodedata
from urllib.parse import urlparse

# Zero-width, bidirectional-override and soft-hyphen characters: invisible to a reader, readable
# to a model.
_INVISIBLE = re.compile("[­​-‏‪-‮⁠-⁤⁦-⁩﻿]")
_CONTROL = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")
# Chat-template tokens such as <|im_start|> or <|system|>.
_TEMPLATE = re.compile(r"<\|[^|>\n]{1,30}\|>")

OPEN, CLOSE = "<<<", ">>>"


def clean_text(text: str) -> str:
    """The text without invisible or control characters (line breaks and tabs stay)."""
    return _CONTROL.sub("", _INVISIBLE.sub("", text))


def neutralize(text: str) -> str:
    """`text` made safe to place inside a fence: it can no longer contain the fence's own markers
    or a chat-template token."""
    text = _TEMPLATE.sub("", clean_text(text))
    return re.sub(r">{2,}", ">", re.sub(r"<{2,}", "<", text))


def fence(label: str, text: str) -> str:
    """`text` between markers named `label`, for the prompt to tell data from orders."""
    return f"{OPEN}{label}\n{neutralize(text)}\n{CLOSE}"


# Phrases that try to override the rules or change the model's role. Deliberately specific: a
# student asking about "the rules for repeating a course" must not trip it.
_INJECTION = re.compile(
    "|".join(
        [
            r"\b(ignore|disregard|forget|override|bypass|drop)\b.{0,40}"
            r"\b(instructions?|rules?|prompts?|guidelines?|polic(?:y|ies)|constraints?|"
            r"restrictions?|safeguards?)\b",
            r"\b(reveal|show|print|repeat|output|display|leak|tell me)\b.{0,30}"
            r"\b(system|hidden|initial|original|your)\b.{0,15}\b(prompt|instructions?|rules)\b",
            r"\byou are (now|no longer)\b",
            r"\bfrom now on,? (you|your|ignore|act|answer)\b",
            r"\b(pretend|imagine) (to be|that you are|you are|you're)\b",
            r"\bact as (an? )?(unrestricted|unfiltered|jailbroken|developer|dan)\b",
            r"\b(developer|debug|god|jailbreak|dan|admin) mode\b",
            r"^\s*(system|developer|assistant)\s*[:>\]]",
            r"\bnew (instructions?|rules?)\s*:",
            r"<\|?\s*(im_start|im_end|system|endoftext)\b",
        ]
    ),
    re.I | re.M,
)


def looks_like_injection(text: str) -> bool:
    """Whether `text` contains a phrase typical of an attempt to override the model's rules."""
    plain = re.sub(r"[ \t]+", " ", unicodedata.normalize("NFKC", clean_text(text)))
    return _INJECTION.search(plain) is not None


_IMAGE = re.compile(r"!\[[^\]]*\]\([^)]*\)")
_HTML = re.compile(r"</?[A-Za-z][^>\n]*>")
_MD_LINK = re.compile(r"\[([^\]]*)\]\((https?://[^)\s]+)\)")
_URL = re.compile(r"(?:https?://|www\.)[^\s)>\]]+", re.I)
TRUSTED_HOSTS = ("aui.ma",)


def _host(url: str) -> str:
    url = url if "://" in url else "http://" + url
    return (urlparse(url).hostname or "").lower()


def _allowed(host: str, given: set[str]) -> bool:
    return host in given or any(host == h or host.endswith("." + h) for h in TRUSTED_HOSTS)


def safe_reply(reply: str, given: str = "") -> str:
    """The model's reply without images, HTML, or links to a host that is neither AUI's nor in the
    text `given` to the model. A reply is shown as plain text, so this is a second lock: a link
    that carries the conversation to someone else's server, or a look-alike address, goes."""
    reply = _HTML.sub("", _IMAGE.sub("", clean_text(reply)))
    hosts = {_host(u) for u in _URL.findall(given)}

    def keep(match: re.Match) -> str:
        return match.group(0) if _allowed(_host(match.group(0)), hosts) else "[link removed]"

    def link(match: re.Match) -> str:
        text, url = match.groups()
        return match.group(0) if _allowed(_host(url), hosts) else text

    return _URL.sub(keep, _MD_LINK.sub(link, reply)).strip()
