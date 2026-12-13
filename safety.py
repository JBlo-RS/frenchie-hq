"""Brachycephalic (French Bulldog) walk safety & heat-risk calculator."""

from __future__ import annotations

from typing import Any


def evaluate_walk_safety(
    temp_c: float,
    humidity: float = 50.0,
    sun_exposure: str = "partly_sunny",
    surface: str = "asphalt",
    age_group: str = "adult",
) -> dict[str, Any]:
    """Evaluate walk safety specifically for brachycephalic breeds (French Bulldogs).

    French Bulldogs have shortened airways and lose heat far less efficiently via panting,
    so heat + humidity and hot pavement become hazardous well below human comfort thresholds.
    """
    humidity = max(0.0, min(100.0, float(humidity)))
    temp_c = float(temp_c)

    # Steadman-inspired apparent temperature bump when warm and humid
    humidity_penalty = 0.0
    if temp_c >= 18.0 and humidity > 50.0:
        humidity_penalty = ((humidity - 50.0) / 50.0) * (temp_c - 17.0) * 0.42

    sun_bonus = {"shade": 0.0, "partly_sunny": 2.2, "direct_sun": 4.8}.get(sun_exposure, 2.2)
    apparent_c = round(temp_c + humidity_penalty + (sun_bonus * 0.45), 1)

    # Pavement temperature estimate
    surface_offset = {
        "grass": 0.0,
        "shaded_path": 3.0,
        "asphalt": {"shade": 4.0, "partly_sunny": 13.0, "direct_sun": 23.0}.get(sun_exposure, 13.0),
    }.get(surface, 10.0)
    est_surface_c = round(temp_c + surface_offset, 1)

    # Risk score (0 = ideal cool walk, 100 = severe heatstroke hazard)
    if temp_c < 2.0:
        # Cold sensitivity: Frenchies have short single coats and chill quickly
        cold_risk = min(75, int((2.0 - temp_c) * 6.5))
        return {
            "level": "caution" if cold_risk < 45 else "high_risk",
            "label": "Chilly — Coat Recommended" if cold_risk < 45 else "Too Cold for Long Walks",
            "risk_score": cold_risk,
            "recommended_max_minutes": 20 if cold_risk < 45 else 10,
            "apparent_temp_c": round(temp_c, 1),
            "est_surface_temp_c": round(temp_c, 1),
            "pavement_warning": "Watch for rock salt & ice on paw pads; rinse paws after.",
            "tips": [
                "Frenchies have short single coats — put a fleece or coat on both girls.",
                "Keep walks brisk and dry off belly and paw pads when back inside.",
                "Watch for shivering or lifting paws off cold concrete.",
            ],
        }

    # Base heat risk calibrated for brachycephalic breeds
    score = 0.0
    if apparent_c <= 16.0:
        score = 10.0
    elif apparent_c <= 20.0:
        score = 15.0 + (apparent_c - 16.0) * 5.0
    elif apparent_c <= 24.0:
        score = 35.0 + (apparent_c - 20.0) * 8.5
    elif apparent_c <= 28.0:
        score = 69.0 + (apparent_c - 24.0) * 6.5
    else:
        score = 95.0 + min(5.0, (apparent_c - 28.0) * 2.0)

    if age_group in ("puppy", "senior"):
        score += 9.0
    if est_surface_c >= 48.0:
        score += 12.0

    risk_score = int(max(0, min(100, round(score))))

    if risk_score < 35:
        level = "safe"
        label = "Great Walk Conditions"
        max_mins = 35 if age_group == "adult" else 25
    elif risk_score < 62:
        level = "caution"
        label = "Short Shady Walks Only"
        max_mins = 18 if age_group == "adult" else 12
    elif risk_score < 82:
        level = "high_risk"
        label = "High Overheating Risk"
        max_mins = 8
    else:
        level = "danger"
        label = "Do Not Walk — Potty Breaks Only"
        max_mins = 3

    pavement_warning = None
    if est_surface_c >= 50.0:
        pavement_warning = f"Burn hazard (~{est_surface_c:.0f}°C surface). Use the 5-second back-of-hand test and stay on grass."
    elif est_surface_c >= 40.0:
        pavement_warning = f"Hot pavement (~{est_surface_c:.0f}°C). Stick to shaded paths or grass."

    tips: list[str] = []
    if level == "safe":
        tips = [
            "Ideal temperature range for French Bulldogs.",
            "Bring a collapsible water bowl if out longer than 20 minutes.",
            "Use a well-fitted Y-front harness instead of a neck collar to protect airways.",
        ]
    elif level == "caution":
        tips = [
            "Walk early morning or after sunset and keep to shaded routes.",
            "Pause if either girl's panting turns raspy or tongue flattens wide.",
            "Carry cool water and wet their chest/paws if they warm up.",
        ]
    elif level == "high_risk":
        tips = [
            "Limit outdoor time to quick shaded toilet breaks only.",
            "Pre-chill a cooling mat or damp towel inside for when they return.",
            "Swap walk energy for indoor scent games or snuffle mats.",
        ]
    else:
        tips = [
            "Skip walks completely — brachycephalic breeds can overheat in minutes.",
            "Quick shaded grass potty breaks only, then straight back to A/C or fan.",
            "Watch for heatstroke signs: bright red gums, heavy noisy breathing, drooling, wobbliness.",
        ]

    if age_group in ("puppy", "senior"):
        tips.append("Extra caution applied for puppy/senior heat regulation.")

    return {
        "level": level,
        "label": label,
        "risk_score": risk_score,
        "recommended_max_minutes": max_mins,
        "apparent_temp_c": apparent_c,
        "est_surface_temp_c": est_surface_c,
        "pavement_warning": pavement_warning,
        "tips": tips,
    }
