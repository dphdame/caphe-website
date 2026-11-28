#!/usr/bin/env python3
"""
Idempotently update CAPHE December 2 CCLHO Health Equity Committee deck and
CAPHE Member Meeting 2027 Goals & Case Studies deck to align with CAPHE v243
ground truth, econometric fencing, plain-language rules, and PPTX spatial QA.

Reads fresh baseline .pptx files from /Users/vserver/code/CAPHE/outputs/presentations/
(read-only) and writes updated .pptx files into
/Users/vserver/code/CAPHE_preview_samples/outputs/presentations/.
"""

from pathlib import Path
import shutil
from pptx import Presentation
from pptx.util import Inches

SRC_DIR = Path("/Users/vserver/code/CAPHE/outputs/presentations")
DST_DIR = Path("/Users/vserver/code/CAPHE_preview_samples/outputs/presentations")

CCLHO_NAME = "CAPHE_CCLHO_Health_Equity_Committee_2026-12-02.pptx"
MEMBER_NAME = "CAPHE_Member_Meeting_2027_Goals_and_Case_Studies.pptx"


def get_shape(slide, name: str):
    for sh in slide.shapes:
        if sh.name == name:
            return sh
    raise KeyError(f"Shape {name!r} not found on slide (available: {[s.name for s in slide.shapes]})")


def set_para_text(shape, para_idx: int, new_text: str, expected_substr: str = None):
    """Replace paragraph text inside existing run[0] to preserve font family, size, bold, and color."""
    para = shape.text_frame.paragraphs[para_idx]
    if expected_substr is not None and expected_substr not in para.text:
        raise ValueError(
            f"Unexpected text in {shape.name} P{para_idx}: expected {expected_substr!r}, got {para.text!r}"
        )
    if not para.runs:
        raise ValueError(f"No runs in {shape.name} P{para_idx}")
    para.runs[0].text = new_text
    for extra_run in para.runs[1:]:
        extra_run.text = ""


def replace_para_substrings(shape, para_idx: int, replacements: list[tuple[str, str]]):
    para = shape.text_frame.paragraphs[para_idx]
    txt = para.text
    for old, new in replacements:
        if old not in txt:
            raise ValueError(f"Expected substring {old!r} not found in {shape.name} P{para_idx}: {txt!r}")
        txt = txt.replace(old, new)
    set_para_text(shape, para_idx, txt)


def set_notes_para_text(slide, para_idx: int, new_text: str):
    ntf = slide.notes_slide.notes_text_frame
    para = ntf.paragraphs[para_idx]
    if not para.runs:
        para.text = new_text
        return
    para.runs[0].text = new_text
    for extra_run in para.runs[1:]:
        extra_run.text = ""


def replace_notes_substrings(slide, para_idx: int, replacements: list[tuple[str, str]]):
    ntf = slide.notes_slide.notes_text_frame
    para = ntf.paragraphs[para_idx]
    txt = para.text
    for old, new in replacements:
        if old not in txt:
            raise ValueError(f"Expected notes substring {old!r} not found in P{para_idx}: {txt!r}")
        txt = txt.replace(old, new)
    set_notes_para_text(slide, para_idx, txt)


