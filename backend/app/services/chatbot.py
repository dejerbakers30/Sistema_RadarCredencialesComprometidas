"""Servicio de asistente inteligente (Chatbot) con datos reales y control RBAC."""
from __future__ import annotations

import json
import os
import re
from pathlib import Path
from typing import Literal

import httpx
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.rbac import load_role_permissions
from app.db.models.audit import AuditLog
from app.db.models.leak import LeakEstado, LeakHit
from app.db.models.reset import Reset, ResetResultado
from app.db.models.source import DominioMonitoreado, Fuente
from app.db.models.user import Usuario

Lang = Literal["es", "en"]

METRICS_PATH = Path(__file__).resolve().parents[2] / "data" / "metrics_results.json"


def _load_ml_metrics() -> dict | None:
    if not METRICS_PATH.exists():
        return None
    try:
        return json.loads(METRICS_PATH.read_text(encoding="utf-8"))
    except Exception:
        return None


def _detect_intent(text: str) -> str:
    q = text.lower()
    if any(w in q for w in ("hola", "buenos", "buenas", "hello", "hi ", "hey", "ayuda", "help", "que puedes", "what can")):
        return "greeting"
    if any(w in q for w in ("metric", "métrica", "precision", "precisión", "recall", "f1", "accuracy", "exactitud", "rockyou", "entrenad", "trained", "confusion", "confusión", "articulo", "artículo", "paper")):
        return "ml_metrics"
    if any(w in q for w in ("risk", "riesgo", "machine learning", "random forest", "motor", "engine", "score", "característica", "feature", "modelo", "model")) or re.search(r"\b(ia|ai)\b", q):
        return "risk_engine"
    if any(w in q for w in ("leak", "filtraci", "breach", "expuest", "expos", "critica", "crítica", "severidad", "severity")):
        return "leaks"
    if any(w in q for w in ("reset", "contencion", "contención", "contenid", "contain", "idp")):
        return "resets"
    if any(w in q for w in ("audit", "auditor", "bitacora", "bitácora", "hash", "integridad", "integrity", "log")):
        return "audit"
    if any(w in q for w in ("fuente", "source", "dominio", "domain", "hibp")):
        return "sources"
    if any(w in q for w in ("rol", "role", "permiso", "permission", "perfil", "profile", "quien soy", "who am i")):
        return "profile"
    if any(w in q for w in ("resumen", "summary", "dashboard", "panel", "estado general", "status", "kpi")):
        return "summary"
    return "unknown"


def _gather_authorized_context(db: Session, user: Usuario) -> dict:
    perms = load_role_permissions(db, user.rol.nombre)
    ctx: dict = {
        "user_name": user.nombre,
        "user_role": user.rol.nombre,
        "permissions_count": len(perms),
    }

    if ("leaks", "read") in perms or ("dashboard", "read") in perms:
        total_leaks = db.execute(select(func.count(LeakHit.id))).scalar() or 0
        nuevos = db.execute(select(func.count(LeakHit.id)).where(LeakHit.estado == LeakEstado.nuevo)).scalar() or 0
        contenidos = db.execute(select(func.count(LeakHit.id)).where(LeakHit.estado == LeakEstado.contenido)).scalar() or 0
        falsos = db.execute(select(func.count(LeakHit.id)).where(LeakHit.estado == LeakEstado.falso_positivo)).scalar() or 0
        sev_rows = db.execute(select(LeakHit.severidad, func.count(LeakHit.id)).group_by(LeakHit.severidad)).all()
        ctx["leaks"] = {
            "total": total_leaks,
            "nuevo": nuevos,
            "contenido": contenidos,
            "falso_positivo": falsos,
            "by_severity": {s.value: c for s, c in sev_rows},
        }

    if ("resets", "read") in perms or ("dashboard", "read") in perms:
        total_resets = db.execute(select(func.count(Reset.id))).scalar() or 0
        res_rows = db.execute(select(Reset.resultado, func.count(Reset.id)).group_by(Reset.resultado)).all()
        ctx["resets"] = {
            "total": total_resets,
            "by_result": {r.value: c for r, c in res_rows},
        }

    if ("audit", "read") in perms:
        total_audit = db.execute(select(func.count(AuditLog.id))).scalar() or 0
        ctx["audit"] = {"total_events": total_audit}

    if ("sources", "read") in perms:
        sources_count = db.execute(select(func.count(Fuente.id))).scalar() or 0
        domains_count = db.execute(select(func.count(DominioMonitoreado.id))).scalar() or 0
        ctx["sources"] = {"sources": sources_count, "domains": domains_count}

    if ("reports", "read") in perms:
        metrics = _load_ml_metrics()
        if metrics:
            ctx["ml_metrics"] = metrics

    return ctx


