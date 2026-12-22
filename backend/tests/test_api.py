"""Smoke tests for the core API contract and the chatbot."""


def test_health(client):
    assert client.get("/api/health").json() == {"status": "ok"}


def test_seed_data(client):
    assert len(client.get("/api/doctors").json()) == 3
    ids = {p["id"] for p in client.get("/api/patients").json()}
    assert {"p-demo-1", "p-demo-2"} <= ids


def test_register_patient_and_validation(client):
    ok = client.post("/api/register-patient", json={"name": "Test User", "age": 30, "gender": "Female"})
    assert ok.status_code == 201
    assert ok.json()["name"] == "Test User"
    bad = client.post("/api/register-patient", json={"name": "", "age": 200, "gender": "x"})
    assert bad.status_code == 422


def test_vitals(client):
    vitals = client.get("/api/patients/p-demo-1/vitals").json()
    assert len(vitals) == 14
    assert "systolic" in vitals[0]


def test_tenant_isolation(client):
    res = client.get("/api/patients/p-demo-1/vitals", headers={"X-Clinic-Id": "other-clinic"})
    assert res.status_code == 404


def test_upload_rejects_non_pdf(client):
    res = client.post(
        "/api/upload-lab-report",
        data={"patient_id": "p-demo-1", "lab_worker_id": "lw-demo-1"},
        files={"file": ("fake.pdf", b"this is not a pdf", "application/pdf")},
    )
    assert res.status_code == 400


def test_queue_audit_and_close_flow(client):
    sent = client.post("/api/send-to-doctor", json={"lab_report_id": "lr-demo-1", "doctor_id": "d-demo-1"})
    assert sent.status_code == 200
    assert sent.json()["report"]["status"] == "Sent to Doctor"

    queue = client.get("/api/doctor/d-demo-1/queue").json()
    assert queue[0]["lab_report"]["id"] == "lr-demo-1"

    log = client.post("/api/doctor/d-demo-1/open-patient/p-demo-1").json()
    assert log["action"] == "VIEWED_PATIENT"
    assert log["ip_address"] == "127.0.0.1"

    assert client.post("/api/doctor/close-queue/d-demo-1").json()["cleared"] == 1
    assert len(client.get("/api/audit-logs/d-demo-1").json()) >= 1


def test_pdf_endpoints(client):
    lab = client.get("/api/lab-reports/lr-demo-1/pdf")
    assert lab.headers["content-type"] == "application/pdf"
    assert lab.content.startswith(b"%PDF")
    rx = client.get("/api/generate-prescription/p-demo-1")
    assert rx.headers["content-type"] == "application/pdf"
    assert rx.content.startswith(b"%PDF")


def _chat(client, text):
    messages = []
    with client.websocket_connect("/ws/chat/p-demo-1") as ws:
        ws.send_json({"type": "user_message", "text": text})
        for _ in range(4):  # typing, assistant_message, optional handoff_notice
            msg = ws.receive_json()
            messages.append(msg)
            if msg["type"] == "handoff_notice" or (msg["type"] == "assistant_message" and not msg["handoff"]):
                break
    return next(m for m in messages if m["type"] == "assistant_message"), messages


def test_chat_handoff_on_human_request(client):
    reply, messages = _chat(client, "I want to talk to a human")
    assert reply["handoff"] is True
    assert "confidence" not in str(messages).lower()


def test_chat_emergency_forces_handoff(client):
    reply, _ = _chat(client, "I have chest pain and cannot breathe")
    assert reply["handoff"] is True


def test_chat_normal_diagnosis_does_not_leak_confidence(client):
    reply, messages = _chat(client, "I have a fever, body ache and chills")
    assert reply["handoff"] is False
    assert "confidence" not in str(messages).lower()