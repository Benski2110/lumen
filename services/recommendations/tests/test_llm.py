import httpx
import pytest

from recommendations import llm as llm_module
from recommendations.llm import LLMUnavailable, OllamaLLM


def fake_post(handler):
    """Route httpx.post/get through a handler, as if Ollama answered."""
    transport = httpx.MockTransport(handler)

    def call(method):
        def run(url, **kw):
            kw.pop("timeout", None)
            with httpx.Client(transport=transport) as client:
                return client.request(method, url, **kw)

        return run

    return call("POST"), call("GET")


def test_complete_sends_a_json_chat_request_and_returns_the_reply(monkeypatch):
    seen = {}

    def handler(request):
        seen["url"] = str(request.url)
        seen["body"] = request.read().decode()
        return httpx.Response(
            200, json={"message": {"role": "assistant", "content": '{"picks": []}'}}
        )

    post, _ = fake_post(handler)
    monkeypatch.setattr(llm_module.httpx, "post", post)
    out = OllamaLLM("http://ollama:11434/", "llama3.2:3b").complete("be brief", "hello")
    assert out == '{"picks": []}'
    assert seen["url"] == "http://ollama:11434/api/chat"
    assert '"format":"json"' in seen["body"].replace(" ", "")
    assert '"stream":false' in seen["body"].replace(" ", "")
    assert "llama3.2:3b" in seen["body"] and "be brief" in seen["body"]
    assert "keep_alive" not in seen["body"]  # Ollama's default unless configured


def test_keep_alive_is_sent_when_configured(monkeypatch):
    seen = {}

    def handler(request):
        seen["body"] = request.read().decode()
        return httpx.Response(200, json={"message": {"content": "{}"}})

    post, _ = fake_post(handler)
    monkeypatch.setattr(llm_module.httpx, "post", post)
    OllamaLLM("http://ollama:11434", "m", keep_alive="30s").complete("s", "p")
    assert '"keep_alive":"30s"' in seen["body"].replace(" ", "")


@pytest.mark.parametrize(
    "handler",
    [
        lambda r: httpx.Response(500),
        lambda r: httpx.Response(200, json={"unexpected": True}),
        lambda r: httpx.Response(200, text="not json"),
    ],
)
def test_bad_answers_are_llm_unavailable(monkeypatch, handler):
    post, _ = fake_post(handler)
    monkeypatch.setattr(llm_module.httpx, "post", post)
    with pytest.raises(LLMUnavailable):
        OllamaLLM("http://ollama:11434", "m").complete("s", "p")


def test_unreachable_ollama_is_llm_unavailable():
    # Nothing listens on this port.
    with pytest.raises(LLMUnavailable):
        OllamaLLM("http://127.0.0.1:9", "m", timeout=1).complete("s", "p")


def test_available_needs_the_model_to_be_pulled(monkeypatch):
    def tags(models):
        return lambda r: httpx.Response(200, json={"models": [{"name": m} for m in models]})

    for models, model, expected in [
        (["llama3.2:3b"], "llama3.2:3b", True),
        (["qwen2.5:7b"], "llama3.2:3b", False),
        (["mistral:latest"], "mistral", True),
    ]:
        _, get = fake_post(tags(models))
        monkeypatch.setattr(llm_module.httpx, "get", get)
        assert OllamaLLM("http://ollama:11434", model).available() is expected

    monkeypatch.undo()
    assert OllamaLLM("http://127.0.0.1:9", "m").available() is False
