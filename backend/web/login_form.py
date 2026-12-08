from django.contrib.auth.forms import AuthenticationForm

from .forms import BootstrapMixin


class PhoneLoginForm(BootstrapMixin, AuthenticationForm):
    """The login form: the first box takes a phone number (a username still works)."""

    error_messages = {
        **AuthenticationForm.error_messages,
        "invalid_login": "Wrong phone number or password. Please try again.",
    }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        field = self.fields["username"]
        field.label = "Phone number"
        field.widget.attrs.update({
            "inputmode": "tel",
            "placeholder": "e.g. 012 345 678",
            "autocomplete": "username",
        })