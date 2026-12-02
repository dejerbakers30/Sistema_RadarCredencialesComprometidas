"""Interfaz Streamlit para el motor de entrenamiento ML del Radar de Credenciales Comprometidas.

Reutiliza directamente los módulos del motor en ``backend/app/ml/`` y
``backend/app/services/risk_engine.py`` sin duplicar lógica de extracción de
características, validación de esquema ni entrenamiento.
"""
from __future__ import annotations

import json
import os
import sys
import tempfile
from pathlib import Path
from uuid import uuid4

import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
import sklearn
import streamlit as st

ROOT = Path(__file__).resolve().parent
BACKEND_DIR = ROOT / "backend"
DATASET_DIR = ROOT / "dataset"

if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.ml.datasets import import_dataset, validate_feature_vector  # noqa: E402
from app.ml.schema import (  # noqa: E402
    FEATURES,
    LABELS,
    MODEL_CARDS,
    SCHEMA_VERSION,
    Provenance,
    RunConfig,
)
from app.ml.storage import now, record_path, write_json  # noqa: E402
from app.ml.training import build_model, metrics as evaluate_metrics, train_run  # noqa: E402
from app.services.risk_engine import extract_features  # noqa: E402

FEATURE_DESCRIPTIONS = {
    "length": "Longitud en caracteres (1–256)",
    "entropy": "Entropía de Shannon empírica por carácter",
    "digits_ratio": "Proporción de dígitos (0–1)",
    "uppercase_ratio": "Proporción de mayúsculas (0–1)",
    "symbols_ratio": "Proporción de símbolos no alfanuméricos (0–1)",
    "common_pattern": "Indicador binario de patrón común (0/1)",
    "only_letters_or_digits": "Indicador binario: solo letras o solo dígitos (0/1)",
    "num_symbols": "Cantidad de caracteres no alfanuméricos",
}

MODEL_NAMES = {card["id"]: card["name"] for card in MODEL_CARDS}
RISK_COLORS = {"Bajo": "#16A34A", "Medio": "#D97706", "Crítico": "#DC2626"}


def rule_baseline_predict(features: list[float]) -> str:
    """Regla heurística fija de referencia definida en risk_engine.py."""
    length, entropy, _, _, _, common_pattern, _, _ = features
    if length < 8 or common_pattern == 1.0:
        return "Crítico"
    if length >= 14 and entropy >= 3.0:
        return "Bajo"
    return "Medio"


@st.cache_data(show_spinner=False)
def load_dataset_bundle() -> dict:
    csv_path = DATASET_DIR / "features.csv"
    df = pd.read_csv(csv_path)
    provenance = json.loads((DATASET_DIR / "provenance.json").read_text(encoding="utf-8"))
    manifest = json.loads((DATASET_DIR / "manifest.json").read_text(encoding="utf-8"))
    attribution = (DATASET_DIR / "ATTRIBUTION.txt").read_text(encoding="utf-8")
    reference_record = json.loads(
        (DATASET_DIR / "reference_run_record.json").read_text(encoding="utf-8")
    )
    return {
        "df": df,
        "csv_bytes": csv_path.read_bytes(),
        "provenance": provenance,
        "manifest": manifest,
        "attribution": attribution,
        "reference_record": reference_record,
    }


