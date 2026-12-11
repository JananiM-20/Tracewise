from tests.test_cases_api import api_env  # noqa: F401


def test_step2b_candidate_messages_and_indicators_backend_roundtrip(api_env) -> None:
    client = api_env["client"]
    headers_a = {"Authorization": f"Bearer {api_env['token_a']}"}
    headers_b = {"Authorization": f"Bearer {api_env['token_b']}"}

    # 1. Create test case with Step 1/2B additive incident_data fields
    create_resp = client.post(
        "/api/v1/cases",
        headers=headers_a,
        json={
            "title": "My Instagram was hacked, password changed",
            "status": "Under Review",
            "category": "account_compromise",
            "report_generated": True,
            "incident_data": {
                "category": "account_compromise",
                "description": "My Instagram was hacked, password changed, and spam messages were sent to friends.",
                "affectedService": "Instagram",
                "unusualActivityObserved": "password_changed",
                "observedIndicators": ["password_changed", "messages_sent"],
                "suspectIdentifiers": "@fake_handle_99",
                "evidenceFiles": [],
            },
        },
    )
    assert create_resp.status_code == 201, create_resp.text
    case_id = create_resp.json()["id"]

    # 2. Replace case messages with exact CaseMessagesReplaceRequest shape holding pendingCandidates
    candidates_payload = [
        {
            "id": "cand-1",
            "label": "Account access / unusual activity",
            "targetField": "unusualActivityObserved",
            "value": "unknown",
            "displayValue": "Suspected unauthorised access (suspected / unconfirmed)",
            "mode": "set_field",
            "epistemic": "suspected",
            "sourceClause": "I suspect someone accessed my account",
            "status": "unknown",
        },
        {
            "id": "cand-2",
            "label": "Affected account or service",
            "targetField": "affectedService",
            "value": "Instagram",
            "displayValue": "Instagram",
            "mode": "set_field",
            "epistemic": "confirmed",
            "sourceClause": "My Instagram was hacked",
            "status": "confirmed",
        },
        {
            "id": "cand-3",
            "label": "Additional suspicious activity",
            "targetField": "observedIndicators",
            "value": "messages_sent",
            "displayValue": "Messages or posts sent without knowledge",
            "mode": "add_indicator",
            "epistemic": "confirmed",
            "sourceClause": "and spam messages were sent to friends",
            "status": "confirmed",
        },
        {
            "id": "cand-4",
            "label": "Payment method",
            "targetField": "paymentMethod",
            "value": "p2p_app",
            "displayValue": "UPI / Payment App",
            "mode": "set_field",
            "epistemic": "confirmed",
            "sourceClause": "it was through UPI",
            "status": "rejected",
        },
    ]

    put_resp = client.put(
        f"/api/v1/cases/{case_id}/messages",
        headers=headers_a,
        json={
            "messages": [
                {
                    "role": "user",
                    "content": "My Instagram was hacked, password changed, and spam messages were sent to friends.",
                    "sequence_no": 0,
                    "client_msg_id": "msg-u-1",
                    "ui_metadata": {"timestamp": "15:10"},
                },
                {
                    "role": "assistant",
                    "content": "I identified candidate detail(s) in your message.",
                    "sequence_no": 1,
                    "client_msg_id": "msg-a-1",
                    "question_id": "affectedService",
                    "ui_metadata": {
                        "timestamp": "15:10",
                        "pendingCandidates": candidates_payload,
                    },
                },
            ]
        },
    )
    assert put_resp.status_code == 200, put_resp.text
    saved_msgs = put_resp.json()
    assert len(saved_msgs) == 2
    assert saved_msgs[1]["ui_metadata"]["pendingCandidates"] == candidates_payload

    # 3. Verify GET /api/v1/cases/{id} restores exact candidates & incident_data cleanly
    detail_resp = client.get(f"/api/v1/cases/{case_id}", headers=headers_a)
    assert detail_resp.status_code == 200
    detail = detail_resp.json()
    assert detail["incident_data"]["observedIndicators"] == [
        "password_changed",
        "messages_sent",
    ]
    assert detail["incident_data"]["suspectIdentifiers"] == "@fake_handle_99"
    restored_candidates = detail["messages"][1]["ui_metadata"]["pendingCandidates"]
    assert [c["status"] for c in restored_candidates] == [
        "unknown",
        "confirmed",
        "confirmed",
        "rejected",
    ]

    # 4. Enforce RLS isolation: User B cannot read User A's candidate messages or case
    rls_resp = client.get(f"/api/v1/cases/{case_id}", headers=headers_b)
    assert rls_resp.status_code == 404
