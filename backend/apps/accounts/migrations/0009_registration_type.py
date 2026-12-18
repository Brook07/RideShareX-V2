from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('accounts', '0008_rentalshop_shop_lat_lon_idx'),
    ]

    operations = [
        migrations.AddField(
            model_name='googleregistrationchallenge',
            name='registration_type',
            field=models.CharField(
                choices=[('CUSTOMER', 'Customer'), ('RENTAL_SHOP', 'Rental shop owner')],
                default='CUSTOMER',
                max_length=16,
            ),
        ),
    ]
