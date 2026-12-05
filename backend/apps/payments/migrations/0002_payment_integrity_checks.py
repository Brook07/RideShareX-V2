from django.db import migrations, models
from django.db.models import Q


def add_missing_payment_checks(apps, schema_editor):
    """Add payment checks safely when a database already has one by name."""
    Payment = apps.get_model('payments', 'Payment')
    expected = (
        models.CheckConstraint(
            condition=Q(status__in=['PENDING', 'SUCCESS', 'FAILED', 'EXPIRED', 'VERIFICATION_REQUIRED']),
            name='payment_status_is_valid',
        ),
        models.CheckConstraint(
            condition=~Q(status='SUCCESS') | Q(verified_at__isnull=False),
            name='successful_payment_requires_verification',
        ),
    )

    with schema_editor.connection.cursor() as cursor:
        existing = schema_editor.connection.introspection.get_constraints(
            cursor, Payment._meta.db_table
        )

    for constraint in expected:
        found = existing.get(constraint.name)
        if found:
            if not found.get('check'):
                raise RuntimeError(
                    f'Constraint {constraint.name} exists but is not a check constraint; '
                    'inspect the database before applying this migration.'
                )
            continue
        schema_editor.add_constraint(Payment, constraint)


class Migration(migrations.Migration):
    dependencies = [
        ('payments', '0001_initial'),
    ]

    operations = [
        migrations.SeparateDatabaseAndState(
            database_operations=[
                # The first check can already exist on databases where it was
                # added manually. Never drop an existing constraint on rollback.
                migrations.RunPython(add_missing_payment_checks),
            ],
            state_operations=[
                migrations.AddConstraint(
                    model_name='payment',
                    constraint=models.CheckConstraint(
                        condition=Q(status__in=['PENDING', 'SUCCESS', 'FAILED', 'EXPIRED', 'VERIFICATION_REQUIRED']),
                        name='payment_status_is_valid',
                    ),
                ),
                migrations.AddConstraint(
                    model_name='payment',
                    constraint=models.CheckConstraint(
                        condition=~Q(status='SUCCESS') | Q(verified_at__isnull=False),
                        name='successful_payment_requires_verification',
                    ),
                ),
            ],
        ),
    ]
