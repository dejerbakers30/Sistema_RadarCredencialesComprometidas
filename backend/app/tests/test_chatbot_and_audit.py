"""Pruebas unitarias del chatbot y filtros de auditoría."""
from datetime import datetime, timezone
from ipaddress import IPv4Address
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

from app.schemas.audit import AuditLogRead
from app.services.chatbot import _detect_intent, generate_chatbot_reply


def _make_user(rol_nombre: str = "admin"):
    return SimpleNamespace(
        id="00000000-0000-0000-0000-000000000001",
        nombre="Admin Test",
        email="admin@example.com",
        rol=SimpleNamespace(nombre=rol_nombre),
    )


def test_detect_intent_es_and_en():
    assert _detect_intent("¿Cuántas filtraciones hay?") == "leaks"
    assert _detect_intent("What is the containment status?") == "resets"
    assert _detect_intent("Explica el motor de riesgo ML") == "risk_engine"
    assert _detect_intent("What metrics does the trained model have?") == "ml_metrics"
    assert _detect_intent("Ver bitácora de auditoría") == "audit"


@patch("app.services.chatbot.load_role_permissions")
def test_chatbot_respects_rbac_for_unauthorized_role(mock_perms):
    mock_perms.return_value = set()
    db = MagicMock()
    user = _make_user("end_user")

    reply_es, intent, meta = generate_chatbot_reply(db, user, "¿Cuántas filtraciones hay?", "es")
    assert intent == "leaks"
    assert meta.get("authorized") is False
    assert "No cuentas con permisos" in reply_es

    reply_en, intent_en, meta_en = generate_chatbot_reply(db, user, "How many leaks are there?", "en")
    assert intent_en == "leaks"
    assert meta_en.get("authorized") is False
    assert "do not have read permissions" in reply_en


@patch("app.services.chatbot.load_role_permissions")
def test_chatbot_explains_ml_metrics_in_both_languages(mock_perms):
    mock_perms.return_value = {("reports", "read")}
    db = MagicMock()
    user = _make_user("admin")

    reply_es, intent_es, _ = generate_chatbot_reply(db, user, "¿Qué métricas tiene el modelo?", "es")
    assert intent_es == "ml_metrics"
    assert "RandomForestClassifier" in reply_es

    reply_en, intent_en, _ = generate_chatbot_reply(db, user, "What metrics does the model have?", "en")
    assert intent_en == "ml_metrics"
    assert "RandomForestClassifier" in reply_en


def test_audit_log_read_coerces_ip_address():
    row = SimpleNamespace(
        id=1,
        ts=datetime.now(timezone.utc),
        tz="UTC",
        usuario_email="admin@example.com",
        modulo="auth",
        accion="login",
        entidad=None,
        entidad_id=None,
        resultado="ok",
        ip_origen=IPv4Address("127.0.0.1"),
        user_agent="pytest",
        detalle=None,
        hash_anterior="GENESIS",
        hash_actual="abc123",
    )
    parsed = AuditLogRead.model_validate(row)
    assert parsed.ip_origen == "127.0.0.1"

