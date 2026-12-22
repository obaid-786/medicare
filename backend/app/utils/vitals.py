"""Vitals helpers shared by schemas and agents."""
from typing import Any


def split_bp(blood_pressure: str) -> tuple[int, int]:
    """'120/80' -> (120, 80); malformed values -> (0, 0)."""
    try:
        systolic, diastolic = blood_pressure.split("/")
        return int(systolic), int(diastolic)
    except (ValueError, AttributeError):
        return 0, 0


def abnormal_findings(rows: list[Any]) -> list[str]:
    """Flag readings outside demo thresholds: BP >140/90, sugar >180, HR >100 or <50."""
    findings: list[str] = []
    for v in rows:
        systolic, diastolic = split_bp(v.blood_pressure)
        issues: list[str] = []
        if systolic > 140 or diastolic > 90:
            issues.append(f"BP {v.blood_pressure}")
        if v.sugar_level > 180:
            issues.append(f"sugar {v.sugar_level} mg/dL")
        if v.heart_rate > 100 or v.heart_rate < 50:
            issues.append(f"HR {v.heart_rate} bpm")
        if issues:
            findings.append(f"{v.date.isoformat()}: " + ", ".join(issues))
    return findings