"""Build the curated measles parameter table: one row per estimate.

The measles registry entries migrated into the scored-ranking schema, by hand,
with the columns the registry does not carry filled in. Nothing in a row's `caveat` is read by the scorer; every fact the
scorer needs is its own column. Facts that used to live only in `notes` in the
registry are promoted to their own rows here (marked PROMOTED in the caveat).
"""
import csv, os, signal

try:                                     # do not traceback when piped to `head`
    signal.signal(signal.SIGPIPE, signal.SIG_DFL)
except (AttributeError, ValueError):
    pass

COLUMNS = [
    "row_id", "disease", "quantity", "value", "lower", "upper", "interval_type", "unit",
    "age_band", "severity", "symptom_status",
    "country", "region", "income", "setting",
    "variant", "period_start", "period_end", "interventions",
    "immunity_context", "immunity_source",
    "study_type", "peer_reviewed", "n_studies", "sample_size",
    "doses", "time_since_dose_weeks", "delay_window_days",
    "endpoint", "contact_definition", "immunity_outcome", "asympt_followup",
    "derived", "included_in", "source", "doi", "year", "caveat",
]

UNITS = {
    "r0": "dimensionless", "r_effective": "dimensionless",
    "severity_hr": "hazard_ratio",
    "incubation_days": "days", "latent_days": "days",
    "infectious_days": "days", "infectious_days_presymptomatic": "days",
    "infectious_days_pcr": "days",
    "cfr": "fraction", "ifr": "fraction",
    "contacts_daily": "contacts_per_day", "contacts_per_case": "contacts",
    "immunity_duration_months": "months",
    "asymptomatic_fraction": "fraction",
    "vaccine_efficacy": "fraction",
    "treatment_efficacy": "fraction", "treatment_delay_days": "days",
    "presymptomatic_transmission_fraction": "fraction",
    "school_closure_scale": "fraction", "distancing_scale": "fraction",
    "mask_scale": "fraction", "susceptibility_cv": "dimensionless",
    "behaviour_response_scale": "fraction",
}

ROWS = []


def R(id, dis, q, v, lo="", hi="", it="none", age="all", sev="all", sym="all",
      country="", region="", income="", setting="all", variant="na",
      p0="", p1="", iv="none", imm="naive", imms="none",
      st="", pr="y", ns="", n="", doses="", tsd="", dwd="",
      endp="", cdef="", iout="", afu="",
      der="n", src="", doi="", yr="", cav=""):
    """A row. `included_in` is filled in by NESTED below, not per call."""
    ROWS.append(dict(zip(COLUMNS, [
        id, dis, q, v, lo, hi, it, UNITS[q], age, sev, sym,
        country, region, income, setting, variant, p0, p1, iv, imm, imms,
        st, pr, ns, n, doses, tsd, dwd, endp, cdef, iout, afu, der, "", src, doi, yr, cav])))


# =============================================================================
# MEASLES
# =============================================================================
# --- r0 -----------------------------------------------------------------
R("MEA-R0-01", "measles", "r0", 15, 12, 18, "range_studies", country="multi",
  region="multi", income="multi", setting="community", iv="none",
  st="systematic_review", ns=18, n=58, src="Guerra 2017 Lancet ID",
  doi="10.1016/S1473-3099(17)30307-9", yr=2017)
R("MEA-R0-02", "measles", "r0", 15, 12, 18, "range_studies", country="multi",
  region="multi", income="multi", setting="community",
  st="citation_only", src="Onward transmission after SVF 2024",
  doi="10.3201/eid3009.240150", yr=2024,
  cav="Repeats the conventional range; not an independent estimate")
R("MEA-R0-03", "measles", "r0", 9.0, 7.1, 10.9, "ci95", country="Australia",
  region="eap", income="h", setting="closed_cohort", p0=1850, p1=1900, iv="none",
  st="surveillance", n=1500, src="Migrant ships cohort",
  doi="10.1136/bmjopen-2012-002033", yr=2013, cav="Pre-vaccine; closed population")
