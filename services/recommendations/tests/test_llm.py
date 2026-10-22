import httpx
import pytest

from recommendations import llm as llm_module
from recommendations.llm import HostedLLM, LLMUnavailable

URL = "https://api.example.com/openai/v1"


def fake_post(monkeypatch, handler):
    """Route httpx.post through a handler, as if the provider answered."""
    transport = httpx.MockTransport(handler)

    def run(url, **kw):
        kw.pop("timeout", None)
        with httpx.Client(transport=transport) as client:
            return client.request("POST", url, **kw)

    monkeypatch.setattr(llm_module.httpx, "post", run)


def reply(content):
    return httpx.Response(200, json={"choices": [{"message": {"content": content}}]})


def test_complete_sends_a_json_chat_request_and_returns_the_reply(monkeypatch):
    seen = {}

    def handler(request):
        seen["url"] = str(request.url)
        seen["auth"] = request.headers["authorization"]
        seen["body"] = request.read().decode().replace(" ", "")
        return reply('{"picks": []}')

    fake_post(monkeypatch, handler)
    out = HostedLLM(URL + "/", "some-model", "key-1").complete("bebrief", "hello")
    assert out == '{"picks": []}'
    assert seen["url"] == URL + "/chat/completions"
    assert seen["auth"] == "Bearer key-1"
    assert '"response_format":{"type":"json_object"}' in seen["body"]
    assert '"some-model"' in seen["body"] and "bebrief" in seen["body"]


def test_chat_is_plain_text(monkeypatch):
    seen = {}

    def handler(request):
        seen["body"] = request.read().decode()
        return reply("Hello")

    fake_post(monkeypatch, handler)
    out = HostedLLM(URL, "m", "k").chat("s", [{"role": "user", "content": "hi"}])
    assert out == "Hello"
    assert "response_format" not in seen["body"]


@pytest.mark.parametrize(
    "handler",
    [
        lambda r: httpx.Response(500),
        lambda r: httpx.Response(429, json={"error": {"message": "rate limit"}}),
        lambda r: httpx.Response(200, json={"unexpected": True}),
        lambda r: httpx.Response(200, json={"choices": []}),
        lambda r: httpx.Response(200, text="not json"),
    ],
)
def test_bad_answers_are_llm_unavailable(monkeypatch, handler):
    fake_post(monkeypatch, handler)
    with pytest.raises(LLMUnavailable):
        HostedLLM(URL, "m", "k").complete("s", "p")


def test_without_a_key_nothing_is_sent(monkeypatch):
    def handler(request):
        raise AssertionError("no request without a key")

    fake_post(monkeypatch, handler)
    llm = HostedLLM(URL, "m", None)
    assert llm.available() is False
    with pytest.raises(LLMUnavailable):
        llm.chat("s", [{"role": "user", "content": "hi"}])


def test_unreachable_provider_is_llm_unavailable():
    # Nothing listens on this port.
    with pytest.raises(LLMUnavailable):
        HostedLLM("http://127.0.0.1:9", "m", "k", timeout=1).complete("s", "p")


def test_available_with_a_key():
    assert HostedLLM(URL, "m", "k").available() is True
