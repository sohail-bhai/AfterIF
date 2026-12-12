# Running product walkthrough

Use a fresh session from **Demo controls** and choose the offline analyst. Start from the seeded 12 October–6 December 2026 history at [127.0.0.1:8000](http://127.0.0.1:8000/).

1. In **Workspace**, choose **Why are first appointments taking so long?** Read the finding and open the evidence for the historical 21-day median.
2. Select **Set a service goal**. Keep the 20-day goal, eight weeks, ₹2,00,000 and no permanent hiring. The default uses Standard search, four samples per scenario, Normal conditions and Demand +20%, and seed 74.
3. Select **Test plans**. Future Explorer plays back the completed results. It shows the tested count, screens out plans that miss the checks and carries the qualifying campus into the comparison. In the wellbeing-centre close-up, use the opening queue marker and the booked and unused slot guides to compare campuses. **Skip animation** goes to the verdict. **Inspect futures** lets you change scenario and week.
4. Open **Check longer waits**, then **Compare waits over 21 days**. In the prepared comparison, the two modeled medians are 21.4 and 21.1 days. Of completed first visits, 54.2% and 45.9%, respectively, waited over 21 days. Pending referrals have their own denominator.
5. Open **Decision brief** and choose **Challenge this decision**. Change the budget to ₹1,85,000 and **Retest plans**. The original campus stays in view while the progress bar reports the live job. When zero plans qualify, open **Find a way forward** and use **Find on frontier** to inspect the excluded plan and its earlier evidence. Choose the ₹7,250 increase and authorize the new run to check qualification with a ₹1,92,250 cap. Scroll to the updated brief to inspect results and evidence.

## Reproducible outcomes

- **Primary walkthrough, 20 days.** The original run qualifies four temporary staff plus slot recovery at ₹1,92,250, with an 18.5-day modeled median near the end versus 37.4 days under no action. The lower budget rules out that plan. Four temporary staff alone is the closest tested plan and misses the demand and staffing check. The authorized return to ₹1,92,250 qualifies the original plan in the seeded model.
- **Multiple-qualifier regression, 40 days.** The original run qualifies two plans. The ₹1,85,000 retest qualifies four temporary staff alone and three temporary staff plus slot recovery. Use **Review updated decision** to inspect the new top plan and test the approval path.

The history uses completed visits in the synthetic source records. The decision projections average final-period medians across simulated conditions. Campus agents represent aggregate referral and appointment activity. Slot capacity covers the modeled horizon. CrashTest's dots represent rounded percentages, while its printed figures use the modeled average counts. The recorded 20-day walkthrough and screenshots are in `AFTERIF-Final-Visual-Review` alongside the source archive.
