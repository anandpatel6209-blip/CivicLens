"""
Safe image upload validation, Pillow verification, and optional EXIF GPS extraction.
"""

from dataclasses import dataclass
from io import BytesIO
from typing import Optional, Tuple

from django.conf import settings
from django.core.files.uploadedfile import UploadedFile
from PIL import ExifTags, Image, ImageOps, UnidentifiedImageError


class ImageValidationError(ValueError):
    """Raised when an uploaded image fails type, size, or integrity validation."""


@dataclass
class ValidatedImageInfo:
    raw_bytes: bytes
    mime_type: str
    image_format: str
    file_size: int
    width: int
    height: int
    exif_latitude: Optional[float] = None
    exif_longitude: Optional[float] = None


FORMAT_TO_MIME = {
    'JPEG': 'image/jpeg',
    'PNG': 'image/png',
    'WEBP': 'image/webp',
}


def _convert_dms_to_decimal(dms, ref: str) -> Optional[float]:
    try:
        degrees = float(dms[0])
        minutes = float(dms[1])
        seconds = float(dms[2])
        decimal = degrees + (minutes / 60.0) + (seconds / 3600.0)
        if ref in ('S', 'W'):
            decimal = -decimal
        if -180.0 <= decimal <= 180.0:
            return round(decimal, 6)
    except (TypeError, ValueError, ZeroDivisionError, IndexError):
        return None
    return None


def _extract_exif_gps(img: Image.Image) -> Tuple[Optional[float], Optional[float]]:
    try:
        exif = img.getexif()
        if not exif:
            return None, None
        gps_ifd = exif.get_ifd(ExifTags.IFD.GPSInfo)
        if not gps_ifd:
            return None, None
        lat = gps_ifd.get(2)
        lat_ref = gps_ifd.get(1)
        lon = gps_ifd.get(4)
        lon_ref = gps_ifd.get(3)
        if lat and lat_ref and lon and lon_ref:
            lat_val = _convert_dms_to_decimal(lat, str(lat_ref))
            lon_val = _convert_dms_to_decimal(lon, str(lon_ref))
            if lat_val is not None and lon_val is not None:
                if -90.0 <= lat_val <= 90.0 and -180.0 <= lon_val <= 180.0:
                    return lat_val, lon_val
    except Exception:
        return None, None
    return None, None


def validate_and_inspect_image(uploaded_file: UploadedFile) -> ValidatedImageInfo:
    """
    Validate image file size, magic bytes/container format via Pillow, dimensions,
    and normalize orientation into safe re-encoded bytes.
    """
    if uploaded_file is None:
        raise ImageValidationError('No image file was provided.')

    max_bytes = getattr(settings, 'MAX_UPLOAD_SIZE_BYTES', 10 * 1024 * 1024)
    if uploaded_file.size > max_bytes:
        max_mb = max_bytes // (1024 * 1024)
        raise ImageValidationError(
            f'Image exceeds the maximum allowed size of {max_mb} MB.'
        )

    uploaded_file.seek(0)
    raw_bytes = uploaded_file.read()
    if not raw_bytes or len(raw_bytes) > max_bytes:
        raise ImageValidationError('Uploaded image is empty or exceeds size limit.')

    # 1) Verify binary image integrity
    try:
        probe = Image.open(BytesIO(raw_bytes))
        probe.verify()
    except (UnidentifiedImageError, OSError, SyntaxError, ValueError) as exc:
        raise ImageValidationError('Uploaded file is not a valid image (JPEG, PNG, or WEBP).') from exc

    # 2) Re-open after verify() to read metadata, format, EXIF GPS, and normalize orientation
    try:
        img = Image.open(BytesIO(raw_bytes))
        fmt = (img.format or '').upper()
        if fmt not in getattr(settings, 'ALLOWED_IMAGE_FORMATS', {'JPEG', 'PNG', 'WEBP'}):
            raise ImageValidationError(
                f'Unsupported image format "{fmt}". Please upload JPEG, PNG, or WEBP.'
            )

        exif_lat, exif_lon = _extract_exif_gps(img)
        img = ImageOps.exif_transpose(img)
        width, height = img.size
        if width < 32 or height < 32:
            raise ImageValidationError('Image resolution is too small (minimum 32x32 pixels).')

        # Re-encode safely to strip potentially unsafe embedded metadata payloads
        out = BytesIO()
        save_format = fmt
        if save_format == 'JPEG' and img.mode not in ('RGB', 'L'):
            img = img.convert('RGB')
        elif save_format == 'WEBP' and img.mode not in ('RGB', 'RGBA'):
            img = img.convert('RGBA')
        img.save(out, format=save_format, quality=90 if save_format in {'JPEG', 'WEBP'} else None)
        clean_bytes = out.getvalue()
        uploaded_file.seek(0)
    except ImageValidationError:
        raise
    except Exception as exc:
        raise ImageValidationError('Failed to process uploaded image safely.') from exc

    return ValidatedImageInfo(
        raw_bytes=clean_bytes,
        mime_type=FORMAT_TO_MIME[fmt],
        image_format=fmt,
        file_size=len(clean_bytes),
        width=width,
        height=height,
        exif_latitude=exif_lat,
        exif_longitude=exif_lon,
    )

