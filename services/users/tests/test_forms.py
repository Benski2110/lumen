"""Pre-registration forms: approving records a signed form with a verification code; denying
needs a reason; anyone with the code can check a form, and edited or withdrawn ones fail (A63)."""

from test_advising import FALL, advisor, approved, choose
from test_api import auth

FORM = {
    **FALL,
    "alternates": ["PHY1401"],
    "form": {"school": "SSE", "program": "Computer Science", "degree": "CSYS"},
}


def setup(client):
    _, student = approved(client)
    client.patch("/me", json={"name": "Sara", "student_id": "112233"}, headers=auth(student))
    adv = advisor(client)
    sid = choose(client, student, adv)
    return student, adv, f"/advisor/students/{sid}/clearance"


def test_approving_records_a_signed_form_anyone_can_check(client):
    student, adv, url = setup(client)
    [c] = client.put(url, json=FORM, headers=auth(adv)).json()
    assert c["status"] == "cleared" and c["code"] and len(c["signature"]) == 64
    p = c["payload"]
    assert (p["student"], p["courses"], p["alternates"], p["degree"]) == (
        {"name": "Sara", "student_id": "112233"},
        ["CSC1401", "MTH1304"],
        ["PHY1401"],
        "CSYS",
    )
    assert (p["mentor"]["name"], p["advisor"]["name"], p["code"]) == (
        "Amal",
        "Dr. Idrissi",
        c["code"],
    )
    assert client.get("/me/clearances", headers=auth(student)).json()[0]["code"] == c["code"]

    # No sign-in needed: the registrar checks with the code alone (any letter case).
    public = client.get(f"/forms/{c['code'].lower()}").json()
    assert public["payload"] == p and public["signature_valid"] is True
    check = client.post("/forms/verify", json={"payload": p, "signature": c["signature"]}).json()
    assert (check["authentic"], check["matches_record"]) == (True, True)


def test_an_edited_form_fails_the_check(client):
    _, adv, url = setup(client)
    [c] = client.put(url, json=FORM, headers=auth(adv)).json()
    forged = {**c["payload"], "courses": ["CSC1401", "MTH1304", "CSC3374"]}
    check = client.post(
        "/forms/verify", json={"payload": forged, "signature": c["signature"]}
    ).json()
    assert (check["authentic"], check["matches_record"]) == (False, False)
    assert check["record"]["courses"] == ["CSC1401", "MTH1304"]  # what Lumen actually approved
    assert client.get("/forms/AAAAA-AAAAA").status_code == 404


def test_withdrawn_or_replaced_forms_no_longer_match(client):
    _, adv, url = setup(client)
    [first] = client.put(url, json=FORM, headers=auth(adv)).json()
    [second] = client.put(url, json=FORM, headers=auth(adv)).json()
    assert second["code"] != first["code"]
    assert client.get(f"/forms/{first['code']}").status_code == 404
    old = {"payload": first["payload"], "signature": first["signature"]}
    check = client.post("/forms/verify", json=old).json()
    assert (check["authentic"], check["matches_record"]) == (True, False)

    client.put(url, json={**FORM, "cleared": False}, headers=auth(adv))
    assert client.get(f"/forms/{second['code']}").status_code == 404


MEETING = {"starts_at": "2026-10-27T10:00", "place": "Building 8, office 204", "note": ""}


def test_denying_needs_a_reason_and_creates_no_form(client):
    student, adv, url = setup(client)
    deny = {**FORM, "decision": "deny", "meeting": MEETING}
    assert client.put(url, json=deny, headers=auth(adv)).status_code == 422
    r = client.put(url, json={**deny, "comment": " Take MTH 2301 first. "}, headers=auth(adv))
    [c] = r.json()
    assert (c["status"], c["comment"], c["code"], c["payload"]) == (
        "denied",
        "Take MTH 2301 first.",
        None,
        None,
    )
    seen = client.get("/me/clearances", headers=auth(student)).json()
    assert seen[0]["status"] == "denied"
