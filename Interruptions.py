from datetime import date, timedelta

import streamlit as st

import calendar_view
import engine
import recovery_options
from presets import PRESETS

# 1. Page Configuration (RadResume Identity)
st.set_page_config(
    page_title="RadResume | RCR Radiotherapy Interruption Calculator",
    page_icon="📅",
    layout="wide"
)

# --- CSS STYLES FOR RADRESUME LOOK & FEEL ---
st.markdown("""
    <style>
    .main {
        background-color: #f8f9fa;
    }
    .stMetric {
        background-color: #ffffff;
        padding: 15px;
        border-radius: 10px;
        box-shadow: 0 2px 4px rgba(0,0,0,0.05);
    }
    </style>
    """, unsafe_allow_html=True)

st.title("📅 RadResume: Radiotherapy Interruptions & dose compensation")
st.info("**RadResume has a new home: [radresume.pages.dev](https://radresume.pages.dev/).** Same calculations, always "
        "available and faster. This version will remain online for now.", icon="🌐")
st.info("Calculates the dose compensation required when a radiotherapy course is interrupted by machine breakdown, patient illness or any unplanned event, based on RCR guidelines for the management of unscheduled treatment interruptions, Fourth edition(2019).")

# =============================================================
# 2. SIDEBAR: RADIOBIOLOGY (System Configuration)
# =============================================================
st.sidebar.header("🧮 Radiobiological Settings")

with st.sidebar:
    st.subheader("Clinical Protocol (Suggested Presets)")

    # 1. Main clinical selector
    selected_protocol = st.selectbox(
        "Select Treatment Site / Intent",
        list(PRESETS),
        help="Loads suggested values from the literature. You can edit all of them below."
    )

    # 2. Load the selected preset and show where its values come from
    preset = PRESETS[selected_protocol]
    cat_labels = {1: "Category 1 (Fast)", 2: "Category 2 (Standard)", 3: "Category 3 (Palliative)"}
    st.caption(f"**Evidence for K:** {preset.evidence}")
    with st.expander("📚 Where these values come from"):
        st.markdown(preset.basis)
        for source in preset.sources:
            st.markdown(f"- [{source.label}]({source.url})")
        st.caption("K is a BED loss per day. Publications often report it as dose in 2 Gy fractions (EQD2): "
                   "K = EQD2 loss × (1 + 2 / (α/β)).")

    # 3. Advanced parameters, hidden by default
    with st.expander("⚙️ Modify selected Radiobiology Parameters"):
        st.caption("Suggested values only. Change any of them if clinically justified.")

        rcr_category_num = st.number_input("RCR Category", min_value=1, max_value=3, value=preset.category)
        tumour_ab = st.number_input("Tumour α/β (Gy)", min_value=1.0, value=preset.tumour_ab, step=0.5)
        k_factor = st.number_input("K Factor (Gy/day)", min_value=0.0, value=preset.k_factor, step=0.1)
        t_delay = st.number_input("T_delay (Days)", min_value=0, value=preset.t_delay, step=1)

        st.divider()
        st.caption("Normal Tissue (OARs)")
        normal_ab = st.number_input("Normal Tissue α/β (Gy)", min_value=1.0, value=3.0, step=0.5)

    # 4. Always show the parameters in use
    is_edited = (rcr_category_num, tumour_ab, k_factor, t_delay) != (
        preset.category, preset.tumour_ab, preset.k_factor, preset.t_delay)
    st.info(f"""
        **{cat_labels[rcr_category_num]}**
        - **Tumour α/β:** {tumour_ab} Gy
        - **Loss (K):** {k_factor} Gy/day
        - **T_delay:** {t_delay} days
        - **OARs α/β:** {normal_ab} Gy
        """)
    if is_edited:
        st.caption("✏️ Edited: these values differ from the suggested ones.")

    st.divider()
    st.caption("Global LQ Model Configuration.")

# =============================================================
# 3. MAIN WINDOW: CLINICAL DATA (Single Column)
# =============================================================
WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
FRACTIONS_PER_DAY = {"1 (once daily)": 1, "2 (twice daily, BID)": 2}


def format_date(day):
    return day.strftime("%a %d %b %Y")


