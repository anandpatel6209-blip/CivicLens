"""
Backend-only Google Gemini API integration using the official Google Gen AI SDK.

Requests structured JSON image classification and severity assessment for civic issues,
validates the output with Pydantic, and falls back gracefully without fabricating AI results
when the API key is missing, rate-limited, timed out, or returns an invalid payload.
"""

from dataclasses import dataclass
import json
import logging
from typing import Any, Dict, Literal, Optional

from django.conf import settings
from django.utils import timezone
from google import genai
from google.genai import errors as genai_errors
from google.genai import types
import httpx
from pydantic import BaseModel, Field, ValidationError, field_validator

from issues.models import AiAnalysisStatus, IssueCategory, IssueSeverity

logger = logging.getLogger(__name__)


class CivicIssueAnalysisSchema(BaseModel):
    """Strict structured JSON schema requested from Gemini."""

    is_civic_issue: bool = Field(
        description='True only if the photo depicts a real municipal/civic infrastructure or public sanitation problem.'
    )
    is_clear_image: bool = Field(
        description='True if the photo is sufficiently sharp, well-lit, and unobstructed to identify the issue.'
    )
    issue_type: Literal[
        'POTHOLE',
        'DAMAGED_ROAD',
        'BROKEN_ELECTRIC_POLE',
        'GARBAGE',
        'OVERFLOWING_DRAIN',
        'WATER_LEAKAGE',
        'STREETLIGHT_OUTAGE',
        'OTHER',
        'NON_CIVIC',
    ]
    title: str = Field(
        min_length=3,
        max_length=160,
        description='Short 4-10 word descriptive title for the civic issue, or brief label if non-civic.',
    )
    description: str = Field(
        min_length=5,
        max_length=1200,
        description='Factual 1-3 sentence visual description of what appears in the photo.',
    )
    severity: Literal['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']
    department: Literal['ROADS', 'ELECTRICAL', 'SANITATION', 'DRAINAGE', 'WATER', 'GENERAL']
    recommended_action: str = Field(
        min_length=3,
        max_length=600,
        description='Concrete municipal field crew remediation action.',
    )
    confidence: float = Field(ge=0.0, le=1.0)
    rejection_reason: str = Field(
        default='',
        max_length=500,
        description='Explanation when is_civic_issue is false or is_clear_image is false; empty string otherwise.',
    )

    @field_validator('confidence', mode='before')
    @classmethod
    def clamp_confidence(cls, value: Any) -> float:
        num = float(value)
        return max(0.0, min(1.0, round(num, 4)))


DEPARTMENT_DEFAULT_BY_CATEGORY = {
    IssueCategory.POTHOLE: 'ROADS',
    IssueCategory.DAMAGED_ROAD: 'ROADS',
    IssueCategory.BROKEN_ELECTRIC_POLE: 'ELECTRICAL',
    IssueCategory.STREETLIGHT_OUTAGE: 'ELECTRICAL',
    IssueCategory.GARBAGE: 'SANITATION',
    IssueCategory.OVERFLOWING_DRAIN: 'DRAINAGE',
    IssueCategory.WATER_LEAKAGE: 'WATER',
    IssueCategory.OTHER: 'GENERAL',
}

DEPARTMENT_LABELS = {
    'ROADS': 'Roads & Infrastructure',
    'ELECTRICAL': 'Street Lighting & Electrical',
    'SANITATION': 'Sanitation & Solid Waste',
    'DRAINAGE': 'Drainage & Sewerage',
    'WATER': 'Water Supply & Pipelines',
    'GENERAL': 'General Municipal Services',
}


@dataclass
class GeminiAnalysisResult:
    success: bool
    ai_status: str
    fallback_required: bool
    analysis: Optional[Dict[str, Any]] = None
    error_code: str = ''
    error_message: str = ''
    model_name: str = ''


