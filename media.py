"""Pillow-powered image validation and processing for uploads."""

from __future__ import annotations

import uuid
from pathlib import Path
from typing import BinaryIO

from PIL import Image, ImageOps

ALLOWED_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}


def save_uploaded_photo(
    stream: BinaryIO,
    original_filename: str,
    upload_dir: Path,
    square_avatar: bool = False,
) -> str:
    """Validate, EXIF-orient, resize, and save an uploaded image as JPEG.

    Returns the public static URL path (e.g. '/static/uploads/<name>.jpg').
    """
    ext = Path(original_filename or "").suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise ValueError("Unsupported image format. Please upload JPG, PNG, or WEBP.")

    upload_dir.mkdir(parents=True, exist_ok=True)
    im = ImageOps.exif_transpose(Image.open(stream)).convert("RGB")

    if square_avatar:
        im = ImageOps.fit(im, (480, 480), method=Image.Resampling.LANCZOS)
        prefix = "avatar"
    else:
        im.thumbnail((1400, 1400), Image.Resampling.LANCZOS)
        prefix = "memory"

    filename = f"{prefix}-{uuid.uuid4().hex[:10]}.jpg"
    out_path = upload_dir / filename
    im.save(out_path, format="JPEG", quality=88, optimize=True)
    return f"/static/uploads/{filename}"
