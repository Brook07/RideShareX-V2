from django.core.validators import FileExtensionValidator
from django.db import migrations, models

import apps.accounts.storage


class Migration(migrations.Migration):

    dependencies = [
        ('accounts', '0009_registration_type'),
    ]

    operations = [
        migrations.AddField(
            model_name='rentalshop',
            name='business_registration_document',
            field=models.FileField(
                blank=True,
                storage=apps.accounts.storage.PrivateShopDocumentStorage(),
                upload_to='shop-documents/',
                validators=[FileExtensionValidator(['pdf', 'png', 'jpg', 'jpeg'])],
            ),
        ),
    ]
