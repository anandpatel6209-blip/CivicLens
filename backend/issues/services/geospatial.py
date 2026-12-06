"""
Geospatial search helpers for 5 km radius queries.

Uses PostGIS ST_DWithin / ST_Distance geography queries when running on PostgreSQL
with PostGIS enabled, and falls back to bounding-box SQL pre-filtering + exact
spherical Haversine distance calculation on SQLite local development.
"""

import math
from typing import List, Tuple

from django.conf import settings
from django.db import connection
from django.db.models import QuerySet

EARTH_RADIUS_KM = 6371.0088


def haversine_distance_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Calculate exact great-circle distance in kilometers between two WGS84 coordinates."""
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    d_phi = math.radians(lat2 - lat1)
    d_lambda = math.radians(lon2 - lon1)

    a = (
        math.sin(d_phi / 2.0) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(d_lambda / 2.0) ** 2
    )
    c = 2.0 * math.atan2(math.sqrt(a), math.sqrt(max(0.0, 1.0 - a)))
    return EARTH_RADIUS_KM * c


def bounding_box(latitude: float, longitude: float, radius_km: float) -> Tuple[float, float, float, float]:
    """Compute a conservative latitude/longitude bounding box around a center point."""
    lat_delta = radius_km / 110.574
    cos_lat = max(abs(math.cos(math.radians(latitude))), 0.01)
    lon_delta = radius_km / (111.320 * cos_lat)
    return (
        max(-90.0, latitude - lat_delta),
        min(90.0, latitude + lat_delta),
        max(-180.0, longitude - lon_delta),
        min(180.0, longitude + lon_delta),
    )


def build_postgis_dwithin_sql(table_name: str = 'issues_civicissue') -> Tuple[str, str]:
    """Return PostGIS ST_DWithin WHERE clause and ST_Distance SELECT expression."""
    point_col = f'ST_SetSRID(ST_MakePoint({table_name}.longitude, {table_name}.latitude), 4326)::geography'
    target_point = 'ST_SetSRID(ST_MakePoint(%s, %s), 4326)::geography'
    where_clause = f'ST_DWithin({point_col}, {target_point}, %s)'
    distance_expr = f'ST_Distance({point_col}, {target_point})'
    return where_clause, distance_expr


def is_postgis_active() -> bool:
    return (
        connection.vendor == 'postgresql'
        and getattr(settings, 'USE_POSTGIS', False)
    )


def find_issues_within_radius(
    queryset: QuerySet,
    latitude: float,
    longitude: float,
    radius_km: float = 5.0,
) -> List[Tuple[object, float]]:
    """
    Find CivicIssue instances within `radius_km` of `(latitude, longitude)`,
    returning `[(issue, distance_meters), ...]` ordered by ascending distance.
    """
    radius_meters = float(radius_km) * 1000.0

    if is_postgis_active():
        where_clause, distance_expr = build_postgis_dwithin_sql('issues_civicissue')
        pg_qs = (
            queryset.extra(
                select={'distance_meters': distance_expr},
                select_params=[longitude, latitude],
                where=[where_clause],
                params=[longitude, latitude, radius_meters],
            )
            .order_by('distance_meters')
        )
        return [(issue, float(issue.distance_meters)) for issue in pg_qs]

    # SQLite / generic SQL fallback: bounding-box index pre-filter + exact Haversine check
    min_lat, max_lat, min_lon, max_lon = bounding_box(latitude, longitude, radius_km)
    candidates = queryset.filter(
        latitude__gte=min_lat,
        latitude__lte=max_lat,
        longitude__gte=min_lon,
        longitude__lte=max_lon,
    )

    results: List[Tuple[object, float]] = []
    for issue in candidates:
        dist_km = haversine_distance_km(latitude, longitude, issue.latitude, issue.longitude)
        if dist_km <= radius_km:
            results.append((issue, round(dist_km * 1000.0, 2)))

    results.sort(key=lambda item: item[1])
    return results

