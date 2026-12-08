from django.core.validators import RegexValidator
from django.utils.deconstruct import deconstructible


@deconstructible
class UsernameWithSpacesValidator(RegexValidator):
    """Letters, numbers and . @ + - _ , with single spaces allowed between words."""

    regex = r"^[\w.@+\-]+(?: [\w.@+\-]+)*\Z"
    message = "Enter a valid username. Use letters, numbers, single spaces and . @ + - _ only."
    flags = 0