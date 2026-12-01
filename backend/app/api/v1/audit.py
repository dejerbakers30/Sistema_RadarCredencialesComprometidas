# audit.py
import csv
import hmac
import io
import json
from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Depends, Header, HTTPException, Query, status
from fastapi.responses import StreamingResponse
from sqlalchemy import String, cast, or_, select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, oauth2_scheme, require_permission
from app.core.rbac import load_role_permissions
from app.core.config import settings
from app.db.models.audit import AuditLog
from app.db.models.user import Usuario
from app.db.session import get_db
from app.schemas.audit import AuditLogRead, AuditLogWrite
from app.services.audit import verify_chain, write_audit

router = APIRouter(prefix="/audit", tags=["audit"])


def require_n8n_service_token(authorization: str | None = Header(default=None)) -> None:
    configured = settings.N8N_SERVICE_TOKEN
    if configured is None or not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Autenticación de servicio requerida")
    supplied = authorization.removeprefix("Bearer ")
    if not hmac.compare_digest(supplied, configured.get_secret_value()):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Token de servicio inválido")


def require_verify_access(
    authorization: str | None = Header(default=None),
    token: Annotated[str, Depends(oauth2_scheme)] = "",
    db: Session = Depends(get_db),
) -> None:
    """Allow the n8n service token or the existing RBAC user contract."""
    configured = settings.N8N_SERVICE_TOKEN
    if (
        configured is not None
        and authorization
        and authorization.startswith("Bearer ")
        and hmac.compare_digest(
            authorization.removeprefix("Bearer "), configured.get_secret_value()
        )
    ):
        return

    user = get_current_user(token, db)
    if ("audit", "read") not in load_role_permissions(db, user.rol.nombre):
        raise HTTPException(
            status.HTTP_403_FORBIDDEN,
            f"Rol '{user.rol.nombre}' sin permiso audit:read",
        )


@router.post("/internal", response_model=AuditLogRead, status_code=status.HTTP_201_CREATED)
def write_internal_audit(
    payload: AuditLogWrite,
    db: Annotated[Session, Depends(get_db)],
    _: Annotated[None, Depends(require_n8n_service_token)],
):
    """Registra auditoría desde un orquestador confiable usando la lógica canónica."""
    return write_audit(db, **payload.model_dump())


def _apply_audit_filters(
    q_stmt,
    *,
    modulo: str | None = None,
    usuario: str | None = None,
    accion: str | None = None,
    resultado: str | None = None,
    q: str | None = None,
    desde: datetime | None = None,
    hasta: datetime | None = None,
):
    if modulo:
        q_stmt = q_stmt.where(AuditLog.modulo.ilike(f"%{modulo.strip()}%"))
    if usuario:
        q_stmt = q_stmt.where(cast(AuditLog.usuario_email, String).ilike(f"%{usuario.strip()}%"))
    if accion:
        q_stmt = q_stmt.where(AuditLog.accion.ilike(f"%{accion.strip()}%"))
    if resultado:
        q_stmt = q_stmt.where(AuditLog.resultado == resultado.strip())
    if q:
        term = f"%{q.strip()}%"
        q_stmt = q_stmt.where(
            or_(
                cast(AuditLog.usuario_email, String).ilike(term),
                AuditLog.modulo.ilike(term),
                AuditLog.accion.ilike(term),
                AuditLog.entidad.ilike(term),
                cast(AuditLog.detalle, String).ilike(term),
            )
        )
    if desde:
        q_stmt = q_stmt.where(AuditLog.ts >= desde)
    if hasta:
        q_stmt = q_stmt.where(AuditLog.ts <= hasta)
    return q_stmt


@router.get("", response_model=list[AuditLogRead])
def list_audit(
    db: Annotated[Session, Depends(get_db)],
    _: Annotated[Usuario, Depends(require_permission("audit", "read"))],
    modulo: str | None = None,
    usuario: str | None = None,
    accion: str | None = None,
    resultado: str | None = None,
    q: str | None = None,
    desde: datetime | None = None,
    hasta: datetime | None = None,
    limit: int = Query(200, le=1000),
    offset: int = Query(0, ge=0),
):
    stmt = _apply_audit_filters(
        select(AuditLog).order_by(AuditLog.id.desc()),
        modulo=modulo,
        usuario=usuario,
        accion=accion,
        resultado=resultado,
        q=q,
        desde=desde,
        hasta=hasta,
    ).limit(limit).offset(offset)
    return db.execute(stmt).scalars().all()


@router.get("/export")
def export_audit_csv(
    db: Annotated[Session, Depends(get_db)],
    _: Annotated[Usuario, Depends(require_permission("audit", "read"))],
    modulo: str | None = None,
    usuario: str | None = None,
    accion: str | None = None,
    resultado: str | None = None,
    q: str | None = None,
    desde: datetime | None = None,
    hasta: datetime | None = None,
):
    stmt = _apply_audit_filters(
        select(AuditLog).order_by(AuditLog.id.desc()),
        modulo=modulo,
        usuario=usuario,
        accion=accion,
        resultado=resultado,
        q=q,
        desde=desde,
        hasta=hasta,
    ).limit(2000)
    rows = db.execute(stmt).scalars().all()

    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow([
        "id", "ts", "tz", "usuario_email", "modulo", "accion",
        "entidad", "entidad_id", "resultado", "ip_origen", "detalle", "hash_actual",
    ])
    for r in rows:
        writer.writerow([
            r.id,
            r.ts.isoformat(),
            r.tz,
            r.usuario_email or "",
            r.modulo,
            r.accion,
            r.entidad or "",
            r.entidad_id or "",
            r.resultado,
            str(r.ip_origen) if r.ip_origen else "",
            json.dumps(r.detalle, ensure_ascii=False) if r.detalle else "",
            r.hash_actual,
        ])
    buf.seek(0)
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="audit_log.csv"'},
    )


@router.get("/verify")
def verify(
    db: Annotated[Session, Depends(get_db)],
    _: Annotated[None, Depends(require_verify_access)],
):
    return verify_chain(db)