SYSTEM_INSTRUCTION = """
You are CivicLens AI, an expert municipal civic infrastructure inspection vision system.
Analyze the citizen-submitted photograph objectively and return strict JSON matching the schema.

Classification rules:
1. Set is_civic_issue=true ONLY for genuine public civic problems: potholes, damaged/cracked roads,
   broken or leaning electric poles, exposed/fallen wires, garbage piles/illegal dumping,
   overflowing drains/sewers, water pipe leaks/flooded streets, broken streetlights, or public hazard damage.
2. Set is_civic_issue=false and issue_type="NON_CIVIC" for selfies, portraits, pets, indoor rooms,
   laptop/phone screenshots, memes, food, random landscapes without infrastructure issues, or irrelevant scenes.
3. Set is_clear_image=false if the image is too dark, pitch black, heavily blurred, completely obstructed,
   or impossible to inspect reliably. Provide a polite, specific rejection_reason.
4. Choose severity conservatively:
   - CRITICAL: immediate life/safety hazard (downed live wires, collapsed road, deep sinkhole, severe flooding).
   - HIGH: major traffic hazard, large pothole, broken pole, overflowing sewage, major pipe burst.
   - MEDIUM: moderate road wear, substantial garbage heap, clogged drain, non-working streetlight.
   - LOW: minor surface damage, small litter spot, minor cosmetic wear.
5. Map department strictly to one of: ROADS, ELECTRICAL, SANITATION, DRAINAGE, WATER, GENERAL.
6. Never fabricate details not visible in the image.
""".strip()


