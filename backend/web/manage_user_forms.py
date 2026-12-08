from django import forms
from django.contrib.auth import get_user_model, password_validation
from django.contrib.auth.forms import UserCreationForm
from django.core.exceptions import ValidationError

from .forms import BootstrapMixin, clean_phone_value, phone_widget

User = get_user_model()


class UserAddForm(BootstrapMixin, UserCreationForm):
    phone = forms.CharField(
        label="Phone number",
        max_length=25,
        required=False,
        widget=phone_widget(),
        help_text="Leave empty if the user will add it later.",
    )
    email = forms.EmailField(label="Email (optional)", required=False)
    role = forms.ChoiceField(
        label="Role",
        choices=User.Role.choices,
        initial=User.Role.CONTRIBUTOR,
    )
    phone_verified = forms.BooleanField(
        required=False,
        label="Phone is already verified",
        help_text="Tick this only if you checked the number yourself. The user can then submit prices without the Telegram code.",
    )
    is_active = forms.BooleanField(
        required=False,
        initial=True,
        label="Account is active",
    )

    field_order = [
        "username",
        "password1",
        "password2",
        "email",
        "phone",
        "phone_verified",
        "role",
        "is_active",
    ]

    class Meta(UserCreationForm.Meta):
        model = User
        fields = ("username", "phone", "email", "role", "phone_verified", "is_active")

    def __init__(self, *args, requester=None, **kwargs):
        self.requester = requester
        super().__init__(*args, **kwargs)
        self.fields["username"].help_text = (
            "Letters, numbers, and . _ - only. No spaces, for example muri_fredd."
        )
        if not (requester and requester.is_superuser):
            self.fields["role"].choices = [
                (User.Role.CONTRIBUTOR, User.Role.CONTRIBUTOR.label)
            ]

    def clean_phone(self):
        raw = (self.cleaned_data.get("phone") or "").strip()
        if not raw:
            return ""
        return clean_phone_value(raw)

    def clean_email(self):
        email = (self.cleaned_data.get("email") or "").strip()
        if email and User.objects.filter(email__iexact=email).exists():
            raise forms.ValidationError("This email is already registered.")
        return email

    def clean_role(self):
        role = self.cleaned_data["role"]
        if role == User.Role.ADMIN and not (
            self.requester and self.requester.is_superuser
        ):
            raise forms.ValidationError("Only a superuser can create a moderator.")
        return role

    def clean(self):
        cleaned = super().clean()
        if cleaned.get("phone_verified") and not cleaned.get("phone"):
            self.add_error(
                "phone", "Enter the phone number before marking it as verified."
            )
        return cleaned


class UserEditForm(BootstrapMixin, forms.ModelForm):
    phone = forms.CharField(
        label="Phone number",
        max_length=25,
        required=False,
        widget=phone_widget(),
    )
    email = forms.EmailField(label="Email (optional)", required=False)
    new_password1 = forms.CharField(
        label="New password (optional)",
        required=False,
        strip=False,
        widget=forms.PasswordInput(attrs={"autocomplete": "new-password"}),
    )
    new_password2 = forms.CharField(
        label="Confirm new password",
        required=False,
        strip=False,
        widget=forms.PasswordInput(attrs={"autocomplete": "new-password"}),
    )

    field_order = [
        "username",
        "email",
        "new_password1",
        "new_password2",
        "phone",
        "phone_verified",
        "role",
    ]

    class Meta:
        model = User
        fields = ("username", "email", "phone", "phone_verified", "role")
        labels = {"phone_verified": "Phone is verified", "role": "Role"}

    def __init__(self, *args, requester=None, **kwargs):
        self.requester = requester
        super().__init__(*args, **kwargs)
        self.can_change_role = bool(
            requester
            and requester.is_superuser
            and self.instance.pk != requester.pk
            and not self.instance.is_superuser
        )
        if not self.can_change_role:
            self.fields["role"].disabled = True

    def clean_phone(self):
        raw = (self.cleaned_data.get("phone") or "").strip()
        if not raw:
            return ""
        return clean_phone_value(raw, self.instance)

    def clean_email(self):
        email = (self.cleaned_data.get("email") or "").strip()
        if (
            email
            and User.objects.filter(email__iexact=email)
            .exclude(pk=self.instance.pk)
            .exists()
        ):
            raise forms.ValidationError("This email is already registered.")
        return email

    def clean(self):
        cleaned = super().clean()

        if cleaned.get("phone_verified") and not cleaned.get("phone"):
            self.add_error(
                "phone", "Enter the phone number before marking it as verified."
            )

        password1 = cleaned.get("new_password1")
        password2 = cleaned.get("new_password2")
        if password1 or password2:
            if password1 != password2:
                self.add_error("new_password2", "The two passwords do not match.")
            else:
                try:
                    password_validation.validate_password(password1, self.instance)
                except ValidationError as error:
                    self.add_error("new_password1", error)
        return cleaned

    def save(self, commit=True):
        user = super().save(commit=False)
        password = self.cleaned_data.get("new_password1")
        if password:
            user.set_password(password)
        if commit:
            user.save()
        return user