import os
import subprocess
import sys
import threading
from pathlib import Path
from uuid import uuid4

try:
    import fcntl
except ImportError:
    fcntl = None  # type: ignore[assignment]
    import msvcrt

from app.ml.datasets import load_dataset, partition
from app.ml.schema import RunConfig
from app.ml.storage import list_records, now, read_json, record_path, storage_root, write_json


def _try_lock(handle) -> None:
    if fcntl is not None:
        fcntl.flock(handle, fcntl.LOCK_EX | fcntl.LOCK_NB)
    else:
        try:
            msvcrt.locking(handle.fileno(), msvcrt.LK_NBLCK, 1)
        except OSError as exc:
            raise BlockingIOError("Lock ocupado") from exc


def runs():
    items = list_records("runs")
    # Un trabajador muerto libera flock incluso si el API se reinició.
    handle = (storage_root() / "training.lock").open("a+")
    try:
        _try_lock(handle)
    except BlockingIOError:
        return items
    else:
        for index, item in enumerate(items):
            item = read_json(record_path("runs", item["id"]) / "record.json")
            items[index] = item
            if item["status"] in ("queued", "running"):
                item.update(status="interrupted", phase="Trabajador interrumpido", finished_at=now())
                write_json(record_path("runs", item["id"]) / "record.json", item)
        return items
    finally:
        handle.close()


def start_run(dataset_id: str, config: RunConfig, actor: str):
    handle = (storage_root() / "training.lock").open("a+")
    try:
        _try_lock(handle)
    except BlockingIOError as exc:
        handle.close()
        raise ValueError("Ya hay un entrenamiento activo en este servidor.") from exc
    try:
        X, y, groups, _ = load_dataset(dataset_id)
        partition(X, y, groups, config.seed, config.folds)  # falla antes de iniciar si no es viable
        identifier = str(uuid4())
        record = {"id": identifier, "dataset_id": dataset_id, "config": config.model_dump(),
                  "created_at": now(), "actor_id": actor, "status": "queued", "progress": 0,
                  "phase": "Esperando trabajador"}
        directory = record_path("runs", identifier)
        write_json(directory / "record.json", record)
        popen_kwargs: dict = {
            "cwd": Path(__file__).parents[2],
            "env": os.environ.copy(),
            "stdout": subprocess.DEVNULL,
            "stderr": subprocess.DEVNULL,
        }
        if os.name != "nt":
            popen_kwargs["pass_fds"] = (handle.fileno(),)
            popen_kwargs["start_new_session"] = True
        process = subprocess.Popen(
            [sys.executable, "-m", "app.ml.worker", identifier],
            **popen_kwargs,
        )
        threading.Thread(target=process.wait, daemon=True).start()
        return record
    except Exception:
        if "record" in locals():
            record.update(status="failed", phase="No se pudo iniciar el trabajador")
            write_json(directory / "record.json", record)
        raise
    finally:
        # close, NO LOCK_UN: el hijo conserva el bloqueo heredado.
        handle.close()


def cancel_run(identifier: str):
    directory = record_path("runs", identifier)
    record = read_json(directory / "record.json")
    if record["status"] not in ("queued", "running"):
        raise ValueError("La ejecución ya terminó.")
    (directory / "cancel").touch(mode=0o600)
    return {"status": "cancellation_requested", "detail": "Se detendrá entre ajustes o etapas."}
