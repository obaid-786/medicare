"""ReportLab PDF builders (prescription + a synthetic sample lab report)."""
from datetime import date
from io import BytesIO
from typing import Any
from xml.sax.saxutils import escape

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

_STYLES = getSampleStyleSheet()
_GRID = TableStyle(
    [
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0f766e")),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("GRID", (0, 0), (-1, -1), 0.4, colors.lightgrey),
        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("TOPPADDING", (0, 0), (-1, -1), 5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
    ]
)


def _footer(canvas: Any, _doc: Any) -> None:
    canvas.saveState()
    canvas.setFont("Helvetica-Oblique", 8)
    canvas.setFillColor(colors.grey)
    canvas.drawCentredString(A4[0] / 2, 12 * mm, "Demo only. Not medical advice. Synthetic data.")
    canvas.restoreState()


def _render(story: list[Any], title: str) -> bytes:
    buffer = BytesIO()
    doc = SimpleDocTemplate(
        buffer, pagesize=A4, title=title,
        leftMargin=20 * mm, rightMargin=20 * mm, topMargin=20 * mm, bottomMargin=22 * mm,
    )
    doc.build(story, onFirstPage=_footer, onLaterPages=_footer)
    return buffer.getvalue()


def build_prescription_pdf(
    *,
    patient_id: str,
    patient_name: str,
    age: int,
    gender: str,
    history: list[str],
    vitals: dict[str, Any] | None,
    medicines: list[tuple[str, str]],
) -> bytes:
    story: list[Any] = [
        Paragraph("MediCare AI - Prescription", _STYLES["Title"]),
        Paragraph(f"Date: {date.today():%d %b %Y}", _STYLES["Normal"]),
        Spacer(1, 6 * mm),
    ]
    info = Table(
        [["Patient", patient_name], ["Patient ID", patient_id], ["Age / Gender", f"{age} / {gender}"]],
        colWidths=[40 * mm, 130 * mm],
    )
    info.setStyle(TableStyle([("GRID", (0, 0), (-1, -1), 0.4, colors.lightgrey),
                              ("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold")]))
    story += [info, Spacer(1, 6 * mm)]

    if vitals:
        story.append(Paragraph("Latest vitals", _STYLES["Heading2"]))
        vt = Table(
            [["Date", "BP", "Heart rate", "Sugar", "Steps", "Sleep"],
             [str(vitals["date"]), vitals["blood_pressure"], f'{vitals["heart_rate"]} bpm',
              f'{vitals["sugar_level"]} mg/dL', str(vitals["steps_walked"]), f'{vitals["sleep_hours"]} h']]
        )
        vt.setStyle(_GRID)
        story += [vt, Spacer(1, 6 * mm)]

    if history:
        story.append(Paragraph("Diagnosis history", _STYLES["Heading2"]))
        for item in history[:8]:
            story.append(Paragraph("- " + escape(item), _STYLES["Normal"]))
        story.append(Spacer(1, 6 * mm))

    story.append(Paragraph("Rx - Medicines (sample entries)", _STYLES["Heading2"]))
    rx = Table([["Medicine", "Instructions"], *[[m, i] for m, i in medicines]], colWidths=[85 * mm, 85 * mm])
    rx.setStyle(_GRID)
    story += [rx, Spacer(1, 12 * mm), Paragraph("Doctor signature: ______________________", _STYLES["Normal"])]
    return _render(story, "Prescription")


def build_sample_lab_report_pdf(patient_name: str, patient_id: str) -> bytes:
    story: list[Any] = [
        Paragraph("MediCare AI - Laboratory Report", _STYLES["Title"]),
        Paragraph(f"Patient: {escape(patient_name)} ({escape(patient_id)})", _STYLES["Normal"]),
        Paragraph(f"Collected: {date.today():%d %b %Y}", _STYLES["Normal"]),
        Spacer(1, 6 * mm),
    ]
    table = Table(
        [
            ["Test", "Result", "Reference range", "Flag"],
            ["Hemoglobin", "13.8 g/dL", "13.0 - 17.0", "Normal"],
            ["WBC count", "7.2 x10^3/uL", "4.0 - 11.0", "Normal"],
            ["Fasting glucose", "126 mg/dL", "70 - 99", "HIGH"],
            ["HbA1c", "6.8 %", "< 5.7", "HIGH"],
            ["Total cholesterol", "218 mg/dL", "< 200", "HIGH"],
            ["Creatinine", "0.9 mg/dL", "0.7 - 1.3", "Normal"],
        ],
        colWidths=[55 * mm, 40 * mm, 45 * mm, 30 * mm],
    )
    table.setStyle(_GRID)
    story.append(table)
    return _render(story, "Lab report")