---
# ============================================================================
# _app/_properties/properties.md
# Master Property Registry for Food Base, Food Base Diet & Food Base Diet Coach
# ============================================================================

# --- Entity & Sync Metadata ---
type: "food"                  # food | diet | diet-objective | food-settings | diet-settings | coach-settings | sync-log
source: "macrofactor"         # macrofactor | manual | system
feature: "food-base"          # food-base | food-diet | food-diet-coach
feature-base: "[[1 - Food Database]]" # Link to module's .base dashboard
last_synced: "2026-01-01T00:00:00" # ISO timestamp of last sync
timestamp: "2026-01-01T00:00:00"   # Execution timestamp for sync logs
status: "active"              # active | draft | paused | completed | archived

# --- Food Identity, Photos & Conflict Resolution (1 - food-base) ---
food_id: "food_00000000"      # Deterministic Base36 content-addressed food ID
title: ""                     # Normalized note title (Food Name + Unit)
food_name: ""                 # Raw canonical food name from CSV or manual entry
brand: ""                     # Brand name attached via Sync Food Brands or manual entry
barcode: ""                   # Optional UPC / EAN barcode
aliases: []                   # Alternative names & deduplicated brand variants
container_photo: ""           # Wiki-link to container image in 1 - food-base/photos/
nutrition_facts_photo: ""     # Wiki-link to nutrition label image in 1 - food-base/photos/
serving_size: "g"             # Normalized serving unit string (g, ml, scoop, capsule, serving)
serving_unit: "g"             # Canonical unit used for scaling formulas
serving_qty: 1                # Normalized base serving multiplier (1 for g/ml)
custom_qty: 100               # Custom preview quantity in Obsidian Bases queries
version_status: "latest"      # latest | previous | archived
version_group: ""             # Shared base key grouping macro-variant versions
needs_review: false           # Flagged true when same (food, unit) has differing macros
review_reason: ""             # Exact nutrient diff summary for conflict resolution
reviewed: false               # Dismiss conflict warning while keeping both versions
set_as_final_version: false   # Pin this note as latest and stop creating new versions
set_as_only_version: false    # Promote macros to base note, delete other versions & lock
set_as_unique: ""             # Split variant into a distinct food with this new name
duplicate_of: ""              # Link to target food note to merge aliases & remove duplicate

# --- Recursive Ingredient Management ---
ban_status: "unreviewed"      # unreviewed | allowed | banned | override
prior_ban_status: "unreviewed" # Saved pre-propagation status restored if ingredient is unbanned
ban_reason: ""                # Auto-populated reason (e.g., "Contains [[Ingredient]]")
ingredients: []               # Wiki-links to component [[Food]] notes
alternatives: []              # Wiki-links to approved substitute [[Food]] notes

# --- 56 Tracked Nutrients (Per 1x Serving) ---
calories_kcal: 0
protein_g: 0
carbs_g: 0
fat_g: 0
fiber_g: 0
sugars_g: 0
added_sugars_g: 0
sugar_alcohols_g: 0
starch_g: 0
saturated_fat_g: 0
trans_fat_g: 0
monounsaturated_fat_g: 0
polyunsaturated_fat_g: 0
omega_3_g: 0
omega_3_ala_g: 0
omega_3_epa_g: 0
omega_3_dha_g: 0
omega_6_g: 0
cholesterol_mg: 0
sodium_mg: 0
potassium_mg: 0
calcium_mg: 0
iron_mg: 0
magnesium_mg: 0
phosphorus_mg: 0
zinc_mg: 0
copper_mg: 0
manganese_mg: 0
selenium_mcg: 0
vitamin_a_mcg: 0
vitamin_c_mg: 0
vitamin_d_mcg: 0
vitamin_e_mg: 0
vitamin_k_mcg: 0
b1_thiamine_mg: 0
b2_riboflavin_mg: 0
b3_niacin_mg: 0
b5_pantothenic_acid_mg: 0
b6_pyridoxine_mg: 0
b9_folate_mcg: 0
b12_cobalamin_mcg: 0
choline_mg: 0
cysteine_g: 0
histidine_g: 0
isoleucine_g: 0
leucine_g: 0
lysine_g: 0
methionine_g: 0
phenylalanine_g: 0
threonine_g: 0
tryptophan_g: 0
tyrosine_g: 0
valine_g: 0
water_g: 0
caffeine_mg: 0
alcohol_g: 0

