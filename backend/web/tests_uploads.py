import io
import os

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase
from PIL import Image

from prices.serializers import MAX_PHOTO_BYTES

from .forms import SubmitPriceForm
from .manage_banners import BannerForm


def image_file(name="photo.png", fmt="PNG", content_type="image/png"):
    buffer = io.BytesIO()
    Image.new("RGB", (20, 20), "red").save(buffer, format=fmt)
    return SimpleUploadedFile(name, buffer.getvalue(), content_type=content_type)


def big_image_file():
    # Random pixels cannot be compressed, so this PNG is about 8.7 MB.
    side = 1700
    image = Image.frombytes("RGB", (side, side), os.urandom(side * side * 3))
    buffer = io.BytesIO()
    image.save(buffer, format="PNG")
    return SimpleUploadedFile("big.png", buffer.getvalue(), content_type="image/png")


def fake_image_file():
    return SimpleUploadedFile(
        "evil.jpg", b"<script>alert(1)</script>", content_type="image/jpeg"
    )


class PriceFormPhotoTests(TestCase):
    def photo_errors(self, upload):
        form = SubmitPriceForm(data={}, files={"photo": upload})
        form.is_valid()
        return form.errors.get("photo")

    def test_png_is_accepted(self):
        self.assertIsNone(self.photo_errors(image_file()))

    def test_jpeg_is_accepted(self):
        upload = image_file("photo.jpg", "JPEG", "image/jpeg")
        self.assertIsNone(self.photo_errors(upload))

    def test_gif_is_rejected(self):
        upload = image_file("photo.gif", "GIF", "image/gif")
        self.assertIsNotNone(self.photo_errors(upload))

    def test_text_file_renamed_to_jpg_is_rejected(self):
        self.assertIsNotNone(self.photo_errors(fake_image_file()))

    def test_oversized_photo_is_rejected(self):
        upload = big_image_file()
        self.assertGreater(upload.size, MAX_PHOTO_BYTES)
        errors = self.photo_errors(upload)
        self.assertIsNotNone(errors)
        self.assertIn("5 MB", str(errors))


class BannerFormImageTests(TestCase):
    def image_errors(self, upload):
        form = BannerForm(data={"title": "Test banner"}, files={"image": upload})
        form.is_valid()
        return form.errors.get("image")

    def test_png_is_accepted(self):
        self.assertIsNone(self.image_errors(image_file()))

    def test_gif_is_rejected(self):
        upload = image_file("banner.gif", "GIF", "image/gif")
        self.assertIsNotNone(self.image_errors(upload))

    def test_text_file_renamed_to_jpg_is_rejected(self):
        self.assertIsNotNone(self.image_errors(fake_image_file()))

    def test_oversized_image_is_rejected(self):
        errors = self.image_errors(big_image_file())
        self.assertIsNotNone(errors)
        self.assertIn("5 MB", str(errors))