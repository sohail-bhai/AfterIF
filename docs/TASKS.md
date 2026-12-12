# Team 74 handoff

The feature set is frozen at the final visual handoff on `codex/visual-refinement`. Use `AFTERIF-Final-Visual-Source.zip` for a clean setup, `AFTERIF-Final-Visual-Review` for the recorded 20-day walkthrough and screenshots, and the validation log for the observed results.

The Decision Rescue extension is on `codex/decision-rescue`, with the 94-file visual source snapshot verified before changes. Recoveries and the intervention frontier live in the existing result view. Follow the [current walkthrough](DEMO_SCRIPT.md) and [validation log](VALIDATION.md) for the added flow.

| Area | Team review |
| --- | --- |
| Foundation and analysis | Run the workspace with the seed-74 synthetic history. Verify findings against their evidence receipts and keep the competition scenario labeled separately. |
| Simulation | The challenge submits a new request to the existing job endpoint. Check the changed input hash, shared opening queue, exclusions, qualifying plan and evidence. |
| Workspace and decision flow | Use the investigation, editable goal, Future Explorer, campus playback, longer-wait comparison and brief. Verify that draft actions disappear for earlier settings and return for a newly qualifying result. |
| Local operations | Install from the source archive and reproduce the offline path. Approval in the demo writes a local SQLite audit record tied to the specific result and plan. |

Start with the [setup instructions](../README.md) and use the [browser walkthrough](DEMO_SCRIPT.md) to reproduce the cases. The [validation log](VALIDATION.md) records the test commands and observed outcomes. Use the [API contract](API_CONTRACT.md) and TypeScript definitions together for any regression fix.
