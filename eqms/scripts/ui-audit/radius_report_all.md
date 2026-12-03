# Nested radius audit (DEV, 1600x1000)

Pages: 24 · mismatches: 195 · distinct pairs: 91

| # | Pages | Times | Outer | Gap | Inner now | Inner expected | Parent | Child |
|---|---|---|---|---|---|---|---|---|
| 1 | 23: dashboard, documents, documents (dropdown open), document-detail… | 23 | 8 | 245 | 9 | 0 | div `p-1 bg-slate-100 rounded-lg w-full`  | span `h-4 px-1 rounded-full bg-slate-200` 0 |
| 2 | 23: dashboard, documents, documents (dropdown open), document-detail… | 23 | 8 | 4 | 8 | 4 | div `p-1 bg-slate-100 rounded-lg w-full`  | div `bg-white rounded-lg shadow-sm`  |
| 3 | 23: dashboard, documents, documents (dropdown open), document-detail… | 23 | 8 | 150 | 8 | 0 | div `p-1 bg-slate-100 rounded-lg w-full`  | div `bg-white rounded-lg shadow-sm`  |
| 4 | 3: impact-assessment, tests-library, audit-trail | 3 | 12 | 180 | 12 | 0 | div `w-full rounded-xl border border-slate-200 bg-white shadow-sm`  | div `rounded-xl border border-slate-200 bg-white` NO. DOCUMENT NUMBER DOCUM |
| 5 | 2: config-general, config-signin | 5 | 8 | 12 | 10 | 0 | button `h-9 w-full rounded-lg border border-slate-200 bg-white px-3 hover:border-slate-300 focus-visible:border-emerald-500` aria-label=Color Picker type=button | span `rounded-full border border-dashed border-slate-900/20`  |
| 6 | 2: config-general, config-signin | 5 | 8 | 12 | 10 | 0 | button `h-9 w-full rounded-lg border border-slate-200 bg-white px-3 hover:border-slate-300 focus-visible:border-emerald-500` aria-label=Color Picker type=button | span ``  |
| 7 | 2: documents, documents (dropdown open) | 2 | 12 | 466 | 12 | 0 | div `bg-white rounded-xl border border-slate-200 shadow-sm w-full`  | div `border border-slate-200 rounded-xl bg-white` NO. DOCUMENT NUMBER CREAT |
| 8 | 2: documents (dropdown open), training-activities (dropdown open) | 2 | 8 | 8 | 18 | 0 | button `w-full rounded-lg p-2` aria-label=Open user menu type=button | div `rounded-full border bg-emerald-50 border-emerald-100 h-9 w-9` NT |
| 9 | 2: training-activities, training-activities (dropdown open) | 2 | 12 | 388 | 12 | 0 | div `w-full rounded-xl border border-slate-200 bg-white shadow-sm`  | div `rounded-xl border border-slate-200 bg-white` NO. TRAINING NUMBER TRAIN |
| 10 | 2: report-library, backups | 2 | 12 | 258 | 12 | 0 | div `w-full rounded-xl border border-slate-200 bg-white shadow-sm`  | div `rounded-xl border border-slate-200 bg-white` NO. REPORT TEMPLATE NUMBE |
| 11 | 1: config-signin | 6 | 8 | 4 | 8 | 4 | div `p-1 bg-slate-100 rounded-lg w-56`  | div `bg-white rounded-lg shadow-sm`  |
| 12 | 1: audit-trail | 5 | 12 | 1049.8 | 13 | 0 | div `rounded-xl border border-slate-200 bg-white`  | span `rounded-full border px-2.5 py-1 bg-emerald-50 border-emerald-200` Login |
| 13 | 1: audit-trail | 4 | 12 | 1049.8 | 13 | 0 | div `rounded-xl border border-slate-200 bg-white`  | span `rounded-full border px-2.5 py-1 bg-sky-50 border-sky-200` View |
| 14 | 1: users | 4 | 12 | 252.9 | 16 | 0 | div `border border-slate-200 rounded-xl bg-white`  | div `rounded-full border bg-emerald-50 border-emerald-100 h-8 w-8` NT |
| 15 | 1: login | 3 | 18 | 756 | 20 | 0 | div `h-full rounded-[18px] bg-[#4340f5]`  | button `size-10 rounded-full border border-white/25 bg-white/15`  |
| 16 | 1: config-signin | 3 | 8 | 485 | 8 | 0 | div `rounded-lg border border-slate-200 p-4`  | button `rounded-lg border border-slate-200 bg-white hover:border-slate-200 p-0 h-9 w-9`  |
| 17 | 1: config-signin | 3 | 8 | 525 | 8 | 0 | div `rounded-lg border border-slate-200 p-4`  | button `rounded-lg border border-slate-200 bg-white hover:border-slate-200 p-0 h-9 w-9`  |
| 18 | 1: activity-participants | 2 | 12 | 211.9 | 16 | 0 | div `rounded-xl border border-slate-200 bg-white`  | div `rounded-full border bg-emerald-50 border-emerald-100 h-8 w-8` PN |
| 19 | 1: config-general | 2 | 8 | 64 | 8 | 0 | div `rounded-lg border border-slate-200 p-3`  | button `rounded-lg border border-emerald-600 bg-white disabled:border-slate-300 h-9 px-3` Upload Compact Logo |
| 20 | 1: config-signin | 2 | 8 | 246.5 | 8 | 0 | div `rounded-lg border border-slate-200 p-4`  | button `rounded-lg bg-red-600 p-0 h-9 w-9`  |
| 21 | 1: login | 1 | 8 | 122 | 8 | 0 | div `p-1 bg-slate-100 rounded-lg w-full`  | div `bg-white rounded-lg shadow-sm`  |
| 22 | 1: dashboard | 1 | 8 | 4 | 8 | 4 | div `p-1 bg-slate-100 rounded-lg w-full w-auto!`  | div `bg-white rounded-lg shadow-sm`  |
| 23 | 1: dashboard | 1 | 8 | 181.3 | 11 | 0 | li `rounded-lg border border-red-100 bg-red-50/60`  | span `border rounded-full bg-red-50 border-red-200/70 px-1.5 py-0.5` ×15 |
| 24 | 1: dashboard | 1 | 8 | 212.7 | 11 | 0 | li `rounded-lg border border-red-100 bg-red-50/60`  | span `border rounded-full bg-red-50 border-red-200/70 px-1.5 py-0.5` ×3 |
| 25 | 1: document-detail | 1 | 12 | 113 | 12 | 0 | div `bg-white rounded-xl border border-slate-200 shadow-sm`  | div `border rounded-xl bg-white shadow-sm` NO. REVISION NUMBER CREAT |
| 26 | 1: revision-detail | 1 | 12 | 61 | 12 | 0 | div `bg-white rounded-xl border border-slate-200 shadow-sm`  | div `border rounded-xl bg-white shadow-sm` NO. DOCUMENT NUMBER CREAT |
| 27 | 1: activity-detail | 1 | 12 | 598.5 | 12 | 0 | div `rounded-xl border border-slate-200 bg-white shadow-sm`  | section `rounded-xl border border-slate-200 bg-white p-3 hover:border-emerald-300` Session 1 RUN1202 gap clo |
| 28 | 1: activity-participants | 1 | 12 | 170.5 | 12 | 0 | div `rounded-xl border border-slate-200 bg-white shadow-sm`  | li `rounded-xl border border-slate-200 bg-white px-4 py-3` Quality Control(owner) Pe |
| 29 | 1: activity-participants | 1 | 12 | 414 | 12 | 0 | div `rounded-xl border border-slate-200 bg-white shadow-sm`  | li `rounded-xl border border-slate-200 bg-white px-4 py-3` Logistics Done No trainin |
| 30 | 1: activity-participants | 1 | 12 | 808 | 12 | 0 | div `rounded-xl border border-slate-200 bg-white shadow-sm`  | li `rounded-xl border border-slate-200 bg-white px-4 py-3` Quality Assurance Done No |
| 31 | 1: activity-participants | 1 | 12 | 370.5 | 12 | 0 | div `rounded-xl border border-slate-200 bg-white shadow-sm`  | div `rounded-xl border border-slate-200 bg-white` NO. EMPLOYEE ID FULL NAME |
| 32 | 1: matrix | 1 | 12 | 102 | 12 | 0 | div `w-full rounded-xl border border-slate-200 bg-white shadow-sm`  | div `rounded-xl border border-slate-200 bg-white` NO. MATRIX DEPARTMENT EFF |
| 33 | 1: my-training | 1 | 12 | 217 | 12 | 0 | div `bg-white rounded-xl border border-slate-200 shadow-sm`  | div `rounded-xl border border-slate-200 bg-white` NO. TRAINING NUMBER TRAIN |
| 34 | 1: compliance | 1 | 12 | 213 | 15 | 0 | div `bg-white rounded-xl border border-slate-200 shadow-sm`  | li `rounded-full border border-slate-200 bg-white px-3 py-1` Without a Work Position 1 |
| 35 | 1: compliance | 1 | 12 | 236.4 | 15 | 0 | div `bg-white rounded-xl border border-slate-200 shadow-sm`  | li `rounded-full border border-slate-200 bg-white px-3 py-1` Department not in the dic |
| 36 | 1: compliance | 1 | 12 | 508.2 | 15 | 0 | div `bg-white rounded-xl border border-slate-200 shadow-sm`  | li `rounded-full border border-slate-200 bg-white px-3 py-1` Open reviews 3 |
| 37 | 1: compliance | 1 | 12 | 647.9 | 15 | 0 | div `bg-white rounded-xl border border-slate-200 shadow-sm`  | li `rounded-full border border-slate-200 bg-white px-3 py-1` Beyond SOP window 5 |
| 38 | 1: compliance | 1 | 12 | 834.6 | 15 | 0 | div `bg-white rounded-xl border border-slate-200 shadow-sm`  | li `rounded-full border border-slate-200 bg-white px-3 py-1` Due in 14 days 5 |
| 39 | 1: compliance | 1 | 12 | 979.9 | 15 | 0 | div `bg-white rounded-xl border border-slate-200 shadow-sm`  | li `rounded-full border border-slate-200 bg-white px-3 py-1` New employees 0 |
| 40 | 1: compliance | 1 | 12 | 287 | 12 | 0 | div `bg-white rounded-xl border border-slate-200 shadow-sm`  | div `rounded-xl border border-slate-200 bg-white` NO. WORK POSITION PEOPLE  |
| 41 | 1: notifications | 1 | 12 | 221 | 12 | 0 | div `bg-white rounded-xl border border-slate-200 shadow-sm w-full`  | div `border border-slate-200 rounded-xl bg-white` Priority: medium Training |
| 42 | 1: notifications | 1 | 12 | 20 | 12 | 0 | div `border border-slate-200 rounded-xl bg-white`  | div `h-9 w-9 rounded-xl bg-amber-50`  |
| 43 | 1: notifications | 1 | 12 | 79 | 12 | 0 | div `border border-slate-200 rounded-xl bg-white`  | div `h-9 w-9 rounded-xl bg-amber-50`  |
| 44 | 1: notifications | 1 | 12 | 146 | 12 | 0 | div `border border-slate-200 rounded-xl bg-white`  | div `h-9 w-9 rounded-xl bg-amber-50`  |
| 45 | 1: notifications | 1 | 12 | 213 | 12 | 0 | div `border border-slate-200 rounded-xl bg-white`  | div `h-9 w-9 rounded-xl bg-amber-50`  |
| 46 | 1: notifications | 1 | 12 | 280 | 12 | 0 | div `border border-slate-200 rounded-xl bg-white`  | div `h-9 w-9 rounded-xl bg-amber-50`  |
| 47 | 1: notifications | 1 | 12 | 347 | 12 | 0 | div `border border-slate-200 rounded-xl bg-white`  | div `h-9 w-9 rounded-xl bg-amber-50`  |
| 48 | 1: notifications | 1 | 12 | 414 | 12 | 0 | div `border border-slate-200 rounded-xl bg-white`  | div `h-9 w-9 rounded-xl bg-amber-50`  |
| 49 | 1: notifications | 1 | 12 | 481 | 12 | 0 | div `border border-slate-200 rounded-xl bg-white`  | div `h-9 w-9 rounded-xl bg-amber-50`  |
| 50 | 1: notifications | 1 | 12 | 548 | 12 | 0 | div `border border-slate-200 rounded-xl bg-white`  | div `h-9 w-9 rounded-xl bg-emerald-50`  |
| 51 | 1: notifications | 1 | 12 | 615 | 12 | 0 | div `border border-slate-200 rounded-xl bg-white`  | div `h-9 w-9 rounded-xl bg-emerald-50`  |
| 52 | 1: audit-trail | 1 | 12 | 1049.8 | 13 | 0 | div `rounded-xl border border-slate-200 bg-white`  | span `rounded-full border px-2.5 py-1 bg-slate-50 border-slate-200` Logout |
| 53 | 1: report-history | 1 | 12 | 273 | 12 | 0 | div `rounded-xl border border-slate-200 bg-white shadow-sm`  | div `rounded-xl border border-slate-200 bg-white` NO. GENERATED REPORT NAME |
| 54 | 1: users | 1 | 12 | 336 | 12 | 0 | div `bg-white rounded-xl border border-slate-200 shadow-sm w-full`  | div `border border-slate-200 rounded-xl bg-white` NO. EMPLOYEE ID FULL NAME |
| 55 | 1: users | 1 | 12 | 293 | 16 | 0 | div `border border-slate-200 rounded-xl bg-white`  | div `rounded-full border bg-emerald-50 border-emerald-100 h-8 w-8` QL |
| 56 | 1: users | 1 | 12 | 351 | 16 | 0 | div `border border-slate-200 rounded-xl bg-white`  | div `rounded-full border bg-emerald-50 border-emerald-100 h-8 w-8` QL |
| 57 | 1: users | 1 | 12 | 409 | 16 | 0 | div `border border-slate-200 rounded-xl bg-white`  | div `rounded-full border bg-emerald-50 border-emerald-100 h-8 w-8` TT |
| 58 | 1: users | 1 | 12 | 468 | 16 | 0 | div `border border-slate-200 rounded-xl bg-white`  | div `rounded-full border bg-emerald-50 border-emerald-100 h-8 w-8` PN |
| 59 | 1: users | 1 | 12 | 527 | 16 | 0 | div `border border-slate-200 rounded-xl bg-white`  | div `rounded-full border bg-emerald-50 border-emerald-100 h-8 w-8` OO |
| 60 | 1: users | 1 | 12 | 585 | 16 | 0 | div `border border-slate-200 rounded-xl bg-white`  | div `rounded-full border bg-emerald-50 border-emerald-100 h-8 w-8` OT |
| 61 | 1: config-general | 1 | 12 | 523 | 12 | 0 | fieldset `bg-white rounded-xl border border-slate-200 shadow-sm`  | button `rounded-full px-0 h-5 w-9 bg-emerald-500`  |
| 62 | 1: config-general | 1 | 12 | 523 | 12 | 0 | fieldset `bg-white rounded-xl border border-slate-200 shadow-sm`  | button `rounded-full px-0 h-5 w-9 bg-slate-300`  |
| 63 | 1: config-general | 1 | 8 | 120 | 8 | 0 | div `rounded-lg border border-slate-200 p-3`  | button `rounded-lg border border-emerald-600 bg-white disabled:border-slate-300 h-9 px-3` Upload Logo |
| 64 | 1: config-general | 1 | 8 | 12 | 8 | 0 | div `rounded-lg border border-slate-200 p-3`  | div `h-12 w-12 rounded-lg`  |
| 65 | 1: config-general | 1 | 8 | 2.4 | 0 | 5.6 | div `h-12 w-12 rounded-lg`  | img `h-[90%] w-[90%]` Shortcut icon preview |
| 66 | 1: config-general | 1 | 8 | 72 | 8 | 0 | div `rounded-lg border border-slate-200 p-3`  | button `rounded-lg border border-emerald-600 bg-white disabled:border-slate-300 h-9 px-3` Upload Icon |
| 67 | 1: config-general | 1 | 12 | 879 | 12 | 0 | fieldset `bg-white rounded-xl border border-slate-200 shadow-sm`  | div `rounded-xl bg-gradient-to-br p-5` Ngoc Thien Pharma iPhone  |
| 68 | 1: config-general | 1 | 12 | 205.5 | 22 | 0 | div `rounded-xl bg-gradient-to-br p-5`  | div `h-16 w-16 shadow-md rounded-[22%]`  |
| 69 | 1: config-general | 1 | 22 | 3.2 | 0 | 18.8 | div `h-16 w-16 shadow-md rounded-[22%]`  | img ``  |
| 70 | 1: config-general | 1 | 12 | 309.5 | 32 | 0 | div `rounded-xl bg-gradient-to-br p-5`  | div `h-16 w-16 shadow-md rounded-full`  |
| 71 | 1: config-general | 1 | 32 | 12.8 | 0 | 19.2 | div `h-16 w-16 shadow-md rounded-full`  | img ``  |
| 72 | 1: config-signin | 1 | 12 | 409 | 12 | 0 | fieldset `bg-white rounded-xl border border-slate-200 shadow-sm`  | li `rounded-xl border border-slate-200 bg-white px-3 py-2.5` Slide 1 Remove English Ti |
| 73 | 1: config-signin | 1 | 12 | 832.6 | 12 | 0 | fieldset `bg-white rounded-xl border border-slate-200 shadow-sm`  | li `rounded-xl border border-slate-200 bg-white px-3 py-2.5` Slide 2 Remove English Ti |
| 74 | 1: config-signin | 1 | 12 | 1256.2 | 12 | 0 | fieldset `bg-white rounded-xl border border-slate-200 shadow-sm`  | li `rounded-xl border border-slate-200 bg-white px-3 py-2.5` Slide 3 Remove English Ti |
| 75 | 1: config-signin | 1 | 12 | 1679.8 | 12 | 0 | fieldset `bg-white rounded-xl border border-slate-200 shadow-sm`  | li `rounded-xl border border-slate-200 bg-white px-3 py-2.5` Slide 4 Remove English Ti |
| 76 | 1: config-signin | 1 | 12 | 2103.4 | 12 | 0 | fieldset `bg-white rounded-xl border border-slate-200 shadow-sm`  | li `rounded-xl border border-slate-200 bg-white px-3 py-2.5` Slide 5 Remove English Ti |
| 77 | 1: config-signin | 1 | 12 | 2527 | 12 | 0 | fieldset `bg-white rounded-xl border border-slate-200 shadow-sm`  | li `rounded-xl border border-slate-200 bg-white px-3 py-2.5` Slide 6 Remove English Ti |
| 78 | 1: config-signin | 1 | 12 | 654 | 12 | 0 | fieldset `bg-white rounded-xl border border-slate-200 shadow-sm`  | div `w-full rounded-xl border border-slate-200 bg-[#eceef2] shadow-sm` Welcome Back Enter your c |
| 79 | 1: config-signin | 1 | 12 | 25.2 | 40 | 0 | div `w-full rounded-xl border border-slate-200 bg-[#eceef2] shadow-sm` role=img aria-label=Preview of the sign-in screen  | div `h-full w-full rounded-[40px] bg-white shadow-[0_0_0_1px_rgba(15,23,42,0.04),0_18px_50px_rgba(15,23,42,0.08)]` Welcome Back Enter your c |
| 80 | 1: config-signin | 1 | 40 | 9.2 | 18 | 30.8 | div `h-full w-full rounded-[40px] bg-white shadow-[0_0_0_1px_rgba(15,23,42,0.04),0_18px_50px_rgba(15,23,42,0.08)]`  | div `h-full rounded-[18px] bg-[#4340f5]` Document Control Every GM |
| 81 | 1: config-signin | 1 | 8 | 74 | 8 | 0 | div `rounded-lg border border-slate-200 p-4`  | button `w-full rounded-lg border bg-white px-3 py-2.5 h-9 border-slate-200 hover:border-slate-300 focus-visible:border-emerald-500` Linear gradient |
| 82 | 1: config-signin | 1 | 8 | 146 | 8 | 0 | div `rounded-lg border border-slate-200 p-4`  | button `h-9 w-full rounded-lg border border-slate-200 bg-white px-3 hover:border-slate-300 focus-visible:border-emerald-500` #E0F2FE |
| 83 | 1: config-signin | 1 | 8 | 294.5 | 8 | 0 | div `rounded-lg border border-slate-200 p-4`  | button `h-9 w-full rounded-lg border border-slate-200 bg-white px-3 hover:border-slate-300 focus-visible:border-emerald-500` #E8F5E9 |
| 84 | 1: config-signin | 1 | 8 | 525 | 8 | 0 | div `rounded-lg border border-slate-200 p-4`  | button `rounded-lg bg-red-600 p-0 h-9 w-9`  |
| 85 | 1: config-signin | 1 | 8 | 218 | 8 | 0 | div `rounded-lg border border-slate-200 p-4`  | button `h-9 w-full rounded-lg border border-slate-200 bg-white px-3 hover:border-slate-300 focus-visible:border-emerald-500` #FCE4EC |
| 86 | 1: config-signin | 1 | 8 | 278 | 8 | 0 | div `rounded-lg border border-slate-200 p-4`  | div `h-4 w-4 rounded-full border-2 border-emerald-600 bg-white shadow-sm`  |
| 87 | 1: config-signin | 1 | 8 | 334 | 8 | 0 | div `rounded-lg border border-slate-200 p-4`  | div `h-4 w-4 rounded-full border-2 border-emerald-600 bg-white shadow-sm`  |
| 88 | 1: config-signin | 1 | 8 | 413 | 8 | 0 | div `rounded-lg border border-slate-200 p-4`  | div `h-4 w-4 rounded-full border-2 border-emerald-600 bg-white shadow-sm`  |
| 89 | 1: config-signin | 1 | 8 | 430 | 8 | 0 | div `rounded-lg border border-slate-200 p-4`  | button `rounded-lg bg-emerald-600 h-9 px-3` Add Color |
| 90 | 1: config-signin | 1 | 8 | 504 | 8 | 0 | div `rounded-lg border border-slate-200 p-4`  | input `h-9 w-full rounded-lg border border-slate-200 px-3 focus:border-emerald-500`  |
| 91 | 1: config-signin | 1 | 8 | 552 | 8 | 0 | div `rounded-lg border border-slate-200 p-4`  | div `h-20 rounded-lg border border-slate-200`  |