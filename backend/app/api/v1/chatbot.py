"""Endpoint del asistente inteligente (Chatbot por voz y texto)."""
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.api.deps import client_meta, get_current_user
from app.db.models.user import Usuario
from app.db.session import get_db
from app.services.audit import write_audit
from app.services.chatbot import generate_chatbot_reply

router = APIRouter(prefix="/chatbot", tags=["chatbot"])


class ChatbotRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=1000)
    language: Literal["es", "en"] = "es"


class ChatbotResponse(BaseModel):
    reply: str
    intent: str
    language: Literal["es", "en"]


@router.post("/ask", response_model=ChatbotResponse)
def ask_chatbot(
    payload: ChatbotRequest,
    request: Request,
    db: Annotated[Session, Depends(get_db)],
    user: Annotated[Usuario, Depends(get_current_user)],
):
    reply, intent, extra = generate_chatbot_reply(db, user, payload.message, payload.language)
    meta = client_meta(request)
    write_audit(
        db,
        modulo="chatbot",
        accion="ask",
        resultado="ok",
        entidad="chatbot",
        usuario_id=user.id,
        usuario_email=user.email,
        ip_origen=meta.get("ip"),
        user_agent=meta.get("user_agent"),
        detalle={
            "rol": user.rol.nombre,
            "language": payload.language,
            "intent": intent,
            "query_preview": payload.message[:120],
            **extra,
        },
    )
    return ChatbotResponse(reply=reply, intent=intent, language=payload.language)

