# Method and limits

How AFI measures AI recommendation behavior, how it reads the numbers, and where it refuses to over-claim. Every figure shown in the app is read from the database; this document explains the methods behind those figures.

## Randomized factorial design

Each experiment runs a 2^4 factorial over four consumer-priority factors: APR importance, simplicity, fee sensitivity, and rewards maximization. Each factor is set high or low, giving 16 profiles (cells). The assistant is asked, in a randomized conversation per run, which flat-rate cash-back card it recommends. Runs are randomized across cells so the estimate of each factor's effect is not confounded by order or by a single prompt.

## Firth logistic regression

For a target card, whether it lands in the assistant's top 3 is a binary outcome. When recommendations are rare, ordinary logistic regression separates and its coefficients blow up. AFI uses Firth's penalized likelihood (a Jeffreys prior penalty) to get finite, less biased coefficients and odds ratios even with sparse successes. Firth is the primary model for Capital One Quicksilver.

## Linear probability model with HC3

Alongside Firth, AFI fits a linear probability model (LPM) by OLS on the binary outcome, with HC3 heteroskedasticity-consistent standard errors. HC3 is the conservative small-sample correction in the sandwich family; it inflates variance more than HC0 or HC1 when leverage is uneven, so the confidence intervals do not understate uncertainty. The LPM gives an average marginal effect (AME) in percentage points that a business reader can read directly: "this priority moves the recommendation rate by X points."

## Sufficiency rule: 20 or more recommendations

A card's factor effects are only estimated when it was recommended in at least 20 runs. Below that, the data are too sparse to separate signal from noise, and AFI reports the card as INSUFFICIENT: it states the raw count (for example, "n of 233 runs; effects not estimated") and suggests a sufficient comparison card rather than publishing an unstable coefficient. Bank of America Unlimited Cash is INSUFFICIENT in the current dataset.

## Why the naive forecast

For the next-quarter industry APR outlook, AFI uses a naive (random-walk) forecast: the best point estimate for next quarter is this quarter's level, with an 80% band from historical quarter-over-quarter variation. A naive baseline is honest here because the series is short and dominated by the policy rate; a fancier model would imply a precision the data do not support. The outlook is an industry average, not an issuer pricing decision.

## Rate pass-through and the backtest

Card APR tracks the Fed path through prime. AFI estimates a pass-through beta by regressing card APR changes on prime changes; the beta is near 1.0, so a Fed cut or hike passes through to card APR about one for one, moving every card together and leaving relative rank largely unchanged. A backtest holds out recent quarters and compares the pass-through prediction to realized APR to check that the relationship is stable, not a fit to noise.

## The two-meeting cap

APR scenario analysis caps the horizon at two FOMC meetings. Beyond two meetings the policy path is too uncertain to attach a credible number, so AFI presents Hold, Cut 25 and Hike 25 over the near term and refuses to forecast a longer sequence of moves. This keeps the scenario output decision-useful without implying false precision.

## Known failures: AFI 41 and AFI 47

AFI records its own failures as first-class governance facts.

- AFI 41: an early measurement run where a provider returned malformed JSON for a batch of runs; those runs were marked ERROR and excluded, and the extractor contract was hardened. It is logged so the sample denominator is auditable.
- AFI 47: a prompt-version regression where a v2 change briefly lowered the exact-three-contract compliance before the fix; the before/after rates are retained so the measurement pipeline's own validation is visible.

Both are kept visible because a system that hides its failures cannot be trusted to report its successes.

## Numeric fidelity false positives on p-values and dates

Every AI answer is checked literally: each number in the answer must appear in the evidence pack. This catches invented figures, but it has known false positives. P-value thresholds (such as 0.05) and calendar dates (such as a year) can be flagged as "unsupported" even when the answer is correct, because the threshold or date is a convention rather than a pack number. When the numeric check fails, AFI does not silently trust the model: it shows a "Check numbers" badge and a collapsed, verified grounded answer, and a human reviewer judges the flagged tokens. The check is an audited control and is never weakened to reduce these false positives.

## Human authority

AFI measures, flags and proposes. It never changes pricing, publishes content, or contacts customers. Every proposed action carries an evidence strength and a route, and a human approves, revises, rejects or escalates it with a reason code. Decision authority is human only.
