# 🧬 RadResume: RCR Radiotherapy Interruption and dose compensation Calculator


![Streamlit](https://img.shields.io/badge/Streamlit-FF4B4B?style=for-the-badge&logo=Streamlit&logoColor=white)
![Python](https://img.shields.io/badge/Python-3776AB?style=for-the-badge&logo=python&logoColor=white)
<!--![Medical Physics](https://img.shields.io/badge/Medical_Physics-Clinical_Tool-01579b?style=for-the-badge) -->



**RadResume** is a calculator designed for Medical Physicists and Radiation Oncologists. It calculates biological compensation for radiotherapy interruptions based strictly on the **Royal College of Radiologists (RCR) "The timely delivery of radical radiotherapy: guidelines for the management of unscheduled treatment interruptions Fourth edition" (2019)**.
[https://www.rcr.ac.uk/our-services/all-our-publications/clinical-oncology-publications/timely-delivery-of-radical-radiotherapy-guidelines-for-the-management-of-unscheduled-treatment-interruptions-fourth-edition/]

Unscheduled interruptions in radical radiotherapy allow tumour cells to repopulate, increasing the risk of local recurrence. RadResume helps clinical teams calculate the compensation needed — additional fractions, adjusted dose, or accelerated scheduling — to recover the prescribed biological dose when treatment is delayed. Based on the RCR 4th Edition guidelines (2019)."

🚀 **Open RadResume: <https://radresume.pages.dev/>**

It is free, needs no account and runs entirely in your browser: the cases you enter are not sent or stored anywhere. Google Analytics counts visits and does not receive case data. The source is in [`web/`](web/).

The original Streamlit version is still available at <https://radresume.streamlit.app/>. Both give the same results, which is checked automatically on every change.

## 🌟 Key Features

*   **Strict RCR Compliance:** Uses the exact mathematical formulations from RCR Appendix B (Equation B), properly handling Overall Treatment Time (OTT) extensions, $T_{delay}$, and tumor repopulation ($K$ factors).
*   **Suggested Clinical Presets:** Loads literature-based parameters (Category, $\alpha/\beta$, $K$, $T_{delay}$) for common treatment sites (e.g., Head & Neck, Prostate, Rectum, Palliative). Each one shows its sources and evidence level, and every value can be edited.
*   **Full Treatment Calendar:** Builds the planned and the actual schedule day by day, with rest days and holidays, so OTT and the days needed by every option come from real dates.
*   **Visual Calendar:** Shows the first fraction, the interruption, the missed days, the restart and the end date of every recovery option next to the date fields.
*   **End Dates Side by Side:** Compares when the course would finish with weekend treatment, BID, dose adjustment or added fractions, and the tumour BED difference of each one.
*   **Hierarchical Action Plans:** Suggests compensations following the clinical priority established by the RCR:
    1.  Linac Transfer / Weekend Treatments.
    2.  BID (Twice-a-day) Scheduling.
    3.  Exact Dose per Fraction Adjustment.
    4.  Adding Extra Fractions (Standard Extension).
*   **Normal Tissue Tolerance (BED3):** Automatically calculates and monitors the Biological Effective Dose for late-responding normal tissues, issuing clinical warnings if the proposed compensation exceeds the original prescription budget by >5%.
*   **Clinical Governance (IR(ME)R 2017):** Generates an exportable `.txt` Audit Record detailing all calculation parameters, biological delays, and clinical decisions for departmental filing and compliance.

## 🚀 Installation & Setup

To run the web version locally, see [`web/README.md`](web/README.md).

To run the Streamlit version locally, you need Python installed on your system. Follow these steps:

1. **Clone the repository:**
   ```bash
    git clone [https://github.com/YourUsername/RadResume.git](https://github.com/YourUsername/RadResume.git)
    cd RadResume
2. **Create a virtual environment (Recommended):**
   ```bash
    python -m venv venv
    source venv/bin/activate  # On Windows use: venv\Scripts\activate
3. **Install the required dependencies:**
    ```bash
    pip install streamlit
4. **Run the application:**
    ```bash
    streamlit run Interruptions.py
   
## 📚 Suggested Parameters

These are starting values, not recommendations. The RCR guideline only gives K and T_delay for Head & Neck. Sources for each site are in `presets.py` and in the app.

| Site | RCR category | Tumour α/β (Gy) | K (Gy/day, BED) | T_delay (days) | Evidence for K |
| --- | --- | --- | --- | --- | --- |
| Head & Neck (SCC) | 1 | 10 | 0.9 | 28 | Clinical data for this tumour |
| Cervix (SCC) | 1 | 10 | 0.9 | 19 | Clinical data for this tumour |
| Lung (NSCLC) | 1 | 10 | 0.5 | 20 | Limited or conflicting clinical data |
| Lung (SCLC, once-daily) | 1 | 10 | 0.9 | 28 | No peer-reviewed K found: assumed value |
| Oesophagus (SCC / Adenocarcinoma) | 1 | 10 | 0.7 | 28 | Limited or conflicting clinical data |
| Anus / Skin / Vulva / Vagina (SCC) | 1 | 10 | 0.9 | 28 | No peer-reviewed K found: assumed value |
| Bladder | 1 | 10 | 0.4 | 35 | Clinical data for this tumour |
| Breast | 2 | 3.5 | 0.6 | 21 | Limited or conflicting clinical data |
| Prostate | 2 | 1.6 | 0.5 | 31 | Limited or conflicting clinical data |
| Rectum | 2 | 10 | 0.4 | 0 | Limited or conflicting clinical data |
| Stomach / Colon / Pancreas | 2 | 10 | 0.4 | 21 | No peer-reviewed K found: assumed value |
| Liver (HCC, standard fractionation) | 2 | 15 | 0.5 | 0 | Limited or conflicting clinical data |
| Kidney (RCC) | 2 | 3 | 0.2 | 0 | No peer-reviewed K found: assumed value |
| Palliative Intent (Category 3) | 3 | 10 | 0 | 0 | Not applicable |

K is a loss of **BED** per day. Many papers report the loss in 2 Gy fractions (EQD2) instead: K = EQD2 loss × (1 + 2 / (α/β)).

## ✅ Tests

The calculation engine (`engine.py`) is tested against the four worked examples in RCR Appendix B:

```bash
pip install -r requirements.txt pytest
python -m pytest
```

The web version is tested against results exported from the Python code. See [`web/README.md`](web/README.md).

## 💻 How to Use
1. **Select Protocol:** Select the "Treatment site / intent". The app will load suggested parameters from the literature and show where they come from. You can change any of them if clinically justified.

2. **Input Original Prescription:** Enter the total prescribed dose, the total number of fractions and the fractions per day (one, or two for BID courses).

3. **Set Current Status:** Input how many fractions have already been delivered before the interruption.

4. **Define the Gap:** Enter the date of the last delivered fraction and the expected restart date. The app calculates the date of the first fraction from the fractions delivered, the fractions per day, rest days and holidays. Change it only if sessions were missed earlier in the course. Configure your department's standard rest days (e.g., weekends) and mark which holidays the original plan did or did not include.

5. **Review the Results:** View the precise OTT extension, BED metrics and the compensation options in the RCR order of preference. The web version updates them as you type. In the Streamlit version, click "CALCULATE NEW PRESCRIPTION".

6. **Audit & Export:** Review the BED of each option if needed, and download the Audit Record for your clinical governance files.


## ⚠️ Legal Disclaimer & Terms of Use
Notice: This software is intended for educational and research purposes only. It is not a medical device and has not been cleared by any regulatory body (e.g., FDA, CE, MHRA) for clinical use.

* **Responsibility:** The user assumes all responsibility for the interpretation and clinical application of the results provided by this tool.
* **Verification:** Calculations must be independently verified by a certified Medical Physicist or Radiation Oncologist before making any clinical decisions.
* **Liability:** The developers of RadResume shall not be held liable for any damages, clinical errors, or consequences arising from the use or misuse of this software.
* **Compliance:** Any change to fractionation or dose schedules must be authorized and justified by the prescribing practitioner, in accordance with local regulations (e.g., IR(ME)R 2017 in the UK).

**LinkedIn:** Luis Fernando Paredes, [https://www.linkedin.com/in/lfparedes1/].

Clinical Medical Physicist