def _try_ollama(message: str, lang: Lang, context: dict) -> str | None:
    """Optional local LLM integration when CHATBOT_OLLAMA_URL is configured."""
    ollama_url = os.getenv("CHATBOT_OLLAMA_URL")
    if not ollama_url:
        return None
    model = os.getenv("CHATBOT_OLLAMA_MODEL", "llama3.2")
    lang_label = "Spanish" if lang == "es" else "English"
    system_prompt = (
        f"You are the SOC assistant of 'Radar de Credenciales Comprometidas'. "
        f"Respond concisely in {lang_label}. "
        f"Use ONLY the verified JSON context below. Never invent numbers or metrics. "
        f"If data is missing or unauthorized, say so clearly.\n"
        f"CONTEXT:\n{json.dumps(context, ensure_ascii=False)}"
    )
    try:
        resp = httpx.post(
            f"{ollama_url.rstrip('/')}/api/chat",
            json={
                "model": model,
                "stream": False,
                "messages": [
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": message},
                ],
            },
            timeout=8.0,
        )
        if resp.status_code == 200:
            content = resp.json().get("message", {}).get("content", "").strip()
            if content:
                return content
    except Exception:
        pass
    return None


def generate_chatbot_reply(db: Session, user: Usuario, message: str, lang: Lang = "es") -> tuple[str, str, dict]:
    """Genera respuesta fundamentada en datos reales y permisos RBAC."""
    intent = _detect_intent(message)
    ctx = _gather_authorized_context(db, user)

    llm_reply = _try_ollama(message, lang, ctx)
    if llm_reply:
        return llm_reply, intent, {"source": "ollama"}

    es = lang == "es"

    if intent == "greeting":
        if es:
            reply = (
                f"Hola {ctx['user_name']} (rol: {ctx['user_role']}). Puedo ayudarte a consultar "
                "el estado real de filtraciones, contenciones, bitácora de auditoría, fuentes monitoreadas "
                "y explicar el funcionamiento y métricas del motor de riesgo ML."
            )
        else:
            reply = (
                f"Hello {ctx['user_name']} (role: {ctx['user_role']}). I can help you check "
                "real-time leaks, containments, audit logs, monitored sources, and explain "
                "the ML risk engine and its evaluation metrics."
            )
        return reply, intent, {"source": "local_engine"}

    if intent == "leaks":
        leaks = ctx.get("leaks")
        if not leaks:
            reply = (
                "No cuentas con permisos de lectura sobre filtraciones (`leaks:read`)."
                if es
                else "You do not have read permissions for leaks (`leaks:read`)."
            )
            return reply, intent, {"authorized": False}
        sev_str = ", ".join(f"{k}: {v}" for k, v in leaks["by_severity"].items()) or ("sin desglose" if es else "none")
        if es:
            reply = (
                f"Actualmente hay {leaks['total']} filtraciones registradas: "
                f"{leaks['nuevo']} nuevas/pendientes, {leaks['contenido']} contenidas y "
                f"{leaks['falso_positivo']} marcadas como falso positivo. "
                f"Distribución por severidad: {sev_str}."
            )
        else:
            reply = (
                f"There are currently {leaks['total']} recorded leaks: "
                f"{leaks['nuevo']} new/pending, {leaks['contenido']} contained, and "
                f"{leaks['falso_positivo']} marked as false positive. "
                f"Severity breakdown: {sev_str}."
            )
        return reply, intent, {"authorized": True}

    if intent == "resets":
        resets = ctx.get("resets")
        if not resets:
            reply = (
                "No cuentas con permisos para consultar contenciones (`resets:read`)."
                if es
                else "You do not have permissions to query containments (`resets:read`)."
            )
            return reply, intent, {"authorized": False}
        res_str = ", ".join(f"{k}: {v}" for k, v in resets["by_result"].items()) or ("sin registros" if es else "none")
        if es:
            reply = f"Se registran {resets['total']} operaciones de contención/reset. Resultados: {res_str}."
        else:
            reply = f"There are {resets['total']} containment/reset operations recorded. Outcomes: {res_str}."
        return reply, intent, {"authorized": True}

    if intent == "risk_engine":
        if es:
            reply = (
                "El Motor de Riesgo (`RiskEngine`) evalúa contraseñas expuestas mediante 8 características "
                "(longitud, entropía de Shannon, proporción de dígitos, mayúsculas y símbolos, y detección de patrones comunes estilo RockYou) "
                "usando un clasificador `RandomForestClassifier` (100 árboles, profundidad máxima 12). "
                "Clasifica el riesgo en 'Bajo', 'Medio' o 'Crítico': si es 'Bajo', se omite el bloqueo en el IdP y se marca como falso positivo; "
                "si es 'Medio' o 'Crítico', se ejecuta la contención."
            )
        else:
            reply = (
                "The Risk Engine (`RiskEngine`) evaluates exposed passwords using 8 features "
                "(length, Shannon entropy, digit/uppercase/symbol ratios, and RockYou-style common pattern detection) "
                "with a `RandomForestClassifier` (100 trees, max depth 12). "
                "It assigns 'Bajo' (Low), 'Medio' (Medium), or 'Crítico' (Critical): 'Bajo' skips IdP blocking and marks false positive, "
                "while 'Medio' and 'Crítico' trigger containment."
            )
        return reply, intent, {"source": "local_engine"}

    if intent == "ml_metrics":
        metrics = ctx.get("ml_metrics")
        if not metrics:
            reply = (
                "No tienes permisos para consultar métricas del laboratorio IA o el archivo `metrics_results.json` no está disponible."
                if es
                else "You lack permissions to view AI Lab metrics or `metrics_results.json` is not available."
            )
            return reply, intent, {"authorized": False}
        ds = metrics.get("dataset", {})
        test_m = metrics.get("metricas_comparativas", {}).get("test", {})
        acc = test_m.get("accuracy", 0) * 100
        prec = test_m.get("precision", 0) * 100
        rec = test_m.get("recall", 0) * 100
        f1 = test_m.get("f1_score", 0) * 100
        if es:
            reply = (
                f"El modelo RandomForestClassifier evaluado sobre {ds.get('total_muestras', 10000)} contraseñas de `{ds.get('archivo', 'rockyou_sample.txt')}` "
                f"(partición estratificada 70% Train / 15% Val / 15% Test) obtuvo en el conjunto de prueba: "
                f"Accuracy {acc:.2f}%, Precisión {prec:.2f}%, Recall {rec:.2f}% y F1-Score {f1:.2f}%."
            )
        else:
            reply = (
                f"The RandomForestClassifier evaluated on {ds.get('total_muestras', 10000)} passwords from `{ds.get('archivo', 'rockyou_sample.txt')}` "
                f"(70% Train / 15% Val / 15% Test stratified split) achieved on the test set: "
                f"Accuracy {acc:.2f}%, Precision {prec:.2f}%, Recall {rec:.2f}%, and F1-Score {f1:.2f}%."
            )
        return reply, intent, {"authorized": True}

    if intent == "audit":
        audit = ctx.get("audit")
        if not audit:
            reply = (
                "No cuentas con permisos para consultar la bitácora de auditoría (`audit:read`)."
                if es
                else "You do not have permissions to query the audit log (`audit:read`)."
            )
            return reply, intent, {"authorized": False}
        if es:
            reply = (
                f"La bitácora inmutable registra actualmente {audit['total_events']} eventos encadenados con SHA-256 "
                "y bloqueo de concurrencia `pg_advisory_xact_lock`. Puedes filtrar, ver detalles, verificar la integridad "
                "y exportar a CSV desde el módulo Auditoría."
            )
        else:
            reply = (
                f"The immutable audit log currently stores {audit['total_events']} events chained with SHA-256 "
                "and `pg_advisory_xact_lock`. You can filter, inspect details, verify chain integrity, "
                "and export to CSV in the Audit Log module."
            )
        return reply, intent, {"authorized": True}

    if intent == "sources":
        sources = ctx.get("sources")
        if not sources:
            reply = (
                "No cuentas con permisos para ver fuentes monitoreadas (`sources:read`)."
                if es
                else "You do not have permissions to view monitored sources (`sources:read`)."
            )
            return reply, intent, {"authorized": False}
        if es:
            reply = f"El sistema tiene configuradas {sources['sources']} fuentes de datos y {sources['domains']} dominios monitoreados."
        else:
            reply = f"The system has {sources['sources']} configured data sources and {sources['domains']} monitored domains."
        return reply, intent, {"authorized": True}

    if intent == "profile":
        if es:
            reply = f"Estás autenticado como {ctx['user_name']} ({user.email}) con el rol `{ctx['user_role']}` y {ctx['permissions_count']} permisos efectivos."
        else:
            reply = f"You are signed in as {ctx['user_name']} ({user.email}) with role `{ctx['user_role']}` and {ctx['permissions_count']} effective permissions."
        return reply, intent, {"source": "local_engine"}

    if intent == "summary":
        parts = []
        if "leaks" in ctx:
            l = ctx["leaks"]
            parts.append(f"Filtraciones: {l['total']} ({l['nuevo']} pendientes)" if es else f"Leaks: {l['total']} ({l['nuevo']} pending)")
        if "resets" in ctx:
            parts.append(f"Contenciones: {ctx['resets']['total']}" if es else f"Containments: {ctx['resets']['total']}")
        if "audit" in ctx:
            parts.append(f"Eventos de auditoría: {ctx['audit']['total_events']}" if es else f"Audit events: {ctx['audit']['total_events']}")
        if not parts:
            reply = (
                "Tu rol actual no tiene acceso a los indicadores globales del panel."
                if es
                else "Your current role does not have access to global dashboard indicators."
            )
        else:
            prefix = "Resumen operativo actual: " if es else "Current operational summary: "
            reply = prefix + " · ".join(parts) + "."
        return reply, intent, {"authorized": bool(parts)}

    # Fallback when unknown or insufficient data
    if es:
        reply = (
            "No dispongo de información suficiente para responder esa consulta específica. "
            "Puedes preguntarme sobre: filtraciones detectadas, estado de contenciones, "
            "funcionamiento y métricas del motor de riesgo ML, bitácora de auditoría o fuentes monitoreadas."
        )
    else:
        reply = (
            "I do not have enough information to answer that specific query. "
            "You can ask me about: detected leaks, containment status, "
            "how the ML risk engine and its metrics work, audit logs, or monitored sources."
        )
    return reply, intent, {"source": "fallback"}
