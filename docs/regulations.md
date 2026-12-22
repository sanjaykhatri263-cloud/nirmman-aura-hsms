# Regulations and rules

Every rate, threshold and deadline that the law or the society's bye-laws decide is kept in `config/rules.json`, with its source and a status. The code reads its values from there, with two exceptions listed at the end. Last reviewed: 2026-12-19.

This is software configuration. It is not legal or tax advice. A CA and an advocate must confirm each item marked below before the society relies on it.

## Status legend

- **VERIFIED**: checked against the primary source, with the date and checker recorded.
- **PARTLY VERIFIED**: checked against a secondary source only.
- **UNVERIFIED**: not yet checked.
- **CONTESTED**: courts or authorities disagree.

No item is VERIFIED yet.

## Requirement, feature and status

| Area | What the app does | Source | Status |
| --- | --- | --- | --- |
| Due date and grace | Bills fall due on the 10th of the month. A 15-day grace period follows. | Set by the Committee (Model Bye-Law 69). The 15 days is a default, not a legal figure. | Committee setting |
| Late-payment interest | Simple interest at 21% a year on the unpaid amount, from the due date plus grace until paid. Interest is added to the next bill, never counted twice. | Model Bye-Law 71 (third-party copy). A lower rate can be fixed by the General Body. | PARTLY VERIFIED |
| Non-occupancy charge | Not applied. The rate is blank. | Bye-Law 67 refers to a rate fixed under Bye-Law 43(b)(iii). | UNVERIFIED, left blank until the society confirms the rate |
| GST on maintenance | Members are exempt up to Rs 7,500 a month. Above that, the treatment set in `rules.json` decides how much is taxed. The default is the CBIC circular, under which the whole amount is taxed once turnover is above Rs 20 lakh. | Notification 12/2017-Central Tax (Rate), entry 77. CBIC Circular 109/28/2019. Madras High Court, Greenwood Owners Association (2021), taxes only the excess. | CONTESTED. Confirm with a CA before the first GST bill. |
| TDS on contractors (194C) | Deducted at 1% for an individual or HUF payee and 2% otherwise. Single-payment and annual thresholds apply. | Earlier 1961-Act values from the spec. Payments from 1 April 2026 fall under the Income-tax Act 2025, which renumbers sections. | UNVERIFIED |
| TDS on professional fees (194J) | 10% above the annual threshold. | As above. | UNVERIFIED |
| TDS on rent (194I) | 10% above the annual threshold for land, building or furniture. | As above. | UNVERIFIED |
| TDS deposit and returns | Deposit by the 7th of the next month (30 April for March). Quarterly return dates are 31 July, 31 October, 31 January and 15 May. | `rules.json` | UNVERIFIED. The return form may change under the 2025 Act. |
| AGM | Compliance calendar item for the AGM by 30 September, with the notice sent 14 to 21 days before. Quorum is noted for the meeting. | Maharashtra Co-operative Societies Act, section 75(1), as summarised by a third party. Model bye-laws summary for the notice and quorum. | PARTLY VERIFIED |
| Audit | Calendar item 21 days before the AGM deadline: finish the audit and place the accounts before the notice. | Timeline set by the Act and the bye-laws. | Confirm |
| Registers | `rules.json` lists the statutory registers. The app holds member, nomination and share data. It does not generate the other registers. | Statutory list in `rules.json` | Confirm the list |
| Leave and licence | Agreements of about 11 months or more are flagged for a registration check. The app does not decide whether registration is needed. | Advocate to confirm | CHECK WITH ADVOCATE |
| Personal data (DPDP Act 2023) | Rules notified 13 November 2025. Consent manager rules effective 13 November 2026. Main obligations take effect 13 May 2027. Members can send correction, erasure and grievance requests, and export their data. | `rules.json`, `dpdp` section | Consent notice and breach log not yet built |
| Children's data | Verifiable parental consent is needed before processing a child's data (section 9). | DPDP Act 2023, section 9 | Not built. Confirm the approach with the advocate. |
| Aadhaar and PAN | The full Aadhaar number is never stored or displayed. Only the last four digits are shown. PAN is not stored. Aadhaar and PAN are redacted from extracted text before it is saved. Members cannot upload an ID proof. | `rules.json`, `privacy` section. Masking practice under UIDAI guidance. | Design choice. Confirm with the advocate. |
| Commercial SMS | SMS in India must go through DLT registration with approved templates. The app does not send SMS itself. | TRAI DLT regime, via the `webhook` provider | Not done |

## Confirm before go-live

1. Registered bye-laws and the latest General Body resolution: interest rate, grace period, due date and non-occupancy charge rate.
2. GST: registration status, the treatment to use (CBIC circular or Madras High Court), and the turnover figure entered on the Billing page.
3. TDS: section numbers, rates and thresholds under the Income-tax Act 2025, the return form, and the deposit dates.
4. AGM: deadline, notice period, quorum, and the audit timeline.
5. Leave-and-licence registration for agreements of about 11 months or more.
6. DPDP: consent notice wording, handling of children's data, breach procedure, and how long data is kept after an erasure request.
7. Messaging: DLT registration and approved templates before SMS is switched on.
8. Society details in `config/society.json`: registration number, GSTIN, PAN, UPI ID, email and phone. The values in the Gemini spec were not used because they could not be confirmed.

## Values set in code, not in `rules.json`

- The AGM deadline (30 September) is hard-coded in `src/compliance.js`. Change the code if the deadline changes.
- The payment reminder window (10:00 to 19:00 IST) is a design choice in `src/scheduler.js`. It is not a legal figure.
