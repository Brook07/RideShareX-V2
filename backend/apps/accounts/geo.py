import math

from django.db.models import Q
from rest_framework.exceptions import ValidationError

from .models import RentalShop

EARTH_RADIUS_KM = 6371.0088


def parse_location_query(params):
    """Return a validated location filter, or None when location is omitted."""
    latitude_value = params.get('latitude')
    longitude_value = params.get('longitude')
    radius_value = params.get('radius_km')
    if latitude_value is None and longitude_value is None and radius_value is None:
        return None
    if latitude_value is None or longitude_value is None:
        raise ValidationError({'latitude': 'Provide latitude and longitude together.'})

    try:
        latitude = float(latitude_value)
        longitude = float(longitude_value)
        radius_km = float(radius_value) if radius_value is not None else 10.0
    except (TypeError, ValueError):
        raise ValidationError({'location': 'Coordinates and radius must be numeric.'}) from None

    if not math.isfinite(latitude) or not -90 <= latitude <= 90:
        raise ValidationError({'latitude': 'Latitude must be between -90 and 90.'})
    if not math.isfinite(longitude) or not -180 <= longitude <= 180:
        raise ValidationError({'longitude': 'Longitude must be between -180 and 180.'})
    if not math.isfinite(radius_km) or not 1 <= radius_km <= 100:
        raise ValidationError({'radius_km': 'Radius must be between 1 and 100 km.'})
    return {'latitude': latitude, 'longitude': longitude, 'radius_km': radius_km}


def haversine_km(latitude_a, longitude_a, latitude_b, longitude_b):
    lat_a, lat_b = math.radians(latitude_a), math.radians(latitude_b)
    delta_lat = lat_b - lat_a
    delta_lon = math.radians(longitude_b - longitude_a)
    haversine = math.sin(delta_lat / 2) ** 2 + math.cos(lat_a) * math.cos(lat_b) * math.sin(delta_lon / 2) ** 2
    return 2 * EARTH_RADIUS_KM * math.asin(min(1.0, math.sqrt(haversine)))


def nearby_shop_distances(location):
    """Use a coordinate bounding box before exact Haversine filtering."""
    latitude = location['latitude']
    longitude = location['longitude']
    radius_km = location['radius_km']
    latitude_delta = radius_km / 110.574
    minimum_latitude = max(-90, latitude - latitude_delta)
    maximum_latitude = min(90, latitude + latitude_delta)
    shops = RentalShop.objects.filter(
        approval_status=RentalShop.ApprovalStatus.APPROVED,
        latitude__isnull=False,
        longitude__isnull=False,
        latitude__gte=minimum_latitude,
        latitude__lte=maximum_latitude,
    )

    maximum_absolute_latitude = min(90, abs(latitude) + latitude_delta)
    cosine = abs(math.cos(math.radians(maximum_absolute_latitude)))
    if cosine > 1e-9:
        longitude_delta = min(180, radius_km / (111.320 * cosine))
        minimum_longitude = longitude - longitude_delta
        maximum_longitude = longitude + longitude_delta
        if minimum_longitude < -180:
            shops = shops.filter(Q(longitude__gte=minimum_longitude + 360) | Q(longitude__lte=maximum_longitude))
        elif maximum_longitude > 180:
            shops = shops.filter(Q(longitude__gte=minimum_longitude) | Q(longitude__lte=maximum_longitude - 360))
        else:
            shops = shops.filter(longitude__gte=minimum_longitude, longitude__lte=maximum_longitude)

    distances = {}
    for shop_id, shop_latitude, shop_longitude in shops.values_list('id', 'latitude', 'longitude'):
        distance = haversine_km(latitude, longitude, float(shop_latitude), float(shop_longitude))
        if distance <= radius_km:
            distances[shop_id] = distance
    return distances
