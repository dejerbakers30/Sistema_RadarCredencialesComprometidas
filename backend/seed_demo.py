"""Seeder idempotente para poblar todos los módulos del sistema con datos demostrativos."""
from __future__ import annotations

import hashlib
from datetime import UTC, datetime, timedelta

from sqlalchemy import func, select, text

from app.core.security import hash_password
from app.db.models.audit import AuditLog
from app.db.models.leak import LeakEstado, LeakHit, LeakSeveridad
from app.db.models.notification import Notificacion
from app.db.models.reset import Reset, ResetMetodo, ResetResultado
from app.db.models.source import DominioMonitoreado, Fuente
from app.db.models.user import Role, Usuario
from app.db.session import session_scope
from app.services.audit import verify_chain, write_audit


def _canon(tag: str) -> str:
    return hashlib.sha256(f"radar-demo-seed:{tag}".encode("utf-8")).hexdigest()


def run_seed() -> None:
    now = datetime.now(UTC)
    with session_scope() as db:
        roles = {r.nombre: r for r in db.execute(select(Role)).scalars().all()}
        admin = db.execute(select(Usuario).where(Usuario.email == "admin@example.com")).scalar_one_or_none()

        # 1. Usuarios de ejemplo (sin alterar admin existente)
        demo_users = [
            ("analista.soc@example.com", "Sofía Vargas (SOC)", "soc_analyst", True),
            ("auditor@example.com", "Mateo Paredes (Auditor)", "auditor", True),
            ("laura.mendez@example.com", "Laura Méndez", "end_user", True),
            ("diego.salazar@example.com", "Diego Salazar", "end_user", False),
        ]
        created_users = 0
        for email, nombre, rol_name, activo in demo_users:
            if not db.execute(select(Usuario).where(Usuario.email == email)).scalar_one_or_none():
                role = roles.get(rol_name)
                if role:
                    db.add(
                        Usuario(
                            email=email,
                            nombre=nombre,
                            rol_id=role.id,
                            password_hash=hash_password("DemoUser1234!"),
                            activo=activo,
                            mfa_enabled=False,
                        )
                    )
                    created_users += 1
        db.flush()

        # 2. Fuentes y dominios monitoreados (sincronizar secuencias por si hubo inserts manuales)
        db.execute(text("SELECT setval(pg_get_serial_sequence('fuentes', 'id'), COALESCE((SELECT MAX(id) FROM fuentes), 1))"))
        db.execute(text("SELECT setval(pg_get_serial_sequence('dominios_monitoreados', 'id'), COALESCE((SELECT MAX(id) FROM dominios_monitoreados), 1))"))
        demo_sources = [
            ("HIBP v3 Enterprise", "hibp", "https://haveibeenpwned.com/api/v3", True, 0.6),
            ("DarkWeb Paste Monitor", "paste", "https://monitor.local/pastes", True, 1.0),
            ("Internal Credential Scanner", "internal", "http://scanner.local/v1", False, 2.0),
        ]
        sources_map: dict[str, Fuente] = {}
        for nombre, tipo, endpoint, activa, rps in demo_sources:
            src = db.execute(select(Fuente).where(Fuente.nombre == nombre)).scalar_one_or_none()
            if not src:
                src = Fuente(
                    nombre=nombre,
                    tipo=tipo,
                    endpoint=endpoint,
                    activa=activa,
                    rate_limit_rps=rps,
                    ultima_consulta=now - timedelta(hours=2),
                )
                db.add(src)
                db.flush()
            sources_map[nombre] = src

        demo_domains = [
            ("empresa.test", "Corporación Demo S.A.", True, True),
            ("corp-unt.test", "Unidad Académica UNT", True, True),
            ("example.com", "Dominio de Pruebas", True, False),
        ]
        for dom, org, activo, verificado in demo_domains:
            if not db.execute(select(DominioMonitoreado).where(DominioMonitoreado.dominio == dom)).scalar_one_or_none():
                db.add(
                    DominioMonitoreado(
                        dominio=dom,
                        organizacion=org,
                        activo=activo,
                        verificado_hibp=verificado,
                    )
                )

        # 3. Filtraciones (LeakHit) distribuidas en últimos 20 días + reincidentes
        src_hibp = sources_map["HIBP v3 Enterprise"]
        src_paste = sources_map["DarkWeb Paste Monitor"]
        leak_specs = [
            ("laura.mendez@empresa.test", "LinkedIn_2021", "linkedin.com", 1, LeakSeveridad.critica, LeakEstado.contenido, "Crítico", ["Passwords", "Emails"], src_hibp.id),
            ("laura.mendez@empresa.test", "StealerLogs_2025", "portal.empresa.test", 4, LeakSeveridad.critica, LeakEstado.nuevo, "Crítico", ["Passwords", "SessionTokens"], src_paste.id),
            ("diego.salazar@empresa.test", "Collection_1", "varios.net", 2, LeakSeveridad.alta, LeakEstado.contenido, "Crítico", ["Passwords", "Emails"], src_hibp.id),
            ("diego.salazar@empresa.test", "Adobe_2013", "adobe.com", 9, LeakSeveridad.media, LeakEstado.falso_positivo, "Bajo", ["Emails", "PasswordHints"], src_hibp.id),
            ("analista.soc@empresa.test", "AntiPublic_Combo", "foro.dark", 3, LeakSeveridad.alta, LeakEstado.contenido, "Medio", ["Passwords", "Usernames"], src_paste.id),
            ("sofia.castro@empresa.test", "Dropbox_2012", "dropbox.com", 5, LeakSeveridad.media, LeakEstado.resuelto, "Medio", ["Passwords", "Emails"], src_hibp.id),
            ("carlos.ruiz@example.com", "Naz.API_2023", "cloud.example.com", 6, LeakSeveridad.critica, LeakEstado.nuevo, "Crítico", ["Passwords", "APIKeys"], src_paste.id),
            ("carlos.ruiz@example.com", "Collection_1", "varios.net", 12, LeakSeveridad.alta, LeakEstado.contenido, "Crítico", ["Passwords", "Emails"], src_hibp.id),
            ("maria.gomez@example.com", "Canva_2019", "canva.com", 7, LeakSeveridad.baja, LeakEstado.falso_positivo, "Bajo", ["Emails", "Names"], src_hibp.id),
            ("juan.perez@example.com", "StealerLogs_2025", "vpn.example.com", 8, LeakSeveridad.critica, LeakEstado.nuevo, "Crítico", ["Passwords", "Cookies"], src_paste.id),
            ("elena.torres@corp-unt.test", "LinkedIn_2021", "linkedin.com", 10, LeakSeveridad.media, LeakEstado.contenido, "Medio", ["Emails", "JobTitles"], src_hibp.id),
            ("miguel.ramos@corp-unt.test", "AntiPublic_Combo", "mail.corp-unt.test", 11, LeakSeveridad.alta, LeakEstado.nuevo, "Crítico", ["Passwords", "Emails"], src_paste.id),
            ("lucia.vega@empresa.test", "Dropbox_2012", "dropbox.com", 14, LeakSeveridad.baja, LeakEstado.resuelto, "Bajo", ["Emails"], src_hibp.id),
            ("pedro.silva@empresa.test", "StealerLogs_2025", "sso.empresa.test", 15, LeakSeveridad.critica, LeakEstado.contenido, "Crítico", ["Passwords", "Emails"], src_paste.id),
            ("andrea.lopez@corp-unt.test", "Canva_2019", "canva.com", 18, LeakSeveridad.baja, LeakEstado.nuevo, "Bajo", ["Emails", "Usernames"], src_hibp.id),
        ]

        created_leaks: list[LeakHit] = []
        for idx, (email, breach, dom, days_ago, sev, estado, score, datos, fuente_id) in enumerate(leak_specs):
            h = _canon(f"leak-{idx}-{email}-{breach}")
            existing = db.execute(select(LeakHit).where(LeakHit.hash_canonico == h)).scalar_one_or_none()
            if existing:
                continue
            det_dt = now - timedelta(days=days_ago, hours=idx % 6)
            cont_dt = det_dt + timedelta(minutes=12 + idx * 3) if estado == LeakEstado.contenido else None
            hit = LeakHit(
                email_corporativo=email,
                breach_origen=breach,
                breach_dominio=dom,
                fecha_breach=(det_dt - timedelta(days=30)).date(),
                fecha_deteccion=det_dt,
                severidad=sev,
                fuente_id=fuente_id,
                fuente_detalle="Seed demostrativo",
                datos_expuestos=datos,
                estado=estado,
                fecha_contencion=cont_dt,
                hash_canonico=h,
                score_riesgo=score,
            )
            db.add(hit)
            created_leaks.append(hit)
        db.flush()

        # 4. Contenciones (Resets)
        reset_results = [ResetResultado.exitoso, ResetResultado.exitoso, ResetResultado.fallido, ResetResultado.pendiente, ResetResultado.reintento]
        created_resets = 0
        for idx, hit in enumerate(created_leaks[:8]):
            res_val = reset_results[idx % len(reset_results)]
            db.add(
                Reset(
                    leak_hit_id=hit.id,
                    usuario_ejecutor=admin.id if admin else None,
                    timestamp=hit.fecha_deteccion + timedelta(minutes=10),
                    metodo=ResetMetodo.automatico if idx % 2 == 0 else ResetMetodo.manual,
                    resultado=res_val,
                    idp_respuesta={"provider": "generic_webhook", "status": res_val.value},
                    intentos=1 if res_val == ResetResultado.exitoso else 2,
                    error_detalle="Timeout temporal del IdP" if res_val in (ResetResultado.fallido, ResetResultado.reintento) else None,
                )
            )
            created_resets += 1

        # 5. Notificaciones
        canales = ["email", "slack", "teams"]
        estados_notif = ["enviado", "enviado", "pendiente", "fallido"]
        created_notifs = 0
        for idx, hit in enumerate(created_leaks[:9]):
            canal = canales[idx % len(canales)]
            est = estados_notif[idx % len(estados_notif)]
            db.add(
                Notificacion(
                    leak_hit_id=hit.id,
                    destinatario=hit.email_corporativo if canal == "email" else f"#soc-alerts ({canal})",
                    canal=canal,
                    plantilla="alerta_credencial_comprometida",
                    enviado_en=(hit.fecha_deteccion + timedelta(minutes=5)) if est == "enviado" else None,
                    estado=est,
                    error_detalle="Webhook rechazado (502)" if est == "fallido" else None,
                )
            )
            created_notifs += 1

        # 6. Eventos de auditoría usando write_audit (mantiene cadena SHA-256 íntegra)
        audit_count = db.execute(select(func.count(AuditLog.id))).scalar() or 0
        created_audits = 0
        if audit_count < 15:
            sample_events = [
                ("leaks", "ingest", "ok", "leak_hit", {"rol": "admin", "origen": "HIBP v3 Enterprise", "nuevos": len(created_leaks)}),
                ("resets", "contain", "ok", "reset", {"rol": "soc_analyst", "metodo": "automatico", "resultado": "exitoso"}),
                ("reports", "generate", "ok", "report", {"rol": "admin", "tipo": "ejecutivo", "formato": "xlsx"}),
                ("sources", "sync", "ok", "fuente", {"rol": "admin", "fuente": "HIBP v3 Enterprise"}),
                ("users", "create", "ok", "usuario", {"rol": "admin", "usuario_creado": "analista.soc@empresa.test"}),
            ]
            for mod, acc, res, ent, det in sample_events:
                write_audit(
                    db,
                    modulo=mod,
                    accion=acc,
                    resultado=res,
                    entidad=ent,
                    usuario_id=admin.id if admin else None,
                    usuario_email=admin.email if admin else "admin@example.com",
                    ip_origen="127.0.0.1",
                    user_agent="RadarSeeder/1.0",
                    detalle=det,
                )
                created_audits += 1

        db.flush()
        chain_check = verify_chain(db)
        print(
            f"[OK] Seeder ejecutado: +{created_users} usuarios, +{len(created_leaks)} filtraciones, "
            f"+{created_resets} contenciones, +{created_notifs} notificaciones, +{created_audits} auditorías. "
            f"Cadena íntegra: {chain_check['ok']} (total={chain_check['total']})"
        )


if __name__ == "__main__":
    run_seed()