def holiday_selector(label, key, first_day, last_day, rest_weekdays, help_text):
    """Multiselect of dates. Dates already chosen stay available if the range moves."""
    chosen = set(st.session_state.get(key, []))
    in_range = {
        first_day + timedelta(days=i)
        for i in range((last_day - first_day).days + 1)
        if (first_day + timedelta(days=i)).weekday() not in rest_weekdays
    }
    return frozenset(
        st.multiselect(label, options=sorted(in_range | chosen), format_func=format_date, key=key, help=help_text)
    )


def mark_start_date_edited():
    # Clearing the field goes back to the calculated date.
    st.session_state["start_date_edited"] = st.session_state["start_date"] is not None


def use_calculated_start_date():
    st.session_state["start_date_edited"] = False


# Dates live in session state so that no other field can reset them.
st.session_state.setdefault("start_date", None)
st.session_state.setdefault("start_date_edited", False)
st.session_state.setdefault("last_fraction_date", date.today())
st.session_state.setdefault("restart_date", date.today() + timedelta(days=1))

col_input, col_space, col_results = st.columns([1.2, 0.1, 1.2])

with col_input:
    st.subheader("📋 Treatment & Interruption Data")

    # 1. Original Prescription
    with st.container():
        st.markdown("### 1. Original Prescription")
        col_p1, col_p2 = st.columns(2)

        with col_p1:
            total_dose = st.number_input("Total Prescribed Dose (Gy)", min_value=0.1, value=60.0, step=1.0)
            total_fractions = st.number_input("Total number of fractions", min_value=1, value=30, step=1)

        with col_p2:
            dose_per_fraction = total_dose / total_fractions
            st.number_input("Dose per Fraction (Gy)", value=float(dose_per_fraction), disabled=True,
                            help="Calculated automatically: Total Dose / Total Fractions")
            fractions_per_day = FRACTIONS_PER_DAY[st.selectbox(
                "Prescribed fractions per day", list(FRACTIONS_PER_DAY),
                help="Schedule of the original prescription, before the interruption.")]

    st.write("")

    # 2. Current Status
    with st.container():
        st.markdown("### 2. Current Status")
        # No max_value here: tying it to the total makes Streamlit reset this field
        # to its default whenever the total changes. The engine validates the range.
        delivered_fractions = st.number_input("Fractions already delivered", min_value=1, value=10, step=1)

    st.write("")

    # 3. Interruption Details
    with st.container():
        st.markdown("### 3. Interruption Details")
        last_fraction_date = st.date_input("Date of last fraction delivered", key="last_fraction_date")
        # Filled in below, once the rest days and holidays are known.
        start_date_area = st.container()
        restart_date = st.date_input("Expected restart date", key="restart_date")
        # Filled in below, once every input is known.
        calendar_area = st.container()
        treat_on_rest_days = st.checkbox(
            "Treat on rest days (weekends) after the gap",
            help="Uses every day from the restart date, including weekends, until the course is complete.")

        with st.expander("⚙️ Department Configuration (Rest Days & Holidays)"):
            rest_days = st.multiselect("Standard machine rest days", options=WEEKDAYS, default=["Saturday", "Sunday"])
            rest_weekdays = frozenset(WEEKDAYS.index(d) for d in rest_days)

            first_day = min(last_fraction_date - timedelta(days=2 * int(delivered_fractions) + 14),
                            st.session_state["start_date"] or last_fraction_date)
            last_day = max(last_fraction_date, restart_date) + timedelta(weeks=26)
            planned_holidays = holiday_selector(
                "Holidays already included in the original plan", "planned_holidays", first_day, last_day,
                rest_weekdays, "Closed days the prescribed schedule already allowed for. They are not a delay.")
            unplanned_holidays = holiday_selector(
                "Holidays NOT included in the original plan", "unplanned_holidays", first_day, last_day,
                rest_weekdays, "Closed days that interrupt the prescribed schedule. They count as missed days "
                               "(RCR Section 4.1.2).") - planned_holidays

        # The first fraction date follows from the last one unless the user types another.
        suggested_start = engine.suggest_start_date(
            last_fraction_date, int(delivered_fractions), fractions_per_day, rest_weekdays,
            planned_holidays | unplanned_holidays)
        if not st.session_state["start_date_edited"]:
            st.session_state["start_date"] = suggested_start
        with start_date_area:
            start_date = st.date_input("Date of first fraction delivered", key="start_date",
                                       on_change=mark_start_date_edited,
                                       help="Calculated from the last fraction, the fractions delivered, the fractions "
                                            "per day, rest days and holidays. Change it if sessions were missed "
                                            "earlier in the course.")
            if not st.session_state["start_date_edited"]:
                st.caption("🔄 Calculated automatically. Change it only if sessions were missed before this gap.")
            elif suggested_start:
                st.caption(f"✏️ Entered by you. Calculated date: {format_date(suggested_start)}.")
                st.button("Use calculated date", on_click=use_calculated_start_date)

    st.write("")

    # 4. Clinical Intent
    with st.container():
        st.markdown("### 4. Clinical Intent")
        c1, c2 = st.columns(2)
        with c1:
            is_palliative = st.checkbox("Palliative intent", value=(rcr_category_num == 3),
                                        disabled=(rcr_category_num == 3))
        with c2:
            is_sabr = st.checkbox("SABR / SRS Treatment", help="Accelerated scheduling is contraindicated for SABR.")

    inputs = engine.CourseInputs(
        total_dose=total_dose,
        total_fractions=int(total_fractions),
        delivered_fractions=int(delivered_fractions),
        start_date=start_date,
        last_fraction_date=last_fraction_date,
        restart_date=restart_date,
        tumour_ab=tumour_ab,
        k_factor=k_factor,
        t_delay=int(t_delay),
        normal_ab=normal_ab,
        rest_weekdays=rest_weekdays,
        planned_holidays=planned_holidays,
        unplanned_holidays=unplanned_holidays,
        treat_on_rest_days=treat_on_rest_days,
        fractions_per_day=fractions_per_day,
    )
    errors = engine.validate(inputs)
    result = None if errors else engine.calculate(inputs)

    # Palliative and SABR courses have no calculated recovery options.
    options = recovery_options.list_options(inputs, result) if result and not (is_palliative or is_sabr) else []

    if calendar_view.can_draw(inputs):
        with calendar_area:
            st.markdown(calendar_view.render(inputs, result, options), unsafe_allow_html=True)

    if last_fraction_date.weekday() in rest_weekdays or last_fraction_date in planned_holidays | unplanned_holidays:
        st.warning(f"⚠️ The last fraction date ({format_date(last_fraction_date)}) is a rest day or holiday. "
                   f"Check it, unless the patient was treated that day.")

    if result:
        if result.missed_days == 0 and result.ott_extension == 0:
            st.success("✅ No treatment days missed and no extension of the overall treatment time.")
        else:
            st.info(f"Missed treatment days in this gap: **{result.missed_days}** \n\n"
                    f"Extension of overall treatment time (OTT) if no action is taken: **{result.ott_extension} days** "
                    f"(finish {format_date(result.unchanged.end_date)} instead of {format_date(result.planned_end_date)})")
        mismatch = engine.delivery_mismatch(inputs)
        if mismatch > 0:
            st.warning(f"⚠️ There are {mismatch} more treatment day(s) between the first and last fraction than "
                       f"the delivered fractions needed. Check the dates. If sessions were missed earlier in the course, "
                       f"their delay is already included in this calculation.")
        elif mismatch < 0:
            st.warning(f"⚠️ The delivered fractions need {-mismatch} more treatment day(s) than there are between the "
                       f"first and last fraction. Check the dates and the fractions per day, unless extra fractions "
                       f"were given on some days or on rest days.")

    st.write("")
    if st.button("CALCULATE NEW PRESCRIPTION", use_container_width=True, type="primary"):
        st.session_state["calculated_for"] = (inputs, selected_protocol, rcr_category_num, is_palliative, is_sabr)

