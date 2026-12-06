"""
Multi-signal duplicate civic issue detection within a 5 km geospatial radius.

Never assumes two issues are duplicates solely because they are within 5 km:
combines PostGIS/Haversine distance, category compatibility, visual similarity
(CV descriptors + optional Gemini embeddings), and description similarity.
"""

from typing import Any, Dict, List, Optional

from django.conf import settings

from issues.models import CivicIssue, IssueCategory, IssueImage, IssueStatus
from issues.services.geospatial import find_issues_within_radius
from issues.services.visual_similarity import compare_visual_signatures, compute_text_similarity

RELATED_CATEGORY_GROUPS = [
    {IssueCategory.POTHOLE, IssueCategory.DAMAGED_ROAD},
    {IssueCategory.OVERFLOWING_DRAIN, IssueCategory.WATER_LEAKAGE},
    {IssueCategory.BROKEN_ELECTRIC_POLE, IssueCategory.STREETLIGHT_OUTAGE},
]


def compute_category_compatibility(cat_a: str, cat_b: str) -> float:
    if not cat_a or not cat_b:
        return 0.0
    if cat_a == cat_b:
        return 1.0
    for group in RELATED_CATEGORY_GROUPS:
        if cat_a in group and cat_b in group:
            return 0.65
    if IssueCategory.OTHER in (cat_a, cat_b):
        return 0.35
    return 0.0


def compute_proximity_score(distance_meters: float) -> float:
    if distance_meters <= 50:
        return 1.0
    if distance_meters <= 150:
        return 0.90
    if distance_meters <= 350:
        return 0.75
    if distance_meters <= 750:
        return 0.55
    if distance_meters <= 1500:
        return 0.35
    if distance_meters <= 3000:
        return 0.20
    return 0.10


def find_duplicate_candidates(
    latitude: float,
    longitude: float,
    category: str,
    title: str,
    description: str,
    visual_signature: Optional[Dict[str, Any]] = None,
    radius_km: Optional[float] = None,
    exclude_issue_id: Optional[int] = None,
    request=None,
) -> List[Dict[str, Any]]:
    """
    Search issues within 5 km (configurable) and score multi-signal similarity.
    Returns structured candidate matches clearly labeled as POSSIBLE_DUPLICATE
    or LIKELY_DUPLICATE (distinguished from confirmed duplicates in DuplicateGroup).
    """
    radius = radius_km or getattr(settings, 'DUPLICATE_SEARCH_RADIUS_KM', 5.0)
    base_qs = (
        CivicIssue.objects
        .exclude(status=IssueStatus.REJECTED)
        .select_related('department', 'duplicate_group')
        .prefetch_related('images')
    )
    if exclude_issue_id:
        base_qs = base_qs.exclude(pk=exclude_issue_id)

    nearby = find_issues_within_radius(base_qs, latitude, longitude, radius_km=radius)
    incoming_text = f'{title} {description}'.strip()

    candidates: List[Dict[str, Any]] = []
    for issue, distance_meters in nearby:
        category_score = compute_category_compatibility(category, issue.category)
        # Hard guard: completely incompatible categories (e.g., pothole vs garbage) are NOT duplicates
        if category_score == 0.0:
            continue

        candidate_text = f'{issue.title} {issue.description}'.strip()
        text_score = compute_text_similarity(incoming_text, candidate_text)

        # Evaluate best visual similarity against candidate's report photos
        best_visual_score = 0.0
        primary_img_url = None
        report_images = [
            img for img in issue.images.all()
            if img.image_type == IssueImage.ImageType.REPORT_PHOTO
        ]
        for img in report_images:
            if primary_img_url is None and img.image:
                primary_img_url = request.build_absolute_uri(img.image.url) if request else img.image.url
            if visual_signature and img.visual_signature:
                sim = compare_visual_signatures(visual_signature, img.visual_signature)
                if sim > best_visual_score:
                    best_visual_score = sim

        proximity_score = compute_proximity_score(distance_meters)

        # Guard against flagging distant issues (>600m) unless visual/text evidence is genuinely strong
        if distance_meters > 600 and best_visual_score < 0.55 and text_score < 0.45:
            continue

        if visual_signature and report_images:
            composite = (
                0.30 * category_score
                + 0.30 * best_visual_score
                + 0.25 * text_score
                + 0.15 * proximity_score
            )
        else:
            composite = (
                0.38 * category_score
                + 0.42 * text_score
                + 0.20 * proximity_score
            )

        # Extra guard: close GPS alone without text or visual corroboration should stay low
        if best_visual_score < 0.25 and text_score < 0.15 and distance_meters > 100:
            continue

        composite = round(min(1.0, composite), 4)
        if composite < 0.45:
            continue

        if composite >= 0.72:
            match_level = 'LIKELY_DUPLICATE'
            match_label = 'High-Confidence Possible Duplicate'
        else:
            match_level = 'POSSIBLE_DUPLICATE'
            match_label = 'Possible Duplicate'

        candidates.append({
            'id': issue.id,
            'tracking_id': issue.tracking_id,
            'title': issue.title,
            'description': issue.description,
            'category': issue.category,
            'category_display': issue.get_category_display(),
            'severity': issue.severity,
            'status': issue.status,
            'status_display': issue.get_status_display(),
            'address_text': issue.address_text,
            'latitude': issue.latitude,
            'longitude': issue.longitude,
            'distance_meters': round(distance_meters, 1),
            'similarity_score': composite,
            'similarity_breakdown': {
                'category_score': round(category_score, 3),
                'visual_score': round(best_visual_score, 3),
                'text_score': round(text_score, 3),
                'proximity_score': round(proximity_score, 3),
            },
            'match_level': match_level,
            'match_label': match_label,
            'report_count': issue.report_count,
            'confirmation_still_exists_count': issue.confirmation_still_exists_count,
            'primary_image_url': primary_img_url,
            'created_at': issue.created_at.isoformat(),
        })

    candidates.sort(key=lambda item: (-item['similarity_score'], item['distance_meters']))
    return candidates[:8]

