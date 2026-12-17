# Match assistant, recommendations and results

## What it does

| Who | Where | What they get |
| --- | --- | --- |
| Business | Discover, "Find my match" | Describe the post, give a total budget, the number of influencers and the target market. The app returns up to ten creators, best fit first, each with a match score, the reasons, any cautions and a suggested package. |
| Creator | Opportunities, "Recommended for you" | Businesses that fit what the creator posts, with reasons. "I am interested" notifies the business once; the business sees those creators on Discover. |
| Business | Stats | One row per influencer who posted: views, a bar against the best performer, likes, comments, saves, engagement and cost per 1,000 views. Tapping a row shows every post. |
| Creator | Wallet | One amount ready to cash out, a three-step line (coming, on its way, paid) and one row per deal. |

## How creators are ranked

The ranking is `scoreCreator` in `packages/shared/src/matching.ts`. It is a fixed, tested function,
so every recommendation can be explained. Maximum 100 points:

| Factor | Points | Source |
| --- | --- | --- |
| What they post matches the brief's category | up to 35 | Creator's niches |
| Their followers match the target market | up to 20 | `audience_groups`, declared by the creator. Arabic-language creators get a small boost for "locals". |
| Price fits the budget per creator | up to 20 | Package prices. The total budget is divided by the number of influencers wanted. |
| Words from the brief appear in their bio or packages | up to 10 | Profile text |
| Engagement | up to 10 | Search metrics (creator-submitted unless verified) |
| UAE audience share | up to 5 | Search metrics |

Creators who are not on the requested platform lose 15 points. Creators not taking new work lose 25.

The target market is the business's choice on the form. If they leave it on "Everyone", words in
the brief such as "locals", "Emirati", "expats" or "tourists" set it.

## Booking plan and recent searches

When the business gives a budget, the response includes a `plan`: the server walks down the
ranking and takes each creator whose suggested package still fits what is left of the total
budget, until the number wanted is reached. Creators scoring under 40 or not taking work are
skipped. The plan total never exceeds the budget. It is a suggestion only: nothing is booked or
charged until the business sends offers and pays in the normal way.

`GET /v1/match/requests` returns the business's last five distinct briefs so one can be run again.

## The AI part

Reading the brief works with word lists and needs no AI model. An admin can turn on
**Settings, Content checks and cash out, Match assistant** to let Claude help read the brief when
`ANTHROPIC_API_KEY` is set on the server.

- The model receives only the brief text and our category list. It sees no creator data.
- It returns categories, keywords and the audience named in the brief. Categories outside our list
  and odd keywords are dropped.
- It never ranks, prices or decides anything. `scoreCreator` always does the ranking.
- If the call fails, the app falls back to the word lists. The response says which method was used
  (`rules` or `ai_assisted`) and the app shows it.

## Honesty limits

- Audience groups are what the creator says about their followers. Nothing verifies them yet. The
  app labels them as the creator's own description. Verifying them needs platform insights access
  (Instagram and TikTok business APIs), which is not connected.
- A match score shows fit with the brief. It does not predict views or sales, and the app says so.
- Results numbers come from the creator with a screenshot unless staff verified them.

## API

- `POST /v1/match/creators` (business): `{ brief, budget?, creators?, targetMarket?, platform?, emirate? }`
- `GET /v1/match/interested` (business)
- `GET /v1/match/businesses` (creator)
- `POST /v1/match/businesses/:id/interest` (creator)
- `GET /v1/stats` now includes `performers`, one entry per counterpart with its posts.
- `PUT /v1/admin/settings/matching` (staff with `settings.manage`, audited)
