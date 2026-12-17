import unittest
from unittest.mock import patch

from scripts.player_photos import OfficialPhoto, collect, slug


class FighterPhotoTest(unittest.TestCase):
    ufc = 'https://www.ufc.com/images/styles/athlete_bio_full_body/s3/2026/example.png'
    pfl = 'https://pflmma-prod.s3.amazonaws.com/fighters/bodyshots/example.png'

    def test_ufc_requires_matching_hero(self):
        page = OfficialPhoto('UFC', 'José Smith')
        for label, css, url in [
            ('Someone Else', 'hero-profile__image', self.ufc),
            ('Jose Smith', 'thumbnail', self.ufc),
            ('Jose Smith', 'hero-profile__image', self.ufc.replace('ufc.com', 'ufc.com.example.org')),
        ]:
            page.feed(f'<img alt="{label}" class="{css}" src="{url}">')
            self.assertIsNone(page.result())
        page.feed(f'<img alt="Jose Smith" class="hero-profile__image" src="{self.ufc}">')
        self.assertEqual(page.result(), self.ufc)
        self.assertEqual(slug("José Smith"), "jose-smith")

    def test_pfl_rejects_unrelated_and_generic_photos(self):
        page = OfficialPhoto('PFL', 'Test Name')
        page.feed('<meta property="og:title" content="Different Name | PFL">')
        page.feed(f'<img src="{self.pfl}" class="fighter-body">')
        self.assertIsNone(page.result())
        page = OfficialPhoto('PFL', 'Test Name')
        page.feed('<meta property="og:title" content="Test Name Fighter Bio – PFL | PFL">')
        generic = self.pfl.replace('example.png', 'default.png')
        page.feed(f'<img src="{generic}" class="fighter-body">')
        self.assertIsNone(page.result())
        page.feed(f'<img src="{self.pfl}" class="fighter-body">')
        self.assertEqual(page.result(), self.pfl)
        other = self.pfl.replace('example.png', 'other.png')
        page.feed(f'<img src="{other}" class="fighter-body">')
        self.assertIsNone(page.result())

    @patch('scripts.player_photos.read_page', side_effect=TimeoutError)
    def test_failure_and_invalid_profile_path(self, read):
        self.assertIsNone(collect(('UFC', '../a', 'A'))[1])
        read.assert_not_called()
        self.assertIsNone(collect(('UFC', 'test', 'Test'))[1])
        read.assert_called_once_with('https://www.ufc.com/athlete/test')