# =============================================================
# 4. MAIN WINDOW: RESULTS
# =============================================================


def show_priority_alert(extension, category):
    """Urgency of the delay for radical treatment (RCR Sections 3.1 and 3.2)."""
    if category == 2:
        if extension > 5:
            st.error(
                f"🔴 **RCR CATEGORY 2:** OTT prolongation of **{extension} days** exceeds 5 days. Some form of compensation should be introduced (RCR Section 3.2). Transfer to matched linac is the preferred first option (RCR Section 5.1).")
        elif extension > 2:
            st.warning(
                f"⚠️ **RCR CATEGORY 2:** OTT prolongation of **{extension} days** exceeds the recommended 2 days. Up to 5 days may not affect outcome, but no safe limit has been established. Avoid further delay and consider compensation (RCR Section 3.2).")
        else:
            st.info(
                f"ℹ️ **RCR CATEGORY 2:** OTT prolonged by {extension} day(s), within the recommended 2-day limit. Avoid further delay (RCR Section 3.2).")
    elif extension > 2:
        st.error(
            f"🔴 **RCR PRIORITY ACTION:** OTT prolongation of **{extension} days** exceeds the 2-day standard. Immediate compensation required. Transfer to matched linac is the preferred first option (RCR Section 5.1).")
    else:
        st.warning(
            f"⚠️ OTT prolonged by {extension} day(s). Compensation recommended per RCR guidelines.")