R("MEA-R0-04", "measles", "r0", 10.8, 10.3, 11.3, "ci95", country="Germany",
  region="eu", income="h", setting="community", p0=1861, p1=1861, iv="none",
  st="outbreak", n=188, src="Hagelloch village", doi="10.2307/3109779", yr=1998,
  cav="Pre-vaccine; single village")
R("MEA-R0-05", "measles", "r0", 13.0, "", "", "none", country="Italy", region="eu",
  income="h", setting="community", p0=1900, p1=1960, iv="none",
  st="serological_survey", src="Italy demographic transition",
  doi="10.1098/rspb.2013.2676", yr=2014, cav="Pre-vaccine")
R("MEA-R0-06", "measles", "r0", 8.3, "", "", "none", country="Denmark", region="eu",
  income="h", setting="community", p0=1900, p1=1960, iv="none",
  st="surveillance", der="y", src="Pre-vaccination Copenhagen",
  doi="10.1098/rspb.2009.1058", yr=2009,
  cav="From mean age at infection and birth rates; not direct observation")
R("MEA-R0-07", "measles", "r0", 15.3, 12.5, 18.0, "range_studies", country="multi",
  region="multi", income="h", setting="community", p0=1950, p1=1980,
  st="modelling", src="Anderson & May 1982", doi="10.1126/science.7063839", yr=1982)
R("MEA-R0-08", "measles", "r0", 103.5, 3.7, 203.3, "range_studies", country="multi",
  region="multi", income="lm", setting="community",
  st="serology_and_surveillance", src="Developing-country review",
  doi="10.1186/1756-0500-3-75", yr=2010,
  cav="CURATION: 103.5 is the midpoint of the range, not a reported estimate")
R("MEA-R0-09", "measles", "r0", 6.95, 6.2, 7.7, "ci95", country="Luxembourg",
  region="eu", income="h", setting="school", p0=1996, p1=1997, imm="partial",
  imms="vaccination", st="outbreak", src="Partially vaccinated school outbreak",
  doi="10.1017/S0950268899003672", yr=2000)
R("MEA-R0-10", "measles", "r0", 7.9, 6.2, 9.5, "ci95", country="United Kingdom",
  region="eu", income="h", setting="community", p0=2012, p1=2012, imm="high",
  imms="vaccination", st="outbreak", der="y", src="Merseyside outbreak",
  doi="10.2807/ese.17.31.20234-en", yr=2012,
  cav="Converted from observed R=1.2 using coverage and VE assumptions")
R("MEA-R0-11", "measles", "r0", 14.4, 10.7, 18.1, "ci95", country="United States",
  region="na", income="h", setting="school", p0=2010, p1=2015, imm="high",
  imms="vaccination", st="modelling", src="California MMR heterogeneity",
  doi="10.1016/S1473-3099(16)00004-9", yr=2016,
  cav="School-specific contact matrices")

# --- incubation ---------------------------------------------------------
R("MEA-INC-01", "measles", "incubation_days", 13.5, 6, 21, "range_studies",
  age="0-18", country="multi", region="multi", income="multi", setting="school",
  st="systematic_review", ns=7, endp="rash_or_fever", src="ECDC schools review",
  doi="10.1186/s12879-018-3095-8", yr=2018,
  cav="Includes MEA-INC-02 and MEA-INC-03; vaccinated cases ~2 days shorter")
R("MEA-INC-02", "measles", "incubation_days", 16, 10, 20, "range_subgroups",
  age="5-18", country="United Kingdom", region="eu", income="h", setting="school",
  p0=1931, p1=1931, st="outbreak", endp="unknown", src="Measles in a public school",
  doi="10.1136/bmj.1.3652.14", yr=1931, cav="In ECDC review MEA-INC-01")
R("MEA-INC-03", "measles", "incubation_days", 13.8, 9, 18, "range_subgroups",
  age="0-1", country="Spain", region="eu", income="h", setting="daycare",
  p0=2005, p1=2006, st="outbreak", n=18, endp="unknown", src="La Rioja outbreak",
  doi="10.2807/esm.11.10.00649-en", yr=2006, cav="In ECDC review MEA-INC-01")