def update_cclho_deck():
    src = SRC_DIR / CCLHO_NAME
    dst = DST_DIR / CCLHO_NAME
    DST_DIR.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(src, dst)

    prs = Presentation(str(dst))
    if len(prs.slides) != 10:
        raise RuntimeError(f"Expected 10 slides in {CCLHO_NAME}, got {len(prs.slides)}")

    # Slide 1: Tighten TextBox 4 onto crisp lines & slight height increase within 6.80" content zone
    s1 = prs.slides[0]
    tb4_s1 = get_shape(s1, "TextBox 4")
    tb4_s1.height = Inches(2.15)  # top=4.65", bot=6.80" (well inside 7.50" canvas)
    set_para_text(
        tb4_s1,
        0,
        "Presenters: Victoria Cholette, Thomas Patton & Gilda Zarate-Gonzalez",
        expected_substr="Presenters:",
    )
    set_para_text(
        tb4_s1,
        1,
        "CCLHO Health Equity Committee | Invited by Dr. Jennifer R. Chevinsky",
        expected_substr="CCLHO",
    )
    set_para_text(
        tb4_s1,
        2,
        "December 2, 2026 | caphegroup.org/case-studies",
        expected_substr="December 2, 2026",
    )

    # Slide 2: Plain-language duty framing in TextBox 4 & speaker notes
    s2 = prs.slides[1]
    tb4_s2 = get_shape(s2, "TextBox 4")
    tb5_s2 = get_shape(s2, "TextBox 5")
    tb4_s2.top = Inches(2.42)
    tb4_s2.height = Inches(4.42)
    tb5_s2.top = Inches(2.42)
    tb5_s2.height = Inches(4.42)
    replace_para_substrings(
        tb4_s2,
        3,
        [
            ("Mandate squeeze:", "Mandated vs. flexible duties:"),
            ("vs. discretionary chronic-disease", "vs. chronic-disease"),
        ],
    )
    replace_notes_substrings(
        s2,
        1,
        [
            ("bolted on", "added late"),
            ("legal hooks", "statutory rules"),
            ("statutory floor", "minimum funding rule"),
        ],
    )

    # Slide 3: 1-line title + full annual worker cost + Public Hospital System + H.R. 1 budget cuts + separate account
    s3 = prs.slides[2]
    set_para_text(
        get_shape(s3, "Title_The 4-Perspective Fi"),
        0,
        "Four Payer Views of Costs and Health",
        expected_substr="4-Perspective",
    )
    tb3_s3 = get_shape(s3, "TextBox 3")
    replace_para_substrings(tb3_s3, 1, [("county living-wage cost", "full annual worker cost")])
    tb5_s3 = get_shape(s3, "TextBox 5")
    replace_para_substrings(tb5_s3, 0, [("Safety-Net Hospital System", "Public Hospital System")])
    replace_para_substrings(tb5_s3, 1, [("under HR1 strain", "under H.R. 1 budget cuts")])
    tb6_s3 = get_shape(s3, "TextBox 6")
    replace_para_substrings(tb6_s3, 1, [("separate ledger", "separate account")])
    replace_notes_substrings(
        s3,
        1,
        [
            ("Safety-Net Hospital", "Public Hospital"),
            ("separate ledger", "separate account"),
        ],
    )

    # Slide 4: 1-line title + separate Observed Panel Data (incl. spending-mortality link) from Modeled Program Results
    s4 = prs.slides[3]
    set_para_text(
        get_shape(s4, "Title_Observed Baselines, "),
        0,
        "Three Brief Types & Evidence Layers",
        expected_substr="Observed Baselines",
    )
    tb3_s4 = get_shape(s4, "TextBox 3")
    tb4_s4 = get_shape(s4, "TextBox 4")
    tb5_s4 = get_shape(s4, "TextBox 5")
    for tb in (tb3_s4, tb4_s4, tb5_s4):
        tb.top = Inches(1.44)
        tb.height = Inches(3.72)
    set_para_text(tb3_s4, 0, "Observed Panel Data", expected_substr="Observed Baselines")
    set_para_text(tb3_s4, 1, "• 58-county HCAI & DHCS baseline records.", expected_substr="HCAI")
    set_para_text(tb3_s4, 2, "• 57-county SCO panel (943 pre-2020 yrs).", expected_substr="DHCS")
    set_para_text(
        tb3_s4,
        3,
        "• +$10/res links to -2.38 deaths/100K/yr (-4.32/yr, 13-yr chg, adj. p=0.067).",
        expected_substr="SCO",
    )
    set_para_text(tb4_s4, 0, "Model & Cost Inputs", expected_substr="Assumed Inputs")
    set_para_text(
        tb4_s4,
        2,
        "• Full annual worker cost: ~$104K ($92.7K–$122.1K).",
        expected_substr="Cost benchmark:",
    )
    set_para_text(tb5_s4, 0, "Modeled Program Results", expected_substr="Modeled Findings")
    set_para_text(tb5_s4, 1, "• Avoided ER & hospital stays valued by payer.", expected_substr="Avoided care")
    set_para_text(tb5_s4, 2, "• 5-yr CHW operations: ~$36,100/QALY.", expected_substr="2.38")
    set_para_text(tb5_s4, 3, "• Separate Year-1 cash & QALY accounts.", expected_substr="Separate cash")
    tb6_s4 = get_shape(s4, "TextBox 6")
    replace_para_substrings(tb6_s4, 1, [("1. Large Urban Safety-Net", "1. Large Urban Public Hospital")])
    set_notes_para_text(
        s4,
        1,
        (
            "At caphegroup.org/case-studies, we group 22 public plain-English briefs (plus two held Paid Family Leave previews) "
            "into three types: 1. What California Data Show, 2. Program Cost and Impact Models, and 3. How to Check Policy Studies. "
            "Across every brief, we keep empirical records separate from program simulations so a County Administrative Office "
            "analyst can audit every number. Observed panel data include 58-county Department of Health Care Access and Information "
            "hospitalization files, Department of Health Care Services Medi-Cal files, and 57-county State Controller's Office "
            "expenditure records across 943 pre-pandemic county-years—where each 10 dollars per resident links observationally to "
            "2.38 fewer deaths per 100,000 per year in annual models and 4.32 fewer deaths per 100,000 per year when estimated "
            "across 13-year changes (adjusted p = 0.067). Model and cost inputs—such as an assumed caseload of 55 chronic-disease "
            "patients per Community Health Worker, a full annual worker cost of roughly 104,000 dollars (103,719 dollars statewide, "
            "including a 54,000-dollar base salary, benefits, training, supervision, and shared costs), or a 10-dollar-per-resident "
            "spending scenario—are tagged separately from modeled program results like payer-specific avoided hospital stays and "
            "5-year CHW cost per QALY. Findings are also organized across four California Setting Archetypes: Large Urban Public "
            "Hospital, Agricultural and Inland Valley, High-Cost Coastal Suburban, and Frontier and Northern Rural. Now let us walk "
            "through the live 58-county Community Health Worker financing case study."
        ),
    )

    # Slide 5: Full Annual Worker Cost in TextBox 3 & notes + Public Hospital System
    s5 = prs.slides[4]
    tb3_s5 = get_shape(s5, "TextBox 3")
    tb4_s5 = get_shape(s5, "TextBox 4")
    tb5_s5 = get_shape(s5, "TextBox 5")
    tb3_s5.top = Inches(1.40)
    tb3_s5.height = Inches(0.88)
    tb4_s5.top = Inches(2.33)
    tb4_s5.height = Inches(2.62)
    tb5_s5.top = Inches(2.33)
    tb5_s5.height = Inches(2.62)
    set_para_text(
        tb3_s5,
        0,
        "caphegroup.org/case-studies/chw-health-outcomes (55 Patients/Yr; ~$104K Full Annual Worker Cost)",
        expected_substr="chw-health-outcomes",
    )
    replace_para_substrings(
        tb5_s5,
        0,
        [("Safety-Net Hospital System", "Public Hospital System")],
    )
    replace_notes_substrings(
        s5,
        1,
        [
            (
                "wage-based cost benchmark of about 104,000 dollars per worker",
                "full annual worker cost of about 104,000 dollars",
            ),
            ("Safety-Net Hospital", "Public Hospital"),
        ],
    )

    # Slide 6: Plain-language setting descriptions, Marin/Fresno area-median attribution, & 83.06/100K Alpine rate change
    s6 = prs.slides[5]
    tb3_s6 = get_shape(s6, "TextBox 3")
    tb4_s6 = get_shape(s6, "TextBox 4")
    tb3_s6.top = Inches(1.43)
    tb3_s6.height = Inches(2.65)
    tb4_s6.top = Inches(1.43)
    tb4_s6.height = Inches(2.65)
    replace_para_substrings(
        tb3_s6,
        0,
        [("Santa Clara County (Urban Safety-Net)", "Santa Clara County (Urban Public Hospital)")],
    )
    replace_para_substrings(
        tb3_s6,
        1,
        [
            ("HR1 hospital budget strain", "H.R. 1 hospital budget cuts"),
            ("avoidable form drops", "unreturned mail forms"),
        ],
    )
    set_para_text(
        tb4_s6,
        1,
        "Comparing Program A vs. B before locking a 3-yr plan, and pairing heat & diabetes prevention with post-rent area budget checks.",
        expected_substr="Prospective option appraisal",
    )
    tb6_s6 = get_shape(s6, "TextBox 6")
    set_para_text(
        tb6_s6,
        1,
        "Accounting for high 1-yr small-county rates (1 Alpine death changes rates by 83.06/100K) and adjusting for GPCI (0.900 Imperial vs. 1.506 SF).",
        expected_substr="Alpine",
    )
    set_notes_para_text(
        s6,
        1,
        (
            "Selecting a county in our tools adapts the analysis to local administrative realities rather than extrapolating "
            "from a single jurisdiction. In Santa Clara County, where the county operates its own public hospital system, showing "
            "downstream inpatient bed offsets helps structure General Fund conversations under H.R. 1 hospital budget cuts, while "
            "our Medi-Cal renewal model shows that 52.5 percent of projected disenrollment comes from unreturned mail forms. In "
            "Riverside County, the central lesson is timing: bringing economic and distributional equity comparisons into a 3-year "
            "strategic plan before initiatives are locked, while pairing heat and chronic-disease prevention with California "
            "area-median post-rent food benchmarks—for example, in Marin's Canal tract, subtracting median renter rent from "
            "all-household median pay shifts a family food plan from 17.7 percent of pre-rent pay to 30.5 percent of estimated "
            "money remaining after rent, and in Central Fresno it reaches 46.4 percent of estimated money remaining after rent. "
            "In San Diego County, one health department serves 18 incorporated cities, requiring municipal-level value "
            "communication and rigorous workforce accounting. And in rural and frontier counties, multi-year pooled baselines "
            "prevent yearly rate changes from distorting grant allocations. Let us examine workforce vacancies and shifted costs "
            "in detail."
        ),
    )

    # Slide 7: Public hospitals in speaker notes
    s7 = prs.slides[6]
    replace_notes_substrings(s7, 1, [("safety-net hospitals", "public hospitals")])

    # Slide 8: Comparing Program A vs. B + 22 public case studies + close in speaker notes
    s8 = prs.slides[7]
    replace_para_substrings(
        get_shape(s8, "Title_Weighing Program A v"),
        0,
        [("Weighing Program A vs. B", "Comparing Program A vs. B")],
    )
    replace_para_substrings(
        get_shape(s8, "TextBox 4"),
        1,
        [("24 deployed case studies", "22 public case studies")],
    )
    replace_notes_substrings(s8, 1, [("freezes", "closes")])

    # Slide 9: 1-line title + Separating Pandemic Grant Years + 22 public case studies + county health budgets
    s9 = prs.slides[8]
    set_para_text(
        get_shape(s9, "Title_Capabilities Menu, C"),
        0,
        "Capabilities Menu & Case Study Plan",
        expected_substr="Capabilities Menu",
    )
    replace_para_substrings(
        get_shape(s9, "TextBox 3"),
        3,
        [("3. Longitudinal Shock Separation", "3. Separating Pandemic Grant Years")],
    )
    replace_para_substrings(
        get_shape(s9, "TextBox 4"),
        1,
        [
            ("Deployed Now (24 Case Studies):", "Live Now (22 Public Case Studies):"),
            ("public health ROI", "county health budgets"),
        ],
    )
    replace_notes_substrings(
        s9,
        1,
        [
            ("shock separation", "separating pandemic grant years"),
            (
                "24 deployed case studies",
                "22 public case studies (plus two held Paid Family Leave previews)",
            ),
        ],
    )

    # Slide 10: California cost, health, and equity case studies? + 22 public case studies
    s10 = prs.slides[9]
    replace_para_substrings(
        get_shape(s10, "TextBox 4"),
        1,
        [
            (
                "California-specific ROI and equity case studies?",
                "California cost, health, and equity case studies?",
            )
        ],
    )
    set_para_text(
        get_shape(s10, "TextBox 5"),
        2,
        "Explore 22 Public Case Studies: https://www.caphegroup.org/case-studies",
        expected_substr="Explore all 24",
    )

    prs.save(str(dst))
    print(f"Updated {dst}")


