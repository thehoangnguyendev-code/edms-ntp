# Nested radius audit (DEV, 1600x1000)

Pages: 24 · mismatches: 58 · distinct pairs: 7

| # | Pages | Times | Outer | Gap | Inner now | Inner expected | Parent | Child |
|---|---|---|---|---|---|---|---|---|
| 1 | 24: login, dashboard, documents, documents (dropdown open)… | 47 | 8 | 4 | 8 | 4 | div `p-1 bg-slate-100 rounded-lg w-full`  | div `bg-white rounded-lg shadow-sm`  |
| 2 | 1: config-signin | 6 | 8 | 4 | 8 | 4 | div `p-1 bg-slate-100 rounded-lg w-56`  | div `bg-white rounded-lg shadow-sm`  |
| 3 | 1: dashboard | 1 | 8 | 4 | 8 | 4 | div `p-1 bg-slate-100 rounded-lg w-full w-auto!`  | div `bg-white rounded-lg shadow-sm`  |
| 4 | 1: config-general | 1 | 8 | 2.4 | 0 | 5.6 | div `h-12 w-12 rounded-lg`  | img `h-[90%] w-[90%]` Shortcut icon preview |
| 5 | 1: config-general | 1 | 22 | 3.2 | 0 | 18.8 | div `h-16 w-16 shadow-md rounded-[22%]`  | img ``  |
| 6 | 1: config-general | 1 | 32 | 12.8 | 0 | 19.2 | div `h-16 w-16 shadow-md rounded-full`  | img ``  |
| 7 | 1: config-signin | 1 | 40 | 9.2 | 18 | 30.8 | div `h-full w-full rounded-[40px] bg-white shadow-[0_0_0_1px_rgba(15,23,42,0.04),0_18px_50px_rgba(15,23,42,0.08)]`  | div `h-full rounded-[18px] bg-[#4340f5]` Document Control Every GM |