R("MEA-INC-04", "measles", "incubation_days", 11.5, 11, 12, "range_studies",
  country="United States", region="na", income="h", st="government_report",
  pr="n", endp="prodrome", src="CDC clinical diagnosis fact sheet", yr=2025,
  cav="Ends at prodrome; ~2-4 days short of a rash-based value")
R("MEA-INC-05", "measles", "incubation_days", 12.5, 7, 18, "range_studies",
  country="multi", region="global", income="multi", st="government_report", pr="n",
  endp="unknown", der="y", src="WHO EMRO measles page", yr=2026,
  cav="CURATION: WHO gives only the 7-18 range; 12.5 is its midpoint")
R("MEA-INC-06", "measles", "incubation_days", 10, 7, 21, "range_studies",
  country="United Kingdom", region="eu", income="h", p0=2018, p1=2018,
  st="journal_article", endp="unknown", src="Measles: is it still a threat?",
  doi="10.3399/bjgp18X697961", yr=2018)
R("MEA-INC-07", "measles", "incubation_days", 12, 7, 23, "range_studies",
  country="multi", region="multi", income="multi", st="review_article",
  endp="unknown", src="NEJM Measles 2025", doi="10.1056/NEJMra2504516", yr=2025)

# --- infectious ---------------------------------------------------------
R("MEA-INF-01", "measles", "infectious_days", 8, "", "", "none",
  country="United States", region="na", income="h", st="government_report", pr="n",
  endp="rash_minus4_to_plus4", src="CDC clinical overview", yr=2026,
  cav="Public-health rule, not a measurement")
R("MEA-INF-02", "measles", "infectious_days", 8, "", "", "none", country="multi",
  region="global", income="multi", st="government_report", pr="n",
  endp="rash_minus4_to_plus4", src="WHO EMRO measles page", yr=2026)
R("MEA-INF-03", "measles", "infectious_days", 8, "", "", "none", country="multi",
  region="multi", income="multi", st="review_article",
  endp="rash_minus4_to_plus4", src="NEJM Measles", doi="10.1056/NEJMcp1905181", yr=2019)

# --- fatality (all ages) -------------------------------------------------
R("MEA-CFR-01", "measles", "cfr", 0.015, 0.005, 0.031, "ci95", country="multi",
  region="multi", income="lm", setting="community", p0=1980, p1=2016,
  st="systematic_review", ns=85, src="LMIC CFR review (community)",
  doi="10.1016/S2214-109X(18)30537-0", yr=2019)
R("MEA-CFR-02", "measles", "cfr", 0.029, 0.009, 0.060, "ci95", country="multi",
  region="multi", income="lm", sev="hospitalised", setting="hospital", p0=1980, p1=2016,
  st="systematic_review", ns=39, src="LMIC CFR review (hospital)",
  doi="10.1016/S2214-109X(18)30537-0", yr=2019, cav="PROMOTED from notes")
R("MEA-CFR-03", "measles", "cfr", 0.022, 0.007, 0.045, "ci95", country="multi",
  region="multi", income="lm", setting="all", p0=1990, p1=2015,
  st="systematic_review", ns=124, src="LMIC CFR review (pooled)",
  doi="10.1016/S2214-109X(18)30537-0", yr=2019, cav="PROMOTED from notes")
R("MEA-CFR-04", "measles", "cfr", 0.035, 0.030, 0.040, "range_studies",
  country="Scotland", region="eu", income="h", setting="community", p0=1900, p1=1910,
  st="review_article", src="Measles in unvaccinated populations",
  doi="10.1371/journal.pmed.0040024", yr=2007)
R("MEA-CFR-05", "measles", "cfr", 0.025, "", "", "none", country="United States",
  region="na", income="h", setting="community", p0=1912, p1=1912,
  st="review_article", src="Measles in unvaccinated populations",
  doi="10.1371/journal.pmed.0040024", yr=2007)
R("MEA-CFR-06", "measles", "cfr", 0.001, "", "", "none", country="United States",
  region="na", income="h", setting="community", p0=1940, p1=1989,
  st="review_article", src="Measles in unvaccinated populations",
  doi="10.1371/journal.pmed.0040024", yr=2007,
  cav="CURATION: this row was duplicated in the registry; duplicate dropped here")
