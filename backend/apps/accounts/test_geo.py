from django.test import SimpleTestCase
from rest_framework.exceptions import ValidationError

from .geo import haversine_km, parse_location_query


class GeographicCalculationTests(SimpleTestCase):
    def test_haversine_distance_uses_spherical_earth_distance(self):
        distance = haversine_km(0, 0, 0, 0.01)
        self.assertAlmostEqual(distance, 1.112, places=2)

    def test_location_query_defaults_radius_and_accepts_supported_ui_values(self):
        self.assertEqual(
            parse_location_query({'latitude': '27.7', 'longitude': '85.3'}),
            {'latitude': 27.7, 'longitude': 85.3, 'radius_km': 10.0},
        )
        for radius in ('5', '10', '20', '50'):
            self.assertEqual(
                parse_location_query({'latitude': '27.7', 'longitude': '85.3', 'radius_km': radius})['radius_km'],
                float(radius),
            )

    def test_invalid_and_partial_location_queries_are_rejected(self):
        for query in (
            {'latitude': '91', 'longitude': '85'},
            {'latitude': '27', 'longitude': '181'},
            {'latitude': 'nan', 'longitude': '85'},
            {'latitude': '27'},
            {'radius_km': '5'},
            {'latitude': '27', 'longitude': '85', 'radius_km': '0'},
        ):
            with self.subTest(query=query), self.assertRaises(ValidationError):
                parse_location_query(query)
