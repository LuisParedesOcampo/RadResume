"""Suggested radiobiological parameters for each treatment site.

They are starting points for the physicist, who can edit every value in the app.

Units matter for K. The engine uses K as in RCR Eq(B): BED lost per day, for the
tumour alpha/beta of the preset. Most publications report instead the dose lost per
day in 2 Gy fractions (D_prolif, EQD2). The two are related by

    K = D_prolif x (1 + 2 / (alpha/beta))

For example, 0.74 Gy/day in 2 Gy fractions is 0.89 Gy/day of BED when alpha/beta = 10 Gy.
"""
from dataclasses import dataclass

# How well the K value is supported.
CLINICAL = "Clinical data for this tumour"
LIMITED = "Limited or conflicting clinical data"
ASSUMED = "No peer-reviewed K found: assumed value"
NOT_APPLICABLE = "Not applicable"


@dataclass(frozen=True)
class Source:
    label: str
    url: str


@dataclass(frozen=True)
class Preset:
    category: int
    tumour_ab: float
    k_factor: float  # BED, Gy/day
    t_delay: int  # days
    evidence: str
    basis: str  # where the values come from, shown in the app
    sources: tuple[Source, ...] = ()


def k_from_eqd2_loss(dose_per_day: float, alpha_beta: float) -> float:
    """Convert a dose lost per day in 2 Gy fractions (EQD2) into K (BED)."""
    return dose_per_day * (1 + 2 / alpha_beta)


RCR = Source("RCR 2019, 4th edition",
             "https://www.rcr.ac.uk/system/files/publication/field_publication_files/bfco191_radiotherapy-treatment-interruptions_0.pdf")
RCR_BLADDER = Source("RCR bladder consensus 2023, statement 3.7",
                     "https://www.rcr.ac.uk/media/00nfoiko/rcr-publications_bladder-cancer-rcr-consensus-statements_may-2023.pdf")
HUNTER = Source("Hunter & Hendrikse 2020 (review)", "https://sajo.org.za/index.php/sajo/article/view/91/310")
TANDERUP = Source("Tanderup 2016, retroEMBRACE", "https://www.pubmed.gov/27350396/")
HUANG = Source("Huang 2012", "https://pmc.ncbi.nlm.nih.gov/articles/PMC3369115")
NSCLC_2022 = Source("NSCLC dose-response analysis 2022", "https://www.ncbi.nlm.nih.gov/pmc/articles/PMC9563948/")
GEH = Source("Geh 2006 (abstract)", "https://doi.org/10.1016/j.radonc.2006.01.009")
MACIEJEWSKI = Source("Maciejewski & Majewski 1991 (abstract)", "https://pubmed.ncbi.nlm.nih.gov/1924851/")
POS = Source("Pos 2006", "https://www.osti.gov/biblio/20793396")
HAVILAND = Source("Haviland 2016, START",
                  "https://eprints.soton.ac.uk/399920/2/Prolongation_20of_20overall_20treatment_20time_20as_20a_20cause_20of_20treatment_20failure_20in.pdf")
DALE_EQD2 = Source("Dale, Plataniotis & Jones",
                   "https://spiral.imperial.ac.uk/bitstream/10044/1/109291/6/EQD2%20paper%20accepted%20version.pdf")
THAMES = Source("Thames 2010 (abstract)",
                "https://read.qxmd.com/read/20400191/the-role-of-overall-treatment-time-in-the-outcome-of-radiotherapy-of-prostate-cancer-an-analysis-of-biochemical-failure-in-4839-men-treated-between-1987-and-1995")
VOGELIUS_2013 = Source("Vogelius & Bentzen 2013", "https://pmc.ncbi.nlm.nih.gov/articles/PMC3556929")
VOGELIUS_2020 = Source("Vogelius & Bentzen, 14-trial meta-analysis", "https://pmc.ncbi.nlm.nih.gov/articles/PMC9427116")
SUWINSKI_1998 = Source("Suwinski 1998", "https://pubmed.ncbi.nlm.nih.gov/9869214")
SUWINSKI_2007 = Source("Suwinski 2007", "https://www.osti.gov/biblio/21039583")
TAI = Source("Tai 2008", "https://www.osti.gov/biblio/21039806")
SCLC_2026 = Source("SCLC survival analysis 2026 (preprint, not peer reviewed)",
                   "https://www.medrxiv.org/content/10.64898/2026.06.11.26355440v1.full.pdf")
HCC_2026 = Source("HCC α/β analysis 2026", "https://www.sciencedirect.com/science/article/pii/S0360301626000088")
NING = Source("Ning 1997 (abstract)",
              "https://acsjournals.onlinelibrary.wiley.com/doi/full/10.1002/%28SICI%291097-0142%2819971215%2980:12+%3C2519::AID-CNCR26%3E3.0.CO;2-E")