R("MEA-CFR-07", "measles", "cfr", 0.29, 0.17, 0.41, "range_subgroups", age="0-1",
  country="Guinea-Bissau", region="ssa", income="l", setting="household",
  p0=1979, p1=1983, st="research_article", src="Measles mortality and exposure intensity",
  doi="10.1016/S0022-3476(86)80569-8", yr=1986,
  cav="CURATION: registry says country=Africa; study is Guinea-Bissau")
R("MEA-CFR-08", "measles", "cfr", 0.0221, "", "", "none", country="Ethiopia",
  region="ssa", income="l", setting="community", p0=2010, p1=2022,
  st="meta_analysis", ns=8, n=3004, src="Ethiopia outbreak meta-analysis",
  doi="10.1186/s12879-023-08757-0", yr=2023, cav="33 deaths; crude 33/3004 = 0.011")

# --- fatality by age -----------------------------------------------------
for rid, val, band, lo, hi, nn in [
        ("MEA-CFRA-01", 0.0034, "0-4", 0.0027, 0.0041, 28730),
        ("MEA-CFRA-02", 0.0014, "5-9", 0.0006, 0.0026, 6492),
        ("MEA-CFRA-03", 0.0010, "10-19", 0.0006, 0.0015, 18580),
        ("MEA-CFRA-04", 0.0023, "0-19", 0.0019, 0.0028, 53802),
        ("MEA-CFRA-05", 0.0028, "20-29", 0.0019, 0.0042, 9161),
        ("MEA-CFRA-06", 0.0066, "30-120", 0.0044, 0.0096, 4069)]:
    R(rid, "measles", "cfr", val, lo, hi, "ci95", age=band, country="United States",
      region="na", income="h", setting="community", p0=1987, p1=2000,
      st="surveillance", n=nn, src="Perry & Halsey 2004 Table 2",
      doi="10.1086/377712", yr=2004, cav="CI computed from published counts")
R("MEA-CFRA-07", "measles", "cfr", 0.0040, 0.0030, 0.0052, "ci95", age="20-120",
  country="United States", region="na", income="h", setting="community",
  p0=1987, p1=2000, st="surveillance", n=13230, der="y",
  src="Perry & Halsey 2004 Table 2", doi="10.1086/377712", yr=2004,
  cav="Case-weighted aggregate of the 20-29 and 30+ rows")
R("MEA-CFRA-08", "measles", "cfr", 0.0064, "", "", "none", age="0-1",
  country="multi", region="eu", income="h", setting="community", p0=2016, p1=2019,
  st="surveillance", pr="n", src="ECDC rapid risk assessment", yr=2019,
  cav="35 infant deaths; denominator includes aggregate data so may understate")
R("MEA-CFRA-09", "measles", "cfr", 0.0019, "", "", "none", country="multi",
  region="eu", income="h", setting="community", p0=2016, p1=2019,
  st="surveillance", pr="n", src="ECDC rapid risk assessment", yr=2019,
  cav="PROMOTED from notes: all-ages EU/EEA CFR, 84 deaths")
R("MEA-CFRA-10", "measles", "cfr", 0.0013, "", "", "none", age="50-69",
  country="multi", region="global", income="multi", st="surveillance", pr="n",
  p0=2023, p1=2023, src="Deaths from measles by age", yr=2023,
  cav="CURATION: DOI points at an unrelated US study; value below adult CFRs, "
      "so may be deaths per population not per case. Do not use until checked")

# --- measles contacts ----------------------------------------------------
R("MEA-CON-01", "measles", "contacts_daily", 9, 3, 20, "range_subgroups", age="0-2",
  country="United States", region="na", income="h", setting="daycare", p0=2015, p1=2015,
  st="modelling", cdef="group_size", src="California ABM",
  doi="10.1186/s12889-015-1766-6", yr=2015, cav="From child-staff ratios, not a survey")
R("MEA-CON-02", "measles", "contacts_daily", 9, 3, 20, "range_subgroups", age="5-18",
  country="United States", region="na", income="h", setting="school", p0=2015, p1=2015,
  st="modelling", cdef="group_size", src="California ABM",
  doi="10.1186/s12889-015-1766-6", yr=2015, cav="From average class size")
