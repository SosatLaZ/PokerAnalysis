"""Tests locaux sans dépendances ni images de joueurs."""
import runpy
import unittest
from pathlib import Path

lecture = runpy.run_path(str(Path(__file__).resolve().parents[1] / 'windows' / 'lecture.py'))


def silhouette(largeurs):
    return ''.join(('1' * largeur).center(20, '0') * 2 for largeur in largeurs)


class Lecture(unittest.TestCase):
    def setUp(self):
        self.masques = [
            silhouette([4, 8, 10, 10, 8, 14, 18, 20, 20, 16, 8, 4]),
            silhouette([2, 4, 8, 12, 16, 20, 20, 16, 12, 8, 4, 2]),
            silhouette([10, 16, 20, 20, 20, 18, 16, 14, 10, 8, 4, 2]),
            silhouette([2, 6, 10, 14, 16, 18, 20, 20, 16, 6, 4, 6]),
        ]

    def test_quatre_familles_et_identifiant(self):
        demande = {'type': 'symboles', 'masks': [[m] * 4 for m in self.masques], 'id': 42}
        self.assertEqual(lecture['analyse'](demande), {'id': 42, 'symboles': list('cdhs')})

    def test_trefle_a_tige_longue_et_carreau_large(self):
        trefle = silhouette([6, 9, 10, 12, 18, 19, 20, 17, 9, 4, 7, 7])
        carreau = silhouette([4, 7, 8, 11, 17, 19, 18, 17, 13, 9, 7, 3])
        self.assertEqual(lecture['confirmer']([trefle] * 4), 'c')
        self.assertEqual(lecture['confirmer']([carreau] * 4), 'd')

    def test_ne_pas_deviner(self):
        c, d, _, _ = self.masques
        for groupe in [[c, c], [c, c, c, d], ['0' * 480] * 4, ['1' * 480] * 4,
                       ['10' * 42] * 4, [None] * 4, [c] * 9]:
            self.assertIsNone(lecture['confirmer'](groupe))
        with self.assertRaises(ValueError):
            lecture['analyse']({'type': 'symboles', 'masks': [[c] * 4] * 8})

    def test_segments_chiffres(self):
        for mode in [{}, {'type': 'chiffres'}]:
            retour = lecture['analyse']({**mode, 'masks': [['1110111'] * 7], 'id': 15})
            self.assertEqual(retour['count'], 2)
            self.assertEqual(retour['id'], 15)


if __name__ == '__main__':
    unittest.main()