@st.cache_resource(show_spinner="Inicializando modelos M1, M2 y M3 desde la partición de referencia...")
def load_reference_models() -> dict:
    """Reproduce M1, M2 y M3 con los hiperparámetros y partición archivados.

    Reajustar desde ``reference_features.npz`` y ``reference_partition.npz`` evita
    incompatibilidades de deserialización ``joblib`` entre versiones de Python o
    scikit-learn al desplegar en Streamlit Community Cloud.
    """
    record = json.loads(
        (DATASET_DIR / "reference_run_record.json").read_text(encoding="utf-8")
    )
    seed = int(record["config"]["seed"])

    with np.load(DATASET_DIR / "reference_features.npz", allow_pickle=False) as feat_data:
        X = feat_data["X"]
        y = feat_data["y"]

    with np.load(DATASET_DIR / "reference_partition.npz", allow_pickle=False) as part_data:
        train_idx = part_data["train"]
        val_idx = part_data["validation"]
        test_idx = part_data["test"]

    models = {}
    reproduced_metrics = {}
    for model_id in ("M1", "M2", "M3"):
        params = record["models"][model_id]["params"]
        clf = build_model(model_id, params, seed)
        clf.fit(X[train_idx], y[train_idx])
        models[model_id] = clf
        val_m, _ = evaluate_metrics(clf, X[val_idx], y[val_idx])
        test_m, _ = evaluate_metrics(clf, X[test_idx], y[test_idx])
        reproduced_metrics[model_id] = {"validation": val_m, "test": test_m}

    return {
        "models": models,
        "selected_model": record["selected_model"],
        "reproduced_metrics": reproduced_metrics,
        "record": record,
    }


def predict_with_model(model, features: list[float]) -> tuple[str, dict[str, float]]:
    arr = np.asarray([features], dtype=float)
    pred = str(model.predict(arr)[0])
    probs_raw = model.predict_proba(arr)[0]
    class_to_prob = {str(cls): float(prob) for cls, prob in zip(model.classes_, probs_raw)}
    ordered_probs = {label: class_to_prob.get(label, 0.0) for label in LABELS}
    return pred, ordered_probs


def render_figure(fig) -> None:
    st.pyplot(fig, width="stretch")
    plt.close(fig)


def plot_confusion_matrix(cm: list[list[int]], title: str):
    fig, ax = plt.subplots(figsize=(3.8, 3.2))
    matrix = np.asarray(cm)
    im = ax.imshow(matrix, cmap="Blues")
    ax.set_xticks(range(len(LABELS)))
    ax.set_yticks(range(len(LABELS)))
    ax.set_xticklabels(LABELS, fontsize=9)
    ax.set_yticklabels(LABELS, fontsize=9)
    ax.set_xlabel("Predicción", fontsize=9)
    ax.set_ylabel("Real", fontsize=9)
    ax.set_title(title, fontsize=10, fontweight="bold")
    threshold = matrix.max() / 2.0 if matrix.size else 0
    for i in range(matrix.shape[0]):
        for j in range(matrix.shape[1]):
            color = "white" if matrix[i, j] > threshold else "#0F172A"
            ax.text(j, i, str(matrix[i, j]), ha="center", va="center", color=color, fontsize=9)
    fig.colorbar(im, ax=ax, fraction=0.046, pad=0.04)
    fig.tight_layout()
    return fig


def plot_macro_f1_comparison(record: dict):
    model_ids = ["M1", "M2", "M3"]
    cv_scores = [record["models"][m]["cv_macro_f1"] * 100 for m in model_ids]
    val_scores = [record["models"][m]["validation"]["macro_f1"] * 100 for m in model_ids]
    test_scores = [record["models"][m]["test"]["macro_f1"] * 100 for m in model_ids]
    rule_f1 = record["rule_baseline"]["macro_f1"] * 100

    x = np.arange(len(model_ids))
    width = 0.24

    fig, ax = plt.subplots(figsize=(7.5, 3.8))
    b1 = ax.bar(x - width, cv_scores, width, label="CV interna (70 %)", color="#64748B")
    b2 = ax.bar(x, val_scores, width, label="Validación (selección)", color="#2563EB")
    b3 = ax.bar(x + width, test_scores, width, label="Prueba final", color="#0EA5E9")
    ax.axhline(rule_f1, color="#DC2626", linestyle="--", linewidth=1.4, label=f"Regla fija ({rule_f1:.2f} %)")

    for bars in (b1, b2, b3):
        for bar in bars:
            h = bar.get_height()
            ax.annotate(
                f"{h:.1f}%",
                xy=(bar.get_x() + bar.get_width() / 2, h),
                xytext=(0, 3),
                textcoords="offset points",
                ha="center",
                va="bottom",
                fontsize=8,
            )

    ax.set_xticks(x)
    ax.set_xticklabels([f"{m}\n{MODEL_NAMES[m]}" for m in model_ids], fontsize=9)
    ax.set_ylabel("Macro F1 (%)")
    ax.set_ylim(0, 108)
    ax.set_title("Comparación de Macro F1 por etapa (selección congelada por validación)")
    ax.legend(loc="lower right", fontsize=8)
    ax.grid(axis="y", linestyle=":", alpha=0.4)
    fig.tight_layout()
    return fig