R("MEA-CON-03", "measles", "contacts_daily", 3, 0, 7, "range_subgroups", age="18-64",
  country="United States", region="na", income="h", setting="workplace",
  p0=2015, p1=2015, st="modelling", cdef="group_size", src="California ABM",
  doi="10.1186/s12889-015-1766-6", yr=2015)
R("MEA-CON-04", "measles", "contacts_daily", 3, 0.5, 7, "range_subgroups",
  country="United States", region="na", income="h", setting="community",
  p0=2015, p1=2015, st="assumption", cdef="unspecified", src="California ABM",
  doi="10.1186/s12889-015-1766-6", yr=2015, cav="Stated as an assumption")
R("MEA-CON-05", "measles", "contacts_per_case", 350, "", "", "none",
  country="United States", region="na", income="h", setting="hospital",
  p0=2024, p1=2024, st="outbreak", n=1, src="LA County paediatric hospital",
  doi="10.1017/ash.2025.203", yr=2025,
  cav="Total exposures for one hospitalised case, not a daily rate")

# --- measles vaccine / treatment / presymptomatic ------------------------
R("MEA-VE-01", "measles", "vaccine_efficacy", 0.93, 0.39, 1.0, "range_studies",
  country="United States", region="na", income="h", st="government_report", pr="n",
  doses=1, iout="symptomatic", tsd="any", src="CDC MMR provider page", yr=2021)
R("MEA-VE-02", "measles", "vaccine_efficacy", 0.97, 0.67, 1.0, "range_studies",
  country="United States", region="na", income="h", st="government_report", pr="n",
  doses=2, iout="symptomatic", tsd="any", src="CDC MMR provider page", yr=2021)
R("MEA-VE-03", "measles", "vaccine_efficacy", 0.95, "", "", "none", age="0-18",
  country="multi", region="multi", income="multi", st="systematic_review", ns=51,
  n=10000000, doses=1, iout="symptomatic", tsd="any", src="Cochrane MMR review",
  doi="10.1002/14651858.CD004407.pub4", yr=2020)
R("MEA-VE-04", "measles", "vaccine_efficacy", 0.96, "", "", "none", age="0-18",
  country="multi", region="multi", income="multi", st="systematic_review", ns=51,
  doses=2, iout="symptomatic", tsd="any", src="Cochrane MMR review",
  doi="10.1002/14651858.CD004407.pub4", yr=2020)
R("MEA-TRT-01", "measles", "treatment_efficacy", 0.79, 0.34, 0.93, "ci95", age="0-2",
  country="multi", region="multi", income="lm", st="systematic_review", ns=8, n=2574,
  dwd="any", src="Cochrane vitamin A (2 doses, under 2s)",
  doi="10.1002/14651858.CD001479.pub3", yr=2005, cav="RR 0.21 (0.07-0.66)")
R("MEA-TRT-02", "measles", "treatment_efficacy", 0.30, -0.15, 0.58, "ci95",
  age="0-18", country="multi", region="multi", income="lm",
  st="systematic_review", ns=8, n=2574, dwd="any", src="Cochrane vitamin A (all regimens)",
  doi="10.1002/14651858.CD001479.pub3", yr=2005,
  cav="RR 0.70 (0.42-1.15), not significant; single doses showed no benefit")
R("MEA-TRT-03", "measles", "treatment_efficacy", 0.50, "", "", "none", age="0-18",
  country="multi", region="multi", income="lm", st="review_article",
  dwd="any", src="Perry & Halsey 2004", doi="10.1086/377712", yr=2004,
  cav="2-day regimen in high-mortality settings")
R("MEA-TRT-04", "measles", "treatment_delay_days", 3, 2, 4, "range_studies",
  country="multi", region="multi", income="multi", st="derived", der="y",
  src="Perry & Halsey 2004", doi="10.1086/377712", yr=2004,
  cav="Prodrome-to-rash interval used as a proxy; not a measured delay")