# --- Diet & 56 Nutrient Targets (2 - food-base-diets) ---
foods: []                     # Ordered wiki-links to [[Food]] notes included in this diet
food_qtys: []                 # Parallel array of daily serving quantities matching foods[]
program_update_date: ""       # YYYY-MM-DD of most recent check-in macro update from Coach
target_kcal: 2000
target_protein_g: 150
target_carbs_g: 200
target_fat_g: 65
target_fiber_g: 38
max_sugars_g: 50
max_added_sugars_g: 25
max_sugar_alcohols_g: 0
target_starch_g: 0
max_saturated_fat_g: 20
max_trans_fat_g: 0
target_monounsaturated_fat_g: 25
target_polyunsaturated_fat_g: 15
target_omega_3_g: 1.6
target_omega_3_ala_g: 1.6
target_omega_3_epa_g: 0.25
target_omega_3_dha_g: 0.25
target_omega_6_g: 17
max_cholesterol_mg: 300
max_sodium_mg: 2300
target_potassium_mg: 3400
target_calcium_mg: 1000
target_iron_mg: 8
target_magnesium_mg: 420
target_phosphorus_mg: 700
target_zinc_mg: 11
target_copper_mg: 0.9
target_manganese_mg: 2.3
target_selenium_mcg: 55
target_vitamin_a_mcg: 900
target_vitamin_c_mg: 90
target_vitamin_d_mcg: 15
target_vitamin_e_mg: 15
target_vitamin_k_mcg: 120
target_b1_thiamine_mg: 1.2
target_b2_riboflavin_mg: 1.3
target_b3_niacin_mg: 16
target_b5_pantothenic_acid_mg: 5
target_b6_pyridoxine_mg: 1.3
target_b9_folate_mcg: 400
target_b12_cobalamin_mcg: 2.4
target_choline_mg: 550
target_cysteine_g: 0.5
target_histidine_g: 0.7
target_isoleucine_g: 1.4
target_leucine_g: 2.7
target_lysine_g: 2.1
target_methionine_g: 0.7
target_phenylalanine_g: 1.1
target_threonine_g: 1.0
target_tryptophan_g: 0.3
target_tyrosine_g: 1.1
target_valine_g: 1.8
target_water_g: 3000
max_caffeine_mg: 400
max_alcohol_g: 0

# --- Food Diet Coach & Objectives (2 - food-base-diets-coach) ---
active_objective: ""          # Link to active diet-objective note, e.g. "[[Lean Gain to 133 lb]]"
objective_type: "gain"        # gain | lose | maintain
linked_diet: ""               # Link to 2 - food-base-diets/*.md updated by check-ins
start_date: ""                # YYYY-MM-DD start of objective
starting_trend_weight_lb: 0   # Initial damped EMA trend weight (lb)
current_trend_weight_lb: 0    # Latest damped EMA trend weight (lb)
objective_weight_lb: 0        # Target weight (lb)
objective_rate_pct_wk: 0.25   # Weekly target pace (% of current trend weight/wk; negative for loss)
actual_pace_lb_wk: 0          # Observed 14-day trend weight velocity (lb/wk)
estimated_eta_date: ""        # Projected YYYY-MM-DD completion date
checkin_day: "Sunday"         # Weekly check-in day (Sunday..Saturday)
days_until_checkin: 7         # Countdown in days until next check-in
last_checkin_date: ""         # YYYY-MM-DD of most recent check-in macro update
estimated_expenditure_kcal: 2200 # 1D Kalman adaptive TDEE estimate (kcal/day)
max_weekly_kcal_step: 150     # Guardrail cap on weekly target calorie change (+/- kcal)
protein_g_per_lb: 1.0         # Daily protein target multiplier (g per lb trend weight)
min_fat_g_per_lb: 0.3         # Minimum daily dietary fat floor (g per lb trend weight)

# --- Sync Logs (_app/_logs) ---
biometric_rows: 0
current_trend_lb: 0
estimated_tdee_kcal: 0
objectives_updated: 0
diets_updated: 0
dates_updated: 0
total_biometric_rows: 0
objectives_imported: 0
---

# Property Registry & Biometrics Schema

This file registers all frontmatter properties across **Food Base**, **Food Base Diet**, and **Food Base Diet Coach** so Obsidian provides property-value autocompletion across every `.md` and `.base` file.

---

## Biometrics & Adaptive TDEE Ledger (`2 - food-base-diets-coach/_biometrics.csv`)

Append-only daily biometric time-series powering the 4-rule Winsorized EMA Trend Weight & 1D Kalman Expenditure filter:

| Column | Description |
| :--- | :--- |
| `date` | Calendar date (`YYYY-MM-DD`). |
| `scale_weight_lb` | Raw morning scale weight (`lb`). |
| `trend_weight_lb` | Damped EMA trend weight (`lb`, spikes beyond `±1.5%` clamped). |
| `expenditure_kcal` | 1D Kalman adaptive TDEE estimate (`kcal/day`). |
| `intake_kcal` | Daily calorie intake (`kcal`, explicit override or summed from food log). |
| `body_fat_pct` | Body fat percentage (`%`). |
| `waist_in` | Waist circumference (`in`). |
| `fasting` | `yes` or `no` (excludes day from TDEE updates when `yes`). |
| `partial_logging` | `yes` or `no` (excludes day from TDEE updates when `yes` or intake `< 50%` TDEE). |
| `photos` | Semicolon-separated wiki-links to progress photos in `2 - food-base-diets-coach/photos/`. |
| `notes` | Daily context notes (additional custom columns like `testosterone_ng_dl` or `ldl_mg_dl` are preserved automatically). |
