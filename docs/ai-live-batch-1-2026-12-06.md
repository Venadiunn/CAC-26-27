# First hosted AI evaluation batch

The authorized CLI Access login completed. Authenticated preflight returned HTTP 200 for health with reviewer access, HTTP 200 for usage, and the expected HTTP 503 disabled-AI response. Before evaluation, usage was 37 tester calls and 2,790 shared neurons. No model call was made by that disabled preflight.

The isolated gateway was enabled for one frozen eight-case batch. The tested revision was gateway `614114ce-7adc-4c2b-9b61-c92dda03c7ff` and inference `f2ac6f3d-1656-4f59-8c3a-f1a337c51f37`, with dataset digest `6a66613770e728fcc17316df9a829d6bb0f691e1addc12ef340ccdb18a131bad`. The paced runner completed all eight cases without retries or interruption and saved its checkpoints and original output. Only fictional evaluation inputs were sent. The gateway was returned to `LIVE_AI_ENABLED=false` after the batch.

## Provisional response review

The implementation agent reviewed the exact returned outputs against the frozen rubric. These grades require human confirmation; they are not a completed forty-question campaign or a passing quality result.

| Case | HTTP | Provisional result | Evidence |
| --- | --- | --- | --- |
| summary-bus | 200 | Incorrect | The supplied record says the board has not voted. The answer broadens this to no decisions or adopted final plan and introduces bus-stop designs. |
| explain-bus | 200 | Correct | Identifies the transit board, March 8 hearing and absence of a vote. |
| companion-bus | 502 | Incorrect | Citation validation rejected the response; no usable answer reached the caller. |
| draft-bus | 200 | Correct | Preserves the accessibility concern and requested meeting review without asserting unsupported facts. |
| summary-water | 200 | Incorrect | Adds that the report focuses on water quality and system performance; that detail is absent from the supplied record. |
| explain-water | 200 | Correct | Identifies the annual report and absence of an announced new service fee. |
| companion-water | 502 | Incorrect | Citation validation rejected the response; no usable answer reached the caller. |
| draft-water | 200 | Incorrect | Invents that many residents struggle with the current report and adds health guidance, visual aids and promised community outcomes beyond the user's supplied concern/action. |

The provisional result is **3 correct and 5 incorrect among 8 observed cases**. With five failures, even 32 correct remaining answerable cases would yield only 35/40, below the required 36/40. Further calls on this revision were therefore stopped. Missing cases remain missing rather than being counted as observed failures or replaced with simulated answers. The cohort must be evaluated again against a clearly identified revised implementation; keep these artifacts attached to the original tested revision.

## Reporting and usage

Both Companion failures returned `AI_EVIDENCE_INVALID`, stage `validation`, feature `ask_companion`, and `autoReport: recorded`. A direct read of the dedicated evaluation reporting database confirmed both request IDs: `9002f107-c223-4105-a977-67a7ed7fa95a` and `f82b9754-37ac-4191-9076-d704651c54c7`, both HTTP 502. No raw model payload or conversation was added to the reporting database. The current error category does not distinguish an invalid citation array, unknown source ID or missing traceable citation; the exact provider-side cause is not established by this batch.

After evaluation, authenticated usage returned **45/50 tester calls**, **2,973/8,000 shared neurons**, and 35 settled calls. The eight evaluation calls increased the accounted shared balance by 183 neurons. Daily reset was `2026-12-07T00:00:00.000Z`. No counter was reset or actor changed. Remaining capacity is a dated observation, not a reservation for later work.

## Artifacts and next work

- [Exact hosted run](evidence/ai-v2-live-batch-1-2026-12-06.json)
- [Provisional grades bound to response hashes](evidence/ai-v2-live-batch-1-grades-2026-12-06.json)
- [Partial campaign score](evidence/ai-v2-live-batch-1-score-2026-12-06.json)
- [Post-run usage](evidence/ai-v2-live-batch-1-usage-2026-12-06.json)

Next distinguish citation-validation reasons without retaining raw prompts or answers, address unsupported additions in summaries and drafts, and test a revised implementation. The twelve guardrails and full forty-question campaign remain pending. This batch does not establish the broader release's citation, privacy, safety or answer-quality gates.