R("MEA-INF-04", "measles", "infectious_days_presymptomatic", 1, 0.5, 1.5,
  "range_studies", sym="presymptomatic", country="Australia", region="eap",
  income="h", st="government_report", pr="n", endp="before_prodrome",
  src="Victorian Dept of Health measles guidance", yr=2026, der="y",
  cav="Infectious from 24 h before prodrome; 1 day is that window. Use with a "
      "prodrome-based incubation value")
R("MEA-INF-05", "measles", "infectious_days_presymptomatic", 4, "", "",
  "none", sym="presymptomatic", country="United States", region="na",
  income="h", st="government_report", pr="n", endp="before_rash",
  src="CDC clinical overview", yr=2026, der="y",
  cav="Infectious from 4 days before rash. Use with a rash-based incubation "
      "value; pairing it with a prodrome-based one double-counts the prodrome")

R("MEA-PRE-01", "measles", "presymptomatic_transmission_fraction", 0.36, 0.25, 0.50,
  "range_subgroups", country="Belgium", region="eu", income="h", setting="community",
  st="modelling", der="y", src="Kuylen 2020 Stride",
  doi="10.1038/s41598-020-76746-3", yr=2020,
  cav="Model assumption: 2-3 presymptomatic days of 6-8 infectious; time share not "
      "transmission share")

# =============================================================================
# CROSS-DISEASE INTERVENTION PARAMETERS
# =============================================================================
R("SH-SCH-01", "measles", "school_closure_scale", 0.53, 0.45, 0.60, "ci95",
  country="Netherlands", region="eu", income="h", setting="school", p0=2013, p1=2014,
  iv="school_holiday", imm="high", imms="vaccination", st="modelling",
  src="Measles transmission during school vacations",
  doi="10.1097/EDE.0000000000000841", yr=2018,
  cav="Reduction in overall contact rate, not school-layer contacts alone")
R("SH-SCH-03", "influenza", "school_closure_scale", 0.25, 0.20, 0.29, "ci95",
  age="0-18", country="France", region="eu", income="h", setting="school",
  p0=1984, p1=2006, iv="school_holiday", st="modelling",
  src="Cauchemez 2008 Nature", doi="10.1038/nature06732", yr=2008,
  cav="No detectable change in adult contacts")


R("SH-MSK-01", "measles", "mask_scale", 0.75, 0.0, 0.75, "range_subgroups",
  country="", region="global", income="multi", setting="community", st="modelling",
  der="y", src="Iwamura 2024 Wells-Riley", doi="10.7759/cureus.64882", yr=2024,
  cav="Input assumption (filtration 0.5 each way), not an observed effect; falls to "
      "0 at household exposure length")

R("SH-SUS-02", "measles", "susceptibility_cv", "", 0, 1, "range_studies",
  age="0-18", country="", region="global", income="multi", setting="household",
  st="derived", der="y", src="Derived from Perry & Halsey attack rates",
  doi="10.1086/377712", yr=2004,
  cav="CV of 2+ incompatible with a 75-90% household attack rate")



# Rows whose evidence is already counted inside another row. The scorer can
# drop a nested row when its parent is ranked above it, so that the same study
# is not offered twice as independent support.
NESTED = {
    "MEA-INC-02": "MEA-INC-01", "MEA-INC-03": "MEA-INC-01",
    "MEA-CFR-01": "MEA-CFR-03", "MEA-CFR-02": "MEA-CFR-03",
    "MEA-CFRA-01": "MEA-CFRA-04", "MEA-CFRA-02": "MEA-CFRA-04",
    "MEA-CFRA-03": "MEA-CFRA-04",
    "MEA-CFRA-05": "MEA-CFRA-07", "MEA-CFRA-06": "MEA-CFRA-07",
    "CV-O-TRT-03": "CV-A-TRT-03",
}


def main():
    out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "parameters.csv")
    for r in ROWS:
        r["included_in"] = NESTED.get(r["row_id"], "")
    with open(out, "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=COLUMNS)
        w.writeheader()
        w.writerows(ROWS)
    print(f"{len(ROWS)} rows -> {out}")
    from collections import Counter
    for q, c in sorted(Counter(r["quantity"] for r in ROWS).items()):
        print(f"  {q:42s} {c}")


if __name__ == "__main__":
    main()