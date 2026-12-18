from django.db import migrations, models


def mark_existing_shop_accounts(apps, schema_editor):
    User = apps.get_model('accounts', 'User')
    RentalShop = apps.get_model('accounts', 'RentalShop')
    User.objects.filter(role='SHOP_OWNER').update(account_type='RENTAL_SHOP')
    User.objects.filter(pk__in=RentalShop.objects.values('owner_id')).update(account_type='RENTAL_SHOP')


class Migration(migrations.Migration):

    dependencies = [
        ('accounts', '0010_shop_registration_document'),
    ]

    operations = [
        migrations.AddField(
            model_name='user',
            name='account_type',
            field=models.CharField(
                choices=[('CUSTOMER', 'Customer'), ('RENTAL_SHOP', 'Rental shop applicant')],
                default='CUSTOMER',
                max_length=16,
            ),
        ),
        migrations.RunPython(mark_existing_shop_accounts, migrations.RunPython.noop),
    ]
