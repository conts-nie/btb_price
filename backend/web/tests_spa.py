import re

from django.conf import settings
from django.contrib.staticfiles.views import serve as serve_static
from django.test import RequestFactory, TestCase, override_settings


class SpaServingTests(TestCase):
    def test_spa_routes_return_react_index_html(self):
        for route in ("/", "/browse", "/my-prices", "/submit", "/manage", "/manage/review", "/manage/profile"):
            with self.subTest(route=route):
                res = self.client.get(route)
                self.assertEqual(res.status_code, 200)
                self.assertEqual(
                    res.headers.get("Referrer-Policy"),
                    "strict-origin-when-cross-origin",
                )
                self.assertIn("no-store", res.headers.get("Cache-Control", ""))
                body = res.content.decode("utf-8")
                self.assertIn('<div id="root"></div>', body)
                self.assertIn("/static/assets/", body)

    @override_settings(DEBUG=True)
    def test_built_static_assets_serve_with_valid_mime_types(self):
        html = self.client.get("/").content.decode("utf-8")
        js_match = re.search(r'/static/(assets/[^"]+\.js)', html)
        css_match = re.search(r'/static/(assets/[^"]+\.css)', html)
        self.assertIsNotNone(js_match)
        self.assertIsNotNone(css_match)

        rf = RequestFactory()
        for rel_path, expected_mime in (
            (js_match.group(1), "javascript"),
            (css_match.group(1), "text/css"),
            ("favicon.svg", "svg"),
        ):
            res = serve_static(rf.get(f"/static/{rel_path}"), rel_path)
            try:
                self.assertEqual(res.status_code, 200)
                self.assertIn(expected_mime, res.headers.get("Content-Type", ""))
            finally:
                res.close()

    def test_api_and_admin_are_not_intercepted_by_spa_catch_all(self):
        api_ok = self.client.get("/api/home/")
        self.assertEqual(api_ok.status_code, 200)
        self.assertIn("application/json", api_ok.headers.get("Content-Type", ""))

        api_missing = self.client.get("/api/nonexistent-endpoint/")
        self.assertEqual(api_missing.status_code, 404)
        self.assertNotIn('<div id="root"></div>', api_missing.content.decode("utf-8", errors="ignore"))

        admin_res = self.client.get("/admin/")
        self.assertEqual(admin_res.status_code, 302)
        self.assertIn("/admin/login/", admin_res.headers.get("Location", ""))

    def test_frontend_dist_index_exists(self):
        self.assertTrue((settings.FRONTEND_DIST_DIR / "index.html").exists())
