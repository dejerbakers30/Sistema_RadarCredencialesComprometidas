# audit.py
from datetime import datetime
from ipaddress import IPv4Address, IPv6Address
from uuid import UUID

from pydantic import BaseModel, ConfigDict, field_validator


class AuditLogRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    ts: datetime
    tz: str
    usuario_email: str | None
    modulo: str
    accion: str
    entidad: str | None
    entidad_id: str | None
    resultado: str
    ip_origen: str | None = None
    user_agent: str | None = None
    detalle: dict | None
    hash_anterior: str | None = None
    hash_actual: str

    @field_validator("ip_origen", mode="before")
    @classmethod
    def _coerce_ip(cls, v):
        if isinstance(v, (IPv4Address, IPv6Address)):
            return str(v)
        return v


class AuditLogWrite(BaseModel):
    modulo: str
    accion: str
    resultado: str
    entidad: str | None = None
    entidad_id: str | None = None
    usuario_id: UUID | None = None
    usuario_email: str | None = None
    ip_origen: str | None = None
    user_agent: str | None = None
    detalle: dict | None = None