def plot_eda_distributions(df: pd.DataFrame):
    fig, axes = plt.subplots(1, 2, figsize=(9.5, 3.4))
    colors = [RISK_COLORS[label] for label in LABELS]

    counts = [int((df["label"] == label).sum()) for label in LABELS]
    axes[0].bar(LABELS, counts, color=colors)
    axes[0].set_title("Distribución de clases (n = 10 000)")
    axes[0].set_ylabel("Observaciones")
    for idx, val in enumerate(counts):
        axes[0].text(idx, val + 80, str(val), ha="center", fontsize=9)
    axes[0].set_ylim(0, max(counts) * 1.15)
    axes[0].grid(axis="y", linestyle=":", alpha=0.35)

    data_by_class = [df.loc[df["label"] == label, "entropy"].to_numpy() for label in LABELS]
    bp = axes[1].boxplot(data_by_class, tick_labels=list(LABELS), patch_artist=True)
    for patch, color in zip(bp["boxes"], colors):
        patch.set_facecolor(color)
        patch.set_alpha(0.65)
    axes[1].set_title("Entropía de Shannon por clase")
    axes[1].set_ylabel("Entropía (bits/carácter)")
    axes[1].grid(axis="y", linestyle=":", alpha=0.35)

    fig.tight_layout()
    return fig


def run_live_training(csv_bytes: bytes, provenance: Provenance, config: RunConfig) -> dict:
    """Ejecuta el pipeline completo de backend/app/ml en un directorio temporal aislado."""
    prev_storage = os.environ.get("RADAR_ML_STORAGE")
    with tempfile.TemporaryDirectory(prefix="radar_ml_streamlit_") as tmpdir:
        os.environ["RADAR_ML_STORAGE"] = tmpdir
        try:
            dataset_summary = import_dataset(csv_bytes, provenance)
            run_id = str(uuid4())
            run_dir = record_path("runs", run_id)
            run_dir.mkdir(parents=True, mode=0o700)
            write_json(
                run_dir / "record.json",
                {
                    "id": run_id,
                    "dataset_id": dataset_summary["id"],
                    "config": config.model_dump(),
                    "created_at": now(),
                    "actor_id": "streamlit-lab",
                    "status": "queued",
                    "progress": 0,
                    "phase": "En cola",
                },
            )
            train_run(run_id)
            final_record = json.loads((run_dir / "record.json").read_text(encoding="utf-8"))
            if final_record.get("status") != "completed":
                raise RuntimeError(final_record.get("phase", "No se completó el entrenamiento."))
            return final_record
        finally:
            if prev_storage is None:
                os.environ.pop("RADAR_ML_STORAGE", None)
            else:
                os.environ["RADAR_ML_STORAGE"] = prev_storage