def show_normal_tissue_check(option):
    """Whole-course normal tissue BED against the prescription (RCR Appendix B, Example 3)."""
    excess = option.normal_bed_excess_pct
    if excess > 5:
        st.error(
            f"🚫 **NORMAL TISSUE TOLERANCE WARNING:** Whole-course normal tissue BED is **{excess:.1f}%** above the prescribed value. Review with clinical team before prescribing (RCR Appendix B, Step 6).")
    elif excess >= 0.05:
        st.warning(
            f"⚠️ Whole-course normal tissue BED is **{excess:.1f}%** above the prescribed value. Consider splitting the difference as per RCR Example 3.")


def describe_tumour_difference(option):
    difference = option.tumour_bed_difference
    if abs(difference) < 0.005:
        return "Tumour BED matches the prescribed value."
    return f"Tumour BED **{'excess' if difference > 0 else 'deficit'}: {abs(difference):.2f} Gy**."


with col_results:
    calculated_for = st.session_state.get("calculated_for")
    is_current = calculated_for == (inputs, selected_protocol, rcr_category_num, is_palliative, is_sabr)

    # Results stay on screen across reruns (such as the report download) and are
    # hidden as soon as any input differs from the ones they were calculated for.
    if calculated_for and is_current and errors:
        for message in errors:
            st.error(message)

    elif calculated_for and is_current:
        remaining = inputs.remaining_fractions
        extension = result.ott_extension
        daily_text = "One fraction" if fractions_per_day == 1 else "Two fractions"

        # --- Priority alert by RCR category ---
        # SABR is excluded: the guideline has no thresholds for it.
        if extension > 0 and not is_palliative and not is_sabr:
            show_priority_alert(extension, rcr_category_num)

        st.subheader("🎯 Compensation Options")
        st.write("")

        # --- CLINICAL LOGIC: PALLIATIVE VS RADICAL ---
        if is_palliative:
            st.markdown(f"""
            <div style="background-color:#fff3e0; padding:20px; border-radius:10px; border-left: 5px solid #e65100;">
                <h4 style="margin:0; color:#e65100;">Action Plan (Palliative):</h4>
                <p style="margin-top:10px; color:#333;">Complete the original {remaining} pending fractions.</p>
            </div>
            """, unsafe_allow_html=True)

            if extension > 7:
                st.warning(
                    f"⚠️ **RCR Category 3:** Prolongation of {extension} days exceeds the 7-day threshold. Compensation may be required (RCR Section 3.3). Clinical judgement required — consider hypofractionation options.")
            else:
                st.success(
                    f"✅ **RCR Category 3:** Prolongation of {extension} days is within acceptable range. No extra compensation strictly required.")

        elif is_sabr:
            st.error(
                "🚫 **NO DOSE CALCULATION FOR SABR:** There are not enough clinical data to estimate the effect of SABR delays on tumour control, so no dose change is proposed (RCR Section 5.5).")
            st.info(
                f"📅 **Action:** Resume the remaining {remaining} fraction(s) of {dose_per_fraction:.2f} Gy on non-consecutive days. Twice-daily or accelerated treatment is not appropriate. Any other change needs a decision by the clinical team.")

        else:
            # --- PREFERRED CLINICAL OPTION (PERMANENT BANNER) ---
            st.markdown("""
            <div style="background-color:#e8f5e9; padding:15px; border-radius:8px; border-left: 5px solid #2e7d32; margin-bottom: 20px;">
                <h4 style="margin:0; color:#2e7d32;">🥇 Primary RCR Recommendation: Linac Transfer</h4>
                <p style="margin:5px 0 0 0; font-size:0.95em; color:#333;">
                    Transfer the patient to a matched machine on the same day or treat on a planned rest day (weekend). 
                    <b>If this keeps the original end date, no biological extension (OTT) occurs</b> and the original prescription remains unchanged. 
                    If this is not logistically possible, evaluate the calculated options below.
                </p>
            </div>
            """, unsafe_allow_html=True)

            # --- END DATES SIDE BY SIDE ---
            if options:
                end_date_rows = [("No compensation", f"{remaining} fx of {dose_per_fraction:.2f} Gy",
                                  result.unchanged.end_date, result.unchanged.tumour_bed_difference)]
                end_date_rows += [(f"**{o.letter}** · {o.name}", o.schedule, o.end_date, o.tumour_bed_difference)
                                  for o in options]
                no_wrap = "\N{NO-BREAK SPACE}"
                table = "\n".join(
                    f"| {name} | {schedule} | **{format_date(end).replace(' ', no_wrap)}** | "
                    f"{recovery_options.describe_delay(end, result.planned_end_date)} | "
                    f"{recovery_options.signed_bed(difference)} |"
                    for name, schedule, end, difference in end_date_rows)
                st.markdown(f"""
#### 🏁 Possible end dates

Original end date: **{format_date(result.planned_end_date)}**

| Option | Treatment after the gap | Finishes | vs plan | Tumour BED vs plan (Gy) |
| --- | --- | --- | --- | --- |
{table}
""")
                st.caption("The letters mark each end date on the calendar. A negative BED difference means the option "
                           "does not fully recover the delay. Options that cannot be used here are explained in "
                           "their tab.")

            # --- CALCULATED OPTIONS (3 TABS) ---
            tab1, tab2, tab3 = st.tabs(["1️⃣ BID Scheduling", "2️⃣ Exact Dose Adjustment", "⚠️ 3️⃣ Add Fractions"])

            with tab1:
                bid = result.bid
                if fractions_per_day == 2:
                    if bid.feasible:
                        st.success(
                            "The remaining fractions fit before the original end date at the prescribed two fractions per day.")
                    else:
                        st.error(
                            f"🚫 **NOT AVAILABLE:** This course is already given twice daily, and {remaining} fractions do not fit in the {bid.available_days} treatment day(s) left until the original end date ({format_date(result.planned_end_date)}). Consider treating on rest days or evaluate the other options.")
                elif dose_per_fraction > engine.MAX_BID_DOSE:
                    st.error(
                        f"🚫 **BID NOT RECOMMENDED:** Current fraction size is {dose_per_fraction:.2f} Gy, exceeding the RCR limit of 2.2 Gy for twice-daily treatment (RCR 4th Ed., Section 5.2). Risk of incomplete repair.")
                elif bid.bid_days == 0:
                    st.success(
                        "The remaining fractions fit before the original end date with one fraction per day. BID scheduling is not required.")
                elif bid.feasible:
                    st.markdown(f"""
                    <div style="background-color:#e1f5fe; padding:15px; border-radius:8px; border-left: 5px solid #01579b;">
                        <h4 style="margin:0; color:#01579b;">Acceleration Protocol: BID</h4>
                        <h3 style="margin:5px 0; color:#01579b;">Deliver: {bid.bid_days} BID day(s)</h3>
                    </div>
                    """, unsafe_allow_html=True)
                    st.info(
                        f"📅 **Action:** Deliver the remaining {remaining} fractions on the {bid.available_days} treatment day(s) left until the original end date ({format_date(result.planned_end_date)}). Give two fractions on **{bid.bid_days}** of those days, finishing {format_date(bid.end_date)}. Minimum 6-hour interval required (RCR Section 5.2).")
                else:
                    st.error(
                        f"⚠️ **Not feasible:** {remaining} fractions remain, but only {bid.available_days} treatment day(s) are left until the original end date ({format_date(result.planned_end_date)}). Two fractions per day would deliver at most {2 * bid.available_days} by then, and would finish the course on {format_date(bid.end_date)} at the earliest. Evaluate the other options.")

            with tab2:
                adjusted = result.dose_adjustment
                if adjusted is result.unchanged:
                    st.success("No loss of tumour BED. The original dose per fraction can be kept.")
                else:
                    st.markdown(f"""
                    <div style="background-color:#f3e5f5; padding:15px; border-radius:8px; border-left: 5px solid #6a1b9a;">
                        <h4 style="margin:0; color:#6a1b9a;">Precision Protocol: Adjust Dose</h4>
                        <h3 style="margin:5px 0; color:#6a1b9a;">Deliver: {adjusted.fractions} fx of {adjusted.dose_per_fraction:.2f} Gy</h3>
                    </div>
                    """, unsafe_allow_html=True)
                    st.info(
                        f"📅 {daily_text} per treatment day, finishing {format_date(adjusted.end_date)}. Overall treatment time: {adjusted.overall_time} days (prescribed: {result.planned_overall_time}).")

                    if adjusted.dose_per_fraction > 2.5:
                        st.warning(
                            f"⚠️ **Caution:** Proposed fraction dose is {adjusted.dose_per_fraction:.2f} Gy. RCR Example 3 warns this may significantly increase late normal tissue effects.")
                    show_normal_tissue_check(adjusted)

            with tab3:
                added = result.added_fractions
                if added is None:
                    st.error(
                        "🚫 **Not achievable:** Adding fractions of the original size cannot restore the tumour BED, because each extra day loses as much as it gains. Evaluate the other options.")
                else:
                    st.markdown(f"""
                    <div style="background-color:#fff3e0; padding:15px; border-radius:8px; border-left: 5px solid #e65100;">
                        <h4 style="margin:0; color:#e65100;">Standard Protocol: Add Fractions</h4>
                        <p style="margin:5px 0 10px 0; font-size:0.9em; color:#333;">Extends the overall treatment time. Least preferred option.</p>
                        <ul style="margin-bottom:10px; font-size:1.0em; color:#333;">
                            <li>Original fractions pending: <b>{remaining}</b></li>
                            <li>Extra fractions to add: <b style="color:#d32f2f;">+{added.fractions - remaining}</b></li>
                        </ul>
                        <h3 style="margin:5px 0; color:#e65100;">Total remaining: {added.fractions} fx of {dose_per_fraction:.2f} Gy</h3>
                    </div>
                    """, unsafe_allow_html=True)
                    st.info(
                        f"📅 {daily_text} per treatment day, finishing {format_date(added.end_date)}. Overall treatment time: {added.overall_time} days (prescribed: {result.planned_overall_time}).\n\n"
                        f"🔄 Closest whole number of fractions. {describe_tumour_difference(added)}")
                    show_normal_tissue_check(added)

        # =========================================================
        # --- INTERNAL VERIFICATION PANEL (QA) --------------------
        # =========================================================
        if not is_sabr:
            # Not shown for SABR, where these estimates are not valid.
            options_table = [("No compensation", result.unchanged)]
            if not is_palliative:
                options_table.append(("Dose adjustment", result.dose_adjustment))
                if result.added_fractions:
                    options_table.append(("Add fractions", result.added_fractions))
            rows = "\n".join(
                f"| {name} | {o.fractions} × {o.dose_per_fraction:.2f} Gy | {o.end_date} | {o.overall_time} | {o.tumour_bed:.3f} | {o.normal_bed:.3f} |"
                for name, o in options_table)

            with st.expander("🛠️ Internal Calculation Verification Panel (QA)"):
                st.markdown(f"""
*Exact values calculated by the radiobiological engine for validation:*

**⏳ Times & Constants**
* **K Factor:** `{k_factor}` Gy/day
* **T_delay:** `{t_delay}` days
* **OTT Extension:** `{extension}` days
* **T_original (Plan):** `{result.planned_overall_time}` days, finishing `{result.planned_end_date}`

**🎯 Tumour BED (α/β = {tumour_ab} Gy)**
* **Prescribed Target:** `{result.prescribed_tumour_bed:.3f}` Gy
* **Delivered (Pre-gap, before repopulation):** `{result.delivered_tumour_bed:.3f}` Gy

**🛡️ Normal Tissue BED (α/β = {normal_ab} Gy)**
* **Prescribed Limit:** `{result.prescribed_normal_bed:.3f}` Gy
* **Already Consumed:** `{result.delivered_normal_bed:.3f}` Gy
* **Remaining Available:** `{result.prescribed_normal_bed - result.delivered_normal_bed:.3f}` Gy

**📊 Whole course for each option**

| Option | Post-gap | End date | T (days) | Tumour BED (Gy) | Normal tissue BED (Gy) |
| --- | --- | --- | --- | --- | --- |
{rows}
""")

        # =========================================================
        # --- EXPORTABLE AUDIT REPORT -----------------------------
        # =========================================================
        st.divider()

        bid_available = (result.bid.feasible and result.bid.bid_days > 0
                         and dose_per_fraction <= engine.MAX_BID_DOSE)
        bid_line = (f"{result.bid.bid_days} BID day(s), ≥6 h interval, ending {result.bid.end_date}" if bid_available
                    else "not required" if result.bid.feasible and result.bid.bid_days == 0
                    else "not available for this case")
        added_line = (f"{result.added_fractions.fractions} fx of {dose_per_fraction:.2f} Gy, "
                      f"ending {result.added_fractions.end_date}" if result.added_fractions
                      else "cannot restore the tumour BED")


        def list_dates(days):
            return ", ".join(str(d) for d in sorted(days)) or "none"


        compensation_text = f"""COMPENSATION SELECTED (complete one)
[ ] Linac transfer / weekend — no biological change required
[ ] BID scheduling — {bid_line}
[ ] Dose adjustment — {result.dose_adjustment.fractions} fx of {result.dose_adjustment.dose_per_fraction:.2f} Gy, ending {result.dose_adjustment.end_date}
[ ] Add fractions   — {added_line}"""
        if options:
            end_dates = "\n".join(
                f"{o.name:<28}: {o.end_date} ({recovery_options.describe_delay(o.end_date, result.planned_end_date)}, "
                f"tumour BED {recovery_options.signed_bed(o.tumour_bed_difference)} Gy) — {o.schedule}"
                for o in options)
            compensation_text = f"POSSIBLE END DATES\n{end_dates}\n\n{compensation_text}"
        if is_palliative:
            compensation_text = f"""ACTION PLAN (PALLIATIVE)
[ ] Complete the original {remaining} pending fractions
[ ] Other: _______________________"""
        elif is_sabr:
            compensation_text = f"""ACTION PLAN (SABR)
No dose calculation: insufficient clinical data (RCR §5.5)
[ ] Resume the remaining {remaining} fraction(s) on non-consecutive days
[ ] Other: _______________________"""

        report_text = f"""RadResume — RCR Interruption Audit Record
{'=' * 50}
Date of calculation : {date.today()}
Case reference      : [COMPLETE BEFORE FILING]

TREATMENT PROTOCOL
Protocol selected   : {selected_protocol}
RCR Category        : {rcr_category_num} — {cat_labels[rcr_category_num]}
Tumour α/β          : {tumour_ab} Gy
K factor            : {k_factor} Gy/day
T_delay             : {t_delay} days
Normal tissue α/β   : {normal_ab} Gy
Parameter values    : {"Edited by the user" if is_edited else "Suggested preset"}
Evidence for preset K : {preset.evidence}

ORIGINAL PRESCRIPTION
Total dose          : {total_dose} Gy
Total fractions     : {total_fractions} fx
Dose per fraction   : {dose_per_fraction:.2f} Gy
Fractions per day   : {fractions_per_day}
Prescribed tumour BED        : {result.prescribed_tumour_bed:.2f} Gy
Prescribed normal tissue BED : {result.prescribed_normal_bed:.2f} Gy
Planned end date    : {result.planned_end_date}
Planned OTT         : {result.planned_overall_time} days

INTERRUPTION DETAILS
First fraction date : {start_date} ({"entered by the user" if st.session_state["start_date_edited"] else "calculated from the last fraction"})
Last fraction date  : {last_fraction_date}
Planned restart     : {restart_date}
Calendar gap        : {(restart_date - last_fraction_date).days} days
Fractions delivered : {delivered_fractions} / {total_fractions}
Missed treatment days : {result.missed_days}
OTT extension       : {extension} days if no action is taken
Rest days           : {", ".join(rest_days) or "none"}
Treat on rest days after gap : {"Yes" if treat_on_rest_days else "No"}
Planned holidays    : {list_dates(planned_holidays)}
Unplanned holidays  : {list_dates(unplanned_holidays)}
Pre-gap tumour BED (before repopulation) : {result.delivered_tumour_bed:.2f} Gy
Pre-gap normal tissue BED    : {result.delivered_normal_bed:.2f} Gy
Remaining normal tissue BED  : {result.prescribed_normal_bed - result.delivered_normal_bed:.2f} Gy

{compensation_text}

CLINICAL GOVERNANCE CHECKLIST (RCR Section 7)
[ ] Transfer to matched linac evaluated first (RCR §5.1)
[ ] Normal tissue BED verified within tolerance (RCR App. B)
[ ] Patient informed and re-consent obtained if required (RCR §7.2)
[ ] IR(ME)R 2017 compliance — change authorised by prescribing practitioner
[ ] Entered in departmental interruption registry (RCR §6.5)

Prescribing Oncologist : _______________________
Medical Physicist      : _______________________
Date authorised        : _______________________
{'=' * 50}
Generated by RadResume | For clinical use verify independently.
"""
        st.download_button(
            label="📝 Download Audit Record (TXT)",
            data=report_text,
            file_name="RadResume_Audit_Record.txt",
            mime="text/plain"
        )

    elif calculated_for:
        st.write("")
        st.info("The data changed after the last calculation. Press calculate again to update the results.")

    else:
        st.write("")
        st.write("### ⬅️ Configure data and press calculate")

