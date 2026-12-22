import math

import pytest

from presets import ASSUMED, CLINICAL, LIMITED, PRESETS, k_from_eqd2_loss


def test_conversion_matches_the_head_and_neck_example():
    assert k_from_eqd2_loss(0.74, 10) == pytest.approx(0.89, abs=0.005)


@pytest.mark.parametrize("site, eqd2_loss_per_day", [
    ("Cervix (SCC)", 5 / 7),
    ("Lung (NSCLC)", 0.45),
    ("Oesophagus (SCC / Adenocarcinoma)", 0.59),
    ("Bladder", 0.36),
    ("Prostate", 0.24),
    ("Rectum", 0.37),
])
def test_k_is_the_published_loss_converted_to_bed(site, eqd2_loss_per_day):
    preset = PRESETS[site]
    assert preset.k_factor == pytest.approx(k_from_eqd2_loss(eqd2_loss_per_day, preset.tumour_ab), abs=0.051)


def test_liver_k_follows_from_the_published_model():
    assert PRESETS["Liver (HCC, standard fractionation)"].k_factor == pytest.approx(
        math.log(2) / (0.010 * 128), abs=0.051)


def test_head_and_neck_uses_the_rcr_values():
    preset = PRESETS["Head & Neck (SCC)"]
    assert (preset.tumour_ab, preset.k_factor, preset.t_delay) == (10.0, 0.9, 28)


def test_every_preset_explains_its_values():
    for name, preset in PRESETS.items():
        assert preset.basis, name
        if preset.evidence in (CLINICAL, LIMITED):
            assert preset.sources, name
        if preset.evidence == ASSUMED:
            assert "No " in preset.basis or "no K" in preset.basis, name