def main() -> None:
    st.set_page_config(
        page_title="Radar de Credenciales Comprometidas — Motor IA",
        page_icon="🛡️",
        layout="wide",
    )

    bundle = load_dataset_bundle()
    ref = load_reference_models()
    record = ref["record"]
    winner_id = ref["selected_model"]
    winner_name = MODEL_NAMES[winner_id]

    with st.sidebar:
        st.title("🛡️ Radar Caso 24")
        st.caption("Motor de entrenamiento e inferencia de debilidad de contraseñas")
        st.divider()
        st.markdown(f"**Esquema:** `{SCHEMA_VERSION}`")
        st.markdown(f"**Dataset:** PWLDS Infinitode (`{record['dataset']['rows']:,}` filas)")
        st.markdown(f"**Grupos consolidados:** `{record['dataset']['groups']:,}`")
        st.markdown(f"**Ganador (validación):** `{winner_id}` — {winner_name}")
        st.markdown(
            f"**Entorno activo:** Python `{sys.version.split()[0]}` · scikit-learn `{sklearn.__version__}`"
        )
        st.divider()
        st.warning(
            "Evaluación **auxiliar** sobre benchmark sintético (CC BY 4.0). "
            "No detecta filtraciones HIBP, no mide probabilidad de ataque ni omite contenciones.",
            icon="⚠️",
        )
        st.download_button(
            label="⬇️ Descargar dataset (features.csv)",
            data=bundle["csv_bytes"],
            file_name="features.csv",
            mime="text/csv",
            width="stretch",
        )
        st.download_button(
            label="⬇️ Descargar evidencia (JSON)",
            data=json.dumps(record, ensure_ascii=False, indent=2).encode("utf-8"),
            file_name=f"run_{record['id']}.json",
            mime="application/json",
            width="stretch",
        )

    st.title("🛡️ Radar de Credenciales Comprometidas — Motor ML (Python + Streamlit)")
    st.markdown(
        "Aplicación interactiva del **Laboratorio IA** (`backend/app/ml`) para evaluación auxiliar "
        "de debilidad de contraseñas en tres niveles (**Bajo**, **Medio**, **Crítico**) usando "
        "partición por grupos (`70/15/15`), validación cruzada estratificada por grupos y selección "
        "congelada antes de abrir la prueba final."
    )

    k1, k2, k3, k4 = st.columns(4)
    k1.metric("Observaciones PWLDS", f"{record['dataset']['rows']:,}", "3 clases")
    k2.metric(
        f"Ganador ({winner_id})",
        f"{record['models'][winner_id]['validation']['macro_f1'] * 100:.2f} %",
        "Macro F1 validación",
    )
    k3.metric(
        f"Prueba final ({winner_id})",
        f"{record['models'][winner_id]['test']['macro_f1'] * 100:.2f} %",
        f"vs Regla fija {record['rule_baseline']['macro_f1'] * 100:.2f} %",
    )
    k4.metric("Grupos independientes", f"{record['dataset']['groups']:,}", "0 fuga entre splits")

    tab_infer, tab_eda, tab_compare, tab_train = st.tabs(
        [
            "🔍 Inferencia en vivo",
            "📊 Dataset y EDA",
            "🏆 Comparación M1 / M2 / M3",
            "⚙️ Entrenar en vivo",
        ]
    )

    # ------------------------------------------------------------------
    # TAB 1: INFERENCIA EN VIVO
    # ------------------------------------------------------------------
    with tab_infer:
        st.subheader("Evaluación de debilidad con el motor Python")
        st.info(
            "Por seguridad, **no ingreses contraseñas reales o personales**. "
            "Usa cadenas sintéticas de demostración o introduce directamente el vector numérico "
            "de 8 características (`password-features-v1`)."
        )

        input_mode = st.radio(
            "Modo de entrada",
            ["Cadena de demostración (extrae 8 features con extract_features)", "Vector numérico de 8 features (sin contraseña raw)"],
            horizontal=True,
        )

        features_vector: list[float] | None = None
        validation_error: str | None = None

        if input_mode.startswith("Cadena"):
            ex_cols = st.columns(3)
            if ex_cols[0].button("Ejemplo Crítico (`admin12345`)", width="stretch"):
                st.session_state["demo_pwd"] = "admin12345"
            if ex_cols[1].button("Ejemplo Medio (`SolVerde2026`)", width="stretch"):
                st.session_state["demo_pwd"] = "SolVerde2026"
            if ex_cols[2].button("Ejemplo Bajo (`K9#vQ2!mX8@pL4$zR7`)", width="stretch"):
                st.session_state["demo_pwd"] = "K9#vQ2!mX8@pL4$zR7"

            sample_pwd = st.text_input(
                "Cadena sintética de prueba",
                value=st.session_state.get("demo_pwd", "SolVerde2026"),
                max_chars=256,
                help="Nunca se almacena ni registra. Solo se calculan las 8 variables numéricas en memoria.",
            )
            if sample_pwd:
                features_vector = extract_features(sample_pwd)
                try:
                    validate_feature_vector(np.asarray(features_vector, dtype=float))
                except ValueError as exc:
                    validation_error = str(exc)
            else:
                st.warning("Una entrada vacía retorna **Crítico** por política conservadora del motor.")
        else:
            c1, c2, c3, c4 = st.columns(4)
            length_val = c1.number_input("length", min_value=1, max_value=256, value=14, step=1)
            max_ent = float(np.log2(length_val)) if length_val > 1 else 0.0
            entropy_val = c2.slider(
                "entropy",
                min_value=0.0,
                max_value=max(0.01, round(max_ent, 4)),
                value=min(3.5, round(max_ent, 4)),
                step=0.05,
            )
            num_symbols_val = c3.number_input(
                "num_symbols", min_value=0, max_value=int(length_val), value=2, step=1
            )
            symbols_ratio_val = float(num_symbols_val) / float(length_val)
            c4.metric("symbols_ratio (auto)", f"{symbols_ratio_val:.4f}")

            c5, c6, c7, c8 = st.columns(4)
            rem = max(0.0, 1.0 - symbols_ratio_val)
            digits_ratio_val = c5.slider("digits_ratio", 0.0, round(rem, 4), min(0.15, round(rem, 4)), 0.01)
            rem2 = max(0.0, rem - digits_ratio_val)
            uppercase_ratio_val = c6.slider("uppercase_ratio", 0.0, round(rem2, 4), min(0.15, round(rem2, 4)), 0.01)
            common_pattern_val = float(c7.selectbox("common_pattern", [0, 1], index=0))
            only_alnum_val = float(c8.selectbox("only_letters_or_digits", [0, 1], index=0))

            features_vector = [
                float(length_val),
                float(entropy_val),
                float(digits_ratio_val),
                float(uppercase_ratio_val),
                float(symbols_ratio_val),
                common_pattern_val,
                only_alnum_val,
                float(num_symbols_val),
            ]
            try:
                validate_feature_vector(np.asarray(features_vector, dtype=float))
            except ValueError as exc:
                validation_error = str(exc)

        if validation_error:
            st.error(f"Vector inválido: {validation_error}")
        elif features_vector is not None:
            feat_df = pd.DataFrame(
                {
                    "Característica": list(FEATURES),
                    "Valor": [round(v, 4) for v in features_vector],
                    "Descripción": [FEATURE_DESCRIPTIONS[f] for f in FEATURES],
                }
            )
            st.markdown("#### Vector extraído (`password-features-v1`)")
            st.dataframe(feat_df, width="stretch", hide_index=True)

            winner_pred, winner_probs = predict_with_model(ref["models"][winner_id], features_vector)
            rule_pred = rule_baseline_predict(features_vector)
            badge_color = RISK_COLORS[winner_pred]

            st.markdown(
                f"""
                <div style="padding:1rem;border-radius:0.6rem;border-left:6px solid {badge_color};
                            background-color:rgba(148,163,184,0.12);margin:0.5rem 0 1rem 0;">
                    <div style="font-size:0.85rem;opacity:0.8;">Predicción del modelo ganador ({winner_id} · {winner_name})</div>
                    <div style="font-size:1.7rem;font-weight:700;color:{badge_color};">Debilidad estimada: {winner_pred}</div>
                    <div style="font-size:0.85rem;margin-top:0.25rem;">
                        Referencia por regla fija: <b>{rule_pred}</b> · <i>preview=true (no activa contención)</i>
                    </div>
                </div>
                """,
                unsafe_allow_html=True,
            )

            rows_pred = []
            for m_id in ("M1", "M2", "M3"):
                pred_m, probs_m = predict_with_model(ref["models"][m_id], features_vector)
                rows_pred.append(
                    {
                        "Modelo": f"{m_id} ({MODEL_NAMES[m_id]})" + (" ⭐" if m_id == winner_id else ""),
                        "Clase predicha": pred_m,
                        "Score Bajo": f"{probs_m['Bajo'] * 100:.1f} %",
                        "Score Medio": f"{probs_m['Medio'] * 100:.1f} %",
                        "Score Crítico": f"{probs_m['Crítico'] * 100:.1f} %",
                    }
                )
            st.markdown("#### Comparativa de predicción entre los tres clasificadores")
            st.dataframe(pd.DataFrame(rows_pred), width="stretch", hide_index=True)
            st.caption(
                "Nota metodológica: los scores internos corresponden a `predict_proba` sin calibración "
                "y no representan probabilidad real de ataque o compromiso de cuenta."
            )

    # ------------------------------------------------------------------
    # TAB 2: DATASET Y EDA
    # ------------------------------------------------------------------
    with tab_eda:
        st.subheader("Dataset derivado de PWLDS (CC BY 4.0) y análisis exploratorio")
        df = bundle["df"]

        m1, m2, m3, m4 = st.columns(4)
        m1.metric("Filas totales", f"{len(df):,}")
        m2.metric("Grupos consolidados", f"{record['dataset']['groups']:,}")
        m3.metric("Vectores repetidos", f"{record['dataset']['duplicates']:,}")
        m4.metric("Vectores ambiguos", f"{record['dataset']['ambiguous_feature_vectors']:,}")

        render_figure(plot_eda_distributions(df))

        st.markdown("#### Estadísticas descriptivas de las 8 características")
        stats_df = pd.DataFrame(record["dataset"]["features"])
        stats_df["description"] = stats_df["name"].map(FEATURE_DESCRIPTIONS)
        stats_df.columns = ["Característica", "Mínimo", "Máximo", "Media", "Desv. estándar", "Descripción"]
        st.dataframe(stats_df, width="stretch", hide_index=True)

        st.markdown("#### Partición por grupos (70 / 15 / 15 efectivo)")
        split_rows = []
        for split_key, split_label in (("train", "Entrenamiento"), ("validation", "Validación"), ("test", "Prueba final")):
            sp = record["partition"][split_key]
            split_rows.append(
                {
                    "Partición": split_label,
                    "Filas": sp["rows"],
                    "Proporción": f"{sp['ratio'] * 100:.2f} %",
                    "Grupos": sp["groups"],
                    "Bajo": sp["classes"]["Bajo"],
                    "Medio": sp["classes"]["Medio"],
                    "Crítico": sp["classes"]["Crítico"],
                }
            )
        st.dataframe(pd.DataFrame(split_rows), width="stretch", hide_index=True)

        with st.expander("Ver muestra del archivo `dataset/features.csv` (primeras 50 filas)"):
            st.dataframe(df.head(50), width="stretch", hide_index=True)

        with st.expander("Procedencia, licencia y atribución (PWLDS — CC BY 4.0)", expanded=True):
            st.code(bundle["attribution"], language="text")
            st.json(bundle["provenance"])

    # ------------------------------------------------------------------
    # TAB 3: COMPARACIÓN M1 / M2 / M3
    # ------------------------------------------------------------------
    with tab_compare:
        st.subheader(f"Evidencia experimental — Ejecución `{record['id']}`")
        st.markdown(
            f"Ganador congelado por validación antes de abrir prueba: **{winner_id} ({winner_name})**. "
            "No se selecciona retrospectivamente usando la prueba final ni se reajusta con validación."
        )

        comp_rows = []
        for m_id in ("M1", "M2", "M3"):
            m_data = record["models"][m_id]
            ci_low, ci_high = m_data["test"]["uncertainty"]["macro_f1_95_ci"]
            repro_test = ref["reproduced_metrics"][m_id]["test"]["macro_f1"]
            comp_rows.append(
                {
                    "Modelo": f"{m_id} · {MODEL_NAMES[m_id]}" + (" ⭐" if m_id == winner_id else ""),
                    "CV Macro F1": f"{m_data['cv_macro_f1'] * 100:.2f} %",
                    "Validación Macro F1": f"{m_data['validation']['macro_f1'] * 100:.2f} %",
                    "Prueba Macro F1 (archivada)": f"{m_data['test']['macro_f1'] * 100:.2f} %",
                    "Prueba Macro F1 (este entorno)": f"{repro_test * 100:.2f} %",
                    "IC 95 % grupos (exploratorio)": f"{ci_low * 100:.2f}–{ci_high * 100:.2f} %",
                    "Balanced Acc": f"{m_data['test']['balanced_accuracy'] * 100:.2f} %",
                    "ROC-AUC macro": f"{m_data['test']['roc_auc_macro_ovr']:.4f}",
                    "Log Loss": f"{m_data['test']['log_loss']:.4f}",
                }
            )
        comp_rows.append(
            {
                "Modelo": "Referencia · Regla fija",
                "CV Macro F1": "—",
                "Validación Macro F1": "—",
                "Prueba Macro F1 (archivada)": f"{record['rule_baseline']['macro_f1'] * 100:.2f} %",
                "Prueba Macro F1 (este entorno)": "—",
                "IC 95 % grupos (exploratorio)": "—",
                "Balanced Acc": "—",
                "ROC-AUC macro": "—",
                "Log Loss": "—",
            }
        )
        comp_rows.append(
            {
                "Modelo": "Referencia · Clase mayoritaria",
                "CV Macro F1": "—",
                "Validación Macro F1": "—",
                "Prueba Macro F1 (archivada)": f"{record['baseline']['macro_f1'] * 100:.2f} %",
                "Prueba Macro F1 (este entorno)": "—",
                "IC 95 % grupos (exploratorio)": "—",
                "Balanced Acc": f"{record['baseline']['balanced_accuracy'] * 100:.2f} %",
                "ROC-AUC macro": f"{record['baseline']['roc_auc_macro_ovr']:.4f}",
                "Log Loss": f"{record['baseline']['log_loss']:.4f}",
            }
        )
        st.dataframe(pd.DataFrame(comp_rows), width="stretch", hide_index=True)

        render_figure(plot_macro_f1_comparison(record))

        st.markdown("#### Matrices de confusión en el conjunto de prueba reservado")
        cm_cols = st.columns(3)
        for col, m_id in zip(cm_cols, ("M1", "M2", "M3")):
            cm = record["models"][m_id]["test"]["confusion_matrix"]
            with col:
                render_figure(plot_confusion_matrix(cm, f"{m_id} · {MODEL_NAMES[m_id]}"))

        with st.expander("Hiperparámetros seleccionados y fichas de modelos"):
            for card in MODEL_CARDS:
                m_id = card["id"]
                st.markdown(f"**{m_id} — {card['name']}**")
                st.write(f"- Justificación: {card['reason']}")
                st.write(f"- Criterio de parada: {card['stop']}")
                st.write(f"- Parámetros elegidos por CV: `{record['models'][m_id]['params']}`")

        with st.expander("Limitaciones metodológicas declaradas"):
            for item in record.get("limitations", []):
                st.markdown(f"- {item}")

    # ------------------------------------------------------------------
    # TAB 4: ENTRENAMIENTO EN VIVO
    # ------------------------------------------------------------------
    with tab_train:
        st.subheader("Ejecutar entrenamiento en vivo con el motor `backend/app/ml`")
        st.markdown(
            "Permite ejecutar una nueva corrida completa (`import_dataset` → partición por grupos → "
            "CV interna → selección congelada por validación → apertura de prueba final) usando "
            "el dataset incluido o un CSV propio con el esquema `password-features-v1`."
        )

        source_opt = st.radio(
            "Fuente de datos para el experimento",
            ["Dataset incluido (`dataset/features.csv` — 10 000 filas)", "Subir CSV propio (`password-features-v1`, máx. 3 MB)"],
            horizontal=True,
        )

        uploaded_bytes: bytes | None = None
        if source_opt.startswith("Subir"):
            up = st.file_uploader("Archivo CSV UTF-8", type=["csv"])
            if up is not None:
                uploaded_bytes = up.getvalue()
        else:
            uploaded_bytes = bundle["csv_bytes"]

        p1, p2, p3 = st.columns(3)
        seed_input = p1.number_input("Semilla (seed)", min_value=0, max_value=999999, value=42, step=1)
        folds_input = p2.slider("Folds StratifiedGroupKFold", min_value=2, max_value=5, value=3)
        trials_input = p3.slider("Ensayos por modelo (trials)", min_value=1, max_value=4, value=2)

        st.caption(
            "Nota: una nueva importación del CSV genera una sal HMAC nueva para los grupos, "
            "por lo que la partición puede variar ligeramente respecto a la ejecución archivada."
        )

        if st.button("🚀 Ejecutar entrenamiento en vivo", type="primary", disabled=uploaded_bytes is None):
            try:
                prov = Provenance.model_validate(bundle["provenance"])
                cfg = RunConfig(
                    seed=int(seed_input),
                    folds=int(folds_input),
                    trials=int(trials_input),
                    max_seconds=300,
                )
                with st.spinner("Entrenando M1, M2 y M3 con partición por grupos... (aprox. 5–20 s)"):
                    live_record = run_live_training(uploaded_bytes, prov, cfg)
                st.session_state["live_run_record"] = live_record
                st.success(
                    f"Entrenamiento completado en {live_record['elapsed_seconds']:.1f} s. "
                    f"Modelo ganador por validación: **{live_record['selected_model']}** "
                    f"({MODEL_NAMES[live_record['selected_model']]})."
                )
            except Exception as exc:  # noqa: BLE001
                st.error(f"Error al ejecutar el entrenamiento: {exc}")

        if "live_run_record" in st.session_state:
            lr = st.session_state["live_run_record"]
            live_rows = []
            for m_id in ("M1", "M2", "M3"):
                md = lr["models"][m_id]
                live_rows.append(
                    {
                        "Modelo": f"{m_id} · {MODEL_NAMES[m_id]}" + (" ⭐" if m_id == lr["selected_model"] else ""),
                        "CV Macro F1": f"{md['cv_macro_f1'] * 100:.2f} %",
                        "Validación Macro F1": f"{md['validation']['macro_f1'] * 100:.2f} %",
                        "Prueba Macro F1": f"{md['test']['macro_f1'] * 100:.2f} %",
                        "Tiempo (s)": f"{md['training_seconds']:.2f}",
                        "Parámetros": str(md["params"]),
                    }
                )
            st.dataframe(pd.DataFrame(live_rows), width="stretch", hide_index=True)
            render_figure(plot_macro_f1_comparison(lr))
            st.download_button(
                label="⬇️ Descargar reporte JSON de esta corrida",
                data=json.dumps(lr, ensure_ascii=False, indent=2).encode("utf-8"),
                file_name=f"live_run_{lr['id']}.json",
                mime="application/json",
            )


if __name__ == "__main__":
    main()