# 5. Footer (RadResume Identity & IRMER Compliance)
st.markdown("---")
st.markdown("""
    <div style="text-align: center; color: #6c757d;">
        <small>RadResume Interruption Module | Clinical verification required by a Medical Physicist or Radiation Oncologist.<br>
        <i>Any change to fractionation or dose schedule must be authorised and justified by the prescribing practitioner, in accordance with IR(ME)R 2017 (RCR Section 7.2).</i></small>
    </div>
    """, unsafe_allow_html=True)
# 5. Footer (RadResume Identity)
# --------------Legal Disclaimer Section------------------------

st.divider()
st.subheader("⚠️ Disclaimer & Terms of Use")

st.markdown("""
<div style="background-color: #f8f9fa; padding: 20px; border-radius: 10px; border: 1px solid #dee2e6;">
    <p style="color: #6c757d; font-size: 0.9em;">
        <strong>Notice:</strong> This software is intended for <strong>educational and research purposes only</strong>. 
        It is not a medical device and has not been cleared by any regulatory body (FDA, CE, etc.) for clinical use.
    </p>
    <ul style="color: #6c757d; font-size: 0.85em;">
        <li><strong>Responsibility:</strong> The user assumes all responsibility for the interpretation and clinical application of the results provided by this tool.</li>
        <li><strong>Verification:</strong> Calculations must be independently verified by a certified Medical Physicist or Radiation Oncologist before any clinical decision.</li>
        <li><strong>Schedule:</strong> Any change to fractionation or dose schedule must be authorised and justified by the prescribing practitioner, in accordance with IR(ME)R 2017 (RCR Section 7.2). </li>
        <li><strong>Liability:</strong> The developers of RadResume shall not be held liable for any damages, clinical errors, or consequences arising from the use or misuse of this software.</li>
    </ul>
    <p style="color: #6c757d; font-size: 0.85em; font-style: italic;">
        By using this application, you acknowledge and agree to these terms.
    </p>
</div>
""", unsafe_allow_html=True)
# Contact & Collaboration Section
st.write("")
st.subheader("Contact & Feedback")
st.markdown("""
Are you interested in new features or have suggestions for future developments? 
I am open to collaborations and professional opportunities in Medical Physics and Software Development.

- **LinkedIn:** [Luis Fernando Paredes ](https://www.linkedin.com/in/lfparedes1/)
- **GitHub:** [Project Repository](https://github.com/LuisParedesOcampo/RadResume.git)
- **Email:** luisfernandoparedes2@gmail.com

*Developed by a Clinical Medical Physicist*
""")
