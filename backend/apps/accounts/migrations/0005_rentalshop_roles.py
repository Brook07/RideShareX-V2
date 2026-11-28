from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion


def migrate_roles(apps, schema_editor):
    User = apps.get_model('accounts', 'User')
    User.objects.filter(role='RENTER').update(role='CUSTOMER')
    # Existing OWNER accounts have no RentalShop record to approve, so keep
    # them at customer access until they complete the new review workflow.
    User.objects.filter(role='OWNER').update(role='CUSTOMER')
    User.objects.filter(role='ADMIN').update(role='CUSTOMER')


class Migration(migrations.Migration):
    dependencies = [
        ('accounts', '0004_googleregistrationchallenge_name_and_more'),
    ]

    operations = [
        migrations.RunPython(migrate_roles, migrations.RunPython.noop),
        migrations.AlterField(
            model_name='user',
            name='role',
            field=models.CharField(choices=[('CUSTOMER', 'Customer'), ('SHOP_OWNER', 'Rental shop owner')], default='CUSTOMER', max_length=10),
        ),
        migrations.CreateModel(
            name='RentalShop',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('shop_name', models.CharField(max_length=150)),
                ('contact_number', models.CharField(max_length=20)),
                ('address', models.CharField(max_length=255)),
                ('business_registration_number', models.CharField(max_length=100)),
                ('business_registration_details', models.TextField(blank=True)),
                ('approval_status', models.CharField(choices=[('pending', 'Pending'), ('approved', 'Approved'), ('rejected', 'Rejected')], db_index=True, default='pending', max_length=12)),
                ('reviewed_at', models.DateTimeField(blank=True, null=True)),
                ('review_notes', models.TextField(blank=True)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('updated_at', models.DateTimeField(auto_now=True)),
                ('owner', models.OneToOneField(on_delete=django.db.models.deletion.CASCADE, related_name='rental_shop', to=settings.AUTH_USER_MODEL)),
                ('verified_by', models.ForeignKey(blank=True, limit_choices_to={'is_staff': True}, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name='verified_rental_shops', to=settings.AUTH_USER_MODEL)),
            ],
            options={'ordering': ['-created_at']},
        ),
    ]