def analyze_civic_image(
    image_bytes: bytes,
    mime_type: str,
    user_hint: str = '',
) -> GeminiAnalysisResult:
    """
    Call Gemini vision model using official google-genai SDK to inspect a civic issue photo.
    Never fabricates fake AI results if credentials are missing or the API fails.
    """
    api_key = getattr(settings, 'GEMINI_API_KEY', '').strip()
    model_name = getattr(settings, 'GEMINI_MODEL', 'gemini-3.5-flash-lite')
    timeout_seconds = getattr(settings, 'GEMINI_TIMEOUT_SECONDS', 25)

    if not api_key:
        return GeminiAnalysisResult(
            success=False,
            ai_status=AiAnalysisStatus.AWAITING_AI,
            fallback_required=True,
            error_code='MISSING_API_KEY',
            error_message=(
                'Gemini AI analysis is unavailable because GEMINI_API_KEY is not configured on the server. '
                'You can continue using manual reporting; the complaint will be labeled Awaiting AI Analysis.'
            ),
            model_name=model_name,
        )

    prompt_parts = [
        types.Part.from_bytes(data=image_bytes, mime_type=mime_type),
        (
            'Inspect this photograph for a civic issue report. '
            + (f'Optional citizen note for context: "{user_hint[:300]}". ' if user_hint else '')
            + 'Return structured JSON with is_civic_issue, is_clear_image, issue_type, title, '
            'description, severity, department, recommended_action, confidence, and rejection_reason.'
        ),
    ]

    try:
        client = genai.Client(
            api_key=api_key,
            http_options=types.HttpOptions(timeout=timeout_seconds * 1000),
        )
        response = client.models.generate_content(
            model=model_name,
            contents=prompt_parts,
            config=types.GenerateContentConfig(
                system_instruction=SYSTEM_INSTRUCTION,
                temperature=0.1,
                response_mime_type='application/json',
                response_schema=CivicIssueAnalysisSchema,
            ),
        )
    except genai_errors.ClientError as exc:
        status_code = getattr(exc, 'code', None)
        err_str = str(exc)
        logger.warning('Gemini ClientError (%s): %s', status_code, exc)
        if status_code == 429:
            return GeminiAnalysisResult(
                success=False,
                ai_status=AiAnalysisStatus.AWAITING_AI,
                fallback_required=True,
                error_code='RATE_LIMITED',
                error_message=(
                    'Gemini API rate limit reached. Please use manual reporting fallback; '
                    'your complaint will be marked Awaiting AI Analysis.'
                ),
                model_name=model_name,
            )
        if status_code in (401, 403) or 'API_KEY_INVALID' in err_str or 'API key not valid' in err_str:
            return GeminiAnalysisResult(
                success=False,
                ai_status=AiAnalysisStatus.AWAITING_AI,
                fallback_required=True,
                error_code='INVALID_CREDENTIALS',
                error_message=(
                    'The configured GEMINI_API_KEY was rejected by Google AI (API_KEY_INVALID). '
                    'Verify your key in backend/.env; manual fallback is active and your complaint will be labeled Awaiting AI Analysis.'
                ),
                model_name=model_name,
            )
        return GeminiAnalysisResult(
            success=False,
            ai_status=AiAnalysisStatus.AWAITING_AI,
            fallback_required=True,
            error_code='CLIENT_ERROR',
            error_message=(
                'Gemini could not process the request right now. Manual reporting fallback is ready.'
            ),
            model_name=model_name,
        )
    except genai_errors.ServerError as exc:
        logger.warning('Gemini ServerError: %s', exc)
        return GeminiAnalysisResult(
            success=False,
            ai_status=AiAnalysisStatus.AWAITING_AI,
            fallback_required=True,
            error_code='UPSTREAM_UNAVAILABLE',
            error_message=(
                'Gemini AI service is temporarily unavailable. Continue with manual reporting fallback; '
                'your complaint will be labeled Awaiting AI Analysis.'
            ),
            model_name=model_name,
        )
    except (TimeoutError, httpx.TimeoutException) as exc:
        logger.warning('Gemini request timed out: %s', exc)
        return GeminiAnalysisResult(
            success=False,
            ai_status=AiAnalysisStatus.AWAITING_AI,
            fallback_required=True,
            error_code='TIMEOUT',
            error_message=(
                'Gemini AI analysis timed out. Continue with manual reporting fallback; '
                'your complaint will be labeled Awaiting AI Analysis.'
            ),
            model_name=model_name,
        )
    except Exception as exc:
        logger.exception('Unexpected Gemini failure: %s', exc)
        return GeminiAnalysisResult(
            success=False,
            ai_status=AiAnalysisStatus.AWAITING_AI,
            fallback_required=True,
            error_code='UNEXPECTED_ERROR',
            error_message=(
                'AI analysis encountered an unexpected error. Continue with manual reporting fallback; '
                'your complaint will be labeled Awaiting AI Analysis.'
            ),
            model_name=model_name,
        )

    # Validate structured JSON response rigorously on the backend
    raw_text = (getattr(response, 'text', None) or '').strip()
    if not raw_text:
        return GeminiAnalysisResult(
            success=False,
            ai_status=AiAnalysisStatus.AWAITING_AI,
            fallback_required=True,
            error_code='EMPTY_RESPONSE',
            error_message=(
                'Gemini returned an empty response. Continue with manual reporting fallback; '
                'your complaint will be labeled Awaiting AI Analysis.'
            ),
            model_name=model_name,
        )

    try:
        parsed = CivicIssueAnalysisSchema.model_validate_json(raw_text)
    except (ValidationError, json.JSONDecodeError, ValueError) as exc:
        logger.warning('Invalid structured JSON from Gemini: %s | raw=%s', exc, raw_text[:300])
        return GeminiAnalysisResult(
            success=False,
            ai_status=AiAnalysisStatus.AWAITING_AI,
            fallback_required=True,
            error_code='INVALID_AI_RESPONSE',
            error_message=(
                'Gemini returned an invalid structured response. Continue with manual reporting fallback; '
                'your complaint will be labeled Awaiting AI Analysis.'
            ),
            model_name=model_name,
        )

    is_valid_civic = parsed.is_civic_issue and parsed.is_clear_image and parsed.issue_type != 'NON_CIVIC'
    normalized_type = parsed.issue_type if parsed.issue_type != 'NON_CIVIC' else IssueCategory.OTHER
    dept_code = parsed.department or DEPARTMENT_DEFAULT_BY_CATEGORY.get(normalized_type, 'GENERAL')

    payload: Dict[str, Any] = {
        'is_civic_issue': parsed.is_civic_issue,
        'is_clear_image': parsed.is_clear_image,
        'issue_type': parsed.issue_type,
        'suggested_category': normalized_type,
        'title': parsed.title.strip(),
        'description': parsed.description.strip(),
        'severity': parsed.severity,
        'department': dept_code,
        'department_name': DEPARTMENT_LABELS.get(dept_code, dept_code),
        'recommended_action': parsed.recommended_action.strip(),
        'confidence': parsed.confidence,
        'rejection_reason': parsed.rejection_reason.strip(),
        'model_name': model_name,
        'analyzed_at': timezone.now().isoformat(),
    }

    if not is_valid_civic:
        if not payload['rejection_reason']:
            if not parsed.is_clear_image:
                payload['rejection_reason'] = (
                    'The uploaded photograph appears too blurry, dark, or obstructed to verify a civic issue.'
                )
            else:
                payload['rejection_reason'] = (
                    'No public infrastructure or municipal civic issue was detected in this photograph.'
                )
        return GeminiAnalysisResult(
            success=True,
            ai_status=AiAnalysisStatus.FLAGGED_UNCLEAR,
            fallback_required=False,
            analysis=payload,
            model_name=model_name,
        )

    return GeminiAnalysisResult(
        success=True,
        ai_status=AiAnalysisStatus.ANALYZED,
        fallback_required=False,
        analysis=payload,
        model_name=model_name,
    )