PRESETS = {
    "Head & Neck (SCC)": Preset(
        1, 10.0, 0.9, 28, CLINICAL,
        "RCR Section 5.4 working values. Pooled estimate of K: 0.89 Gy/day (95% CI 0.35–1.43).",
        (RCR,)),
    "Cervix (SCC)": Preset(
        1, 10.0, 0.9, 19, CLINICAL,
        "One extra week needs about 5 Gy (EQD2) more, which is a K of about 0.86. "
        "Repopulation onset fitted at day 19 (range 11–22). Other estimates of K are lower, about 0.3–0.6.",
        (TANDERUP, HUANG, HUNTER)),
    "Lung (NSCLC)": Preset(
        1, 10.0, 0.5, 20, LIMITED,
        "0.45 Gy/day (EQD2) lost beyond day 20, which is a K of about 0.54. A 2022 analysis found about 0.36 for "
        "radiotherapy alone or sequential chemotherapy, and a much higher but very uncertain loss with concurrent "
        "chemoradiotherapy (EQD2 1.47 Gy/day, 95% CI 0.36–2.57).",
        (HUNTER, NSCLC_2022)),
    "Lung (SCLC, once-daily)": Preset(
        1, 10.0, 0.9, 28, ASSUMED,
        "RCR lists it as Category 1 but gives no K. Head & Neck values are used by analogy. A 2026 preprint, not peer "
        "reviewed, estimated a K above 1.6 Gy/day (95% CI) starting after about 4–5 weeks. It was fitted to 2-year "
        "overall survival and reached the upper limit of the fit (2.0 Gy/day), so it is not used here.",
        (RCR, SCLC_2026)),
    "Oesophagus (SCC / Adenocarcinoma)": Preset(
        1, 10.0, 0.7, 28, LIMITED,
        "0.59 Gy/day lost (95% CI 0.18–0.99), taken as EQD2, which is a K of about 0.71. The same study estimated "
        "α/β = 4.9 Gy (95% CI 1.5–17). T_delay is assumed from Head & Neck.",
        (GEH, RCR)),
    "Anus / Skin / Vulva / Vagina (SCC)": Preset(
        1, 10.0, 0.9, 28, ASSUMED,
        "RCR lists these as Category 1 but gives no K. Head & Neck SCC values are used by analogy.",
        (RCR,)),
    "Bladder": Preset(
        1, 10.0, 0.4, 35, CLINICAL,
        "0.36 Gy/day lost, taken as EQD2, which is a K of about 0.43, starting 5–6 weeks into treatment. Suggested α/β: "
        "10–15 Gy. Category 1 follows the RCR 2023 consensus; the 2019 guideline had it in Category 2.",
        (MACIEJEWSKI, POS, RCR_BLADDER)),
    "Breast": Preset(
        2, 3.5, 0.6, 21, LIMITED,
        "START trials: 0.60 Gy/day (95% CI 0.10–1.18) and α/β = 3.5 Gy. The START figure is an EQD2 loss, which would "
        "be a K of about 0.94. The preset keeps 0.6 with T_delay = 21, as published for gap calculations by Dale et al.",
        (HAVILAND, DALE_EQD2)),
    "Prostate": Preset(
        2, 1.6, 0.5, 31, LIMITED,
        "0.24 Gy/day (EQD2), which is a K of about 0.54; a pooled estimate of 0.31 gives about 0.70. The effect was only "
        "seen at 70 Gy or more. α/β = 1.6 Gy (95% CI 1.3–2.0). Reported onset ranges from 31 days to 5–6 weeks.",
        (THAMES, VOGELIUS_2013, VOGELIUS_2020, HUNTER)),
    "Rectum": Preset(
        2, 10.0, 0.4, 0, LIMITED,
        "0.15 and 0.37 Gy/day (EQD2), which is a K of about 0.2–0.4. α/β = 11.1 Gy when time is included in the fit. "
        "Growth of microscopic disease was seen from the first days, so T_delay = 0; another study suggests 4 weeks.",
        (SUWINSKI_2007, SUWINSKI_1998, HUNTER)),
    "Stomach / Colon / Pancreas": Preset(
        2, 10.0, 0.4, 21, ASSUMED,
        "No site-specific K or T_delay was found. These are the values used in earlier versions of RadResume.",
        ()),
    "Liver (HCC, standard fractionation)": Preset(
        2, 15.0, 0.5, 0, LIMITED,
        "Calculated from one clinical model: α/β = 15 Gy, α = 0.010 per Gy and a doubling time of 128 days give a K of "
        "about 0.54. No onset time is reported. A 2026 analysis, mostly of hypofractionated treatments, found no "
        "significant effect of treatment time, and an α/β that was high but very uncertain.",
        (TAI, HCC_2026)),
    "Kidney (RCC)": Preset(
        2, 3.0, 0.2, 0, ASSUMED,
        "α/β of 2.6–6.9 Gy measured in cell lines. No published K or T_delay was found.",
        (NING,)),
    "Palliative Intent (Category 3)": Preset(
        3, 10.0, 0.0, 0, NOT_APPLICABLE,
        "Overall time is less critical in palliative treatment (RCR Section 3.3), so no repopulation is modelled.",
        (RCR,)),
    "Custom Configuration": Preset(
        1, 10.0, 0.6, 28, NOT_APPLICABLE,
        "Generic starting values. Enter your own parameters below.",
        ()),
}