def update_member_deck():
    src = SRC_DIR / MEMBER_NAME
    dst = DST_DIR / MEMBER_NAME
    DST_DIR.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(src, dst)

    prs = Presentation(str(dst))
    if len(prs.slides) != 9:
        raise RuntimeError(f"Expected 9 slides in {MEMBER_NAME}, got {len(prs.slides)}")

    # Slide 3: Shorten title onto 1 crisp line
    s3 = prs.slides[2]
    set_para_text(
        get_shape(s3, "Title_What We Heard from"),
        0,
        "What Health & Nursing Leaders Shared",
        expected_substr="What We Heard",
    )

    # Slide 6: Shorten title onto 1 crisp line
    s6 = prs.slides[5]
    set_para_text(
        get_shape(s6, "Title_Capabilities Menu,"),
        0,
        "Capabilities Menu & Student Links",
        expected_substr="Capabilities Menu",
    )

    # Slide 7: Update to v243 3 brief types & 3-beat openings, removing retired '/methods-lab' URL token
    s7 = prs.slides[6]
    set_para_text(
        get_shape(s7, "Title_From /methods-lab "),
        0,
        "From Methods Lab to /case-studies",
        expected_substr="/case-studies",
    )
    s7_bullets = get_shape(s7, "S7_Bullets")
    set_para_text(
        s7_bullets,
        0,
        "• Audience shift: Evolved from econometric coding tutorials (Methods Lab) to plain-language Case Studies for Health Officers, Nursing Leaders, and County Teams.",
        expected_substr="Audience shift",
    )
    set_para_text(
        s7_bullets,
        1,
        "• Clear structure: Grouped into 3 types (What California Data Show, Program Cost & Impact Models, How to Check Policy Studies) with 3-beat openings.",
        expected_substr="Grouped around",
    )
    set_notes_para_text(
        s7,
        0,
        (
            "Presenter: This also explains our website update from our earlier Methods Lab to caphegroup.org/case-studies. "
            "We shifted the focus from econometric coding tutorials to 22 public plain-English California Case Studies (plus "
            "two held Paid Family Leave previews) written at a Grade 7 to 8 reading level for Health Officers, Nursing Leaders, "
            "and County Teams. The hub groups briefs into three clear types—1. What California Data Show, 2. Program Cost & "
            "Impact Models, and 3. How to Check Policy Studies—each starting with a short three-beat opening and keeping "
            "technical methods in expandable notes."
        ),
    )

    prs.save(str(dst))
    print(f"Updated {dst}")


def main():
    update_cclho_deck()
    update_member_deck()


if __name__ == "__main__":
    main()
