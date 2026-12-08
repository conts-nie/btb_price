from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("accounts", "0002_phoneverification_user_phone_verified_and_more"),
    ]

    operations = [
        migrations.RemoveConstraint(
            model_name="user",
            name="unique_verified_phone",
        ),
        migrations.AddConstraint(
            model_name="user",
            constraint=models.UniqueConstraint(
                condition=models.Q(("phone_verified", True), models.Q(("phone", ""), _negated=True)),
                fields=("phone",),
                name="unique_verified_phone",
            ),
        ),
    ]
