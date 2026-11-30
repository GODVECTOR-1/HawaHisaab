# PromptWars Virtual — Challenge 6: Urban Air Quality Assistant

Source: "Challenge-6 Explainer Session | PromptWars Virtual" (Hack2skill, 46 min) — https://youtu.be/-T4IllyVC6o
Hosts: Jitesh Kaul (Hack2skill) · Subject-matter expert: Sabyasachi Samadder
Organisers: Google for Developers × Hack2skill (H2S), "Build with AI"

> The facts below come from the slides shown in the video (read directly) and the spoken explanation. The only captions I could download were an automatic translation, so spoken details are paraphrased. Timestamps point to the video.

---

## Key dates

| Item | Detail |
|---|---|
| Challenge window | **16 Nov – 29 Nov** (slide title) |
| Format | Problem released on a Monday → 14 days to build |
| Prompt Credits expiry | **1 Jan 2027**: redeem before then |
| Challenges in the season | 8 total (this is #6; 2 remain after it) |

---

## Problem statement (slide, 12:18)

**Main Challenge 06 — Urban Air Quality Assistant**

> Create a GenAI-powered assistant that helps families and communities navigate severe winter smog and urban air pollution. The application should suggest low-emission daily routines, indoor air quality hacks, and sustainable alternatives tailored to their location and lifestyle, while clearly explaining the direct impact of their choices.

Why this problem: air quality in Indian cities got worse after Diwali, and they want solutions that actually help people.

The slide mock-up shows a phone app with an AQI card ("Air Quality — Very Poor (AQI 312)") and a "Today's Suggestions" list ("Use an air purifier", "…emission travel").

---

## Expert guidance (Sabyasachi, 13:36–28:00)

**It is NOT** another chatbot or an app that only displays AQI. The goal is to use GenAI to solve a real, daily problem for millions of people. No fixed architecture or stack is expected.

### The three areas the assistant must cover
1. **Low-emission daily routines.** Think of people in very polluted cities (Delhi, Noida, Mumbai, Kolkata). Suggest commute alternatives, combining trips, and planning activities around the current AQI.
2. **Indoor air quality.** Purifiers, houseplants and similar fixes. Don't just show a number (an air purifier already does that). Say what to do and how to bring indoor AQI down.
3. **Sustainable alternatives + impact.** Don't just recommend an action. **Explain why** and justify it.

### Personalisation is essential
- Identify target users first: individuals, families or communities.
  - *Parents*: is it safe for the kids to play outside today?
  - *Elderly*: more cautious advice, since they are most affected.
  - *Working professionals*: commute planning, masks, office purifiers.
  - *Students*: guidance on outdoor sports and activities.
- Two users in the same city (a daily commuter vs. a family with two small kids) must **not** get the same recommendation. Use lifestyle, preferences and household context.
- The interaction model is your choice (manual location, household profile, chat, or pick-from-options), but it must be **simple enough for a non-technical user** to understand what is happening and what to do.

### Suggested technical components (not mandatory modules)
1. **Air-quality data integration.** Use **real, live data, not hardcoded or invented data.**
   - Sources mentioned: **CPCB** (Central Pollution Control Board) and **OpenAQ**, or similar. Research them first.
   - Fetch AQI, PM2.5, PM10 and other pollutant measurements.
   - **Do not ask Gemini to produce the current AQI value.** Fetch it from a real source; use Gemini to *interpret and explain* it.
   - **Show the data source and timestamp** so users know how fresh it is.
2. **Gemini-powered recommendation engine** (or any approved AI model). Example: "I live in Delhi, my child plays outside in the evening. What precautions today?" The app should use location + live AQI + family context and answer "not a good day to play outside".
3. **Indoor air-quality guidance.** Actionable steps, not just a reading.
4. **Sustainable routine planner.** Public transport, carpooling, fewer unnecessary trips; optionally a **daily planner with morning / afternoon / evening** recommendations.

### Suggested stack (flexible)
- Frontend: React, Next.js, Vue, Angular, plain HTML/CSS, or any CSS framework (Google Apps Script is also fine, per the Q&A).
- Backend: Python or Node.js, deployed on **Google Cloud Run**.
- GenAI: **Gemini** / Google AI APIs; **Vertex AI** if needed.
- Storage (user profiles, preferences, history): e.g. **Firebase**.
- Core aim: use GenAI properly on top of live API data to tell users what to do to improve their lives.

---

## Program rules & structure (slides, 03:30–12:10)

**Participation:** individual only (no teams); open to all (students, professionals, indie developers); **Indian audience only**.

**Core components:**
1. Bi-weekly vibe-coding challenges
2. Any AI tool of choice (Vercel, Claude, Antigravity, AI Studio & others)
3. Dual submission: project + LinkedIn post
4. Evaluation & leaderboards
5. Points & rewards program

### Submission requirements (spoken, 04:06)
1. **Deployed app link**
2. **GitHub repository link**
3. **LinkedIn post** (mandatory) describing your thinking and process
4. **Video submission**: a screen recording of the working prototype. API tokens expire before evaluators run the app, so the video proves the features work.

**Instagram is NOT required.** Separately, the Instagram reel with the most engagement earns 5,000 credits.

### Submission essentials (slide, 10:42)
- **Tools to be used (indicative):** Antigravity, Cloud Run, Gemini, Vertex AI, Firebase Studio, other approved AI tools (others are fine too).
- **Validation mechanisms:**
  - Tool usage explanation in the LinkedIn post
  - Architecture and prompt-flow description
  - Optional prompt excerpts or screenshots
- **Tool usage enforcement — you must explicitly document:**
  - Which tools were used
  - Why they were selected
  - How prompts evolved
  - What GenAI handled vs. what humans designed

---

## Evaluation (slide, 09:11)

Automatic **Code Assessment (platform scoring)** checks:
- Code Quality
- Security
- Efficiency
- Testing
- Accessibility
- Problem Statement Alignment

**Critical rules:**
- **You get 3 submission attempts. Only the FINAL submission's score counts, not your best.** (Example: 50 → 80 → 45 means your score is **45**.)
- The leaderboard you see right after submitting is based **only on code quality**. After the challenge closes, the team **evaluates every prototype** (checks that features actually work) and publishes the **final** leaderboard, which can move a lot (rank 1 could become rank 200).
- If you are disqualified, a grievance form opens where you can attach evidence for a re-review.

### Tips from the Q&A
- **Score stuck (e.g., 86)?** Align more closely with the problem statement. Don't just paste the problem into an AI and ship whatever comes back. Add your own useful features and think as a real user.
- **Extra features** are welcome but must use GenAI and **align with the problem statement**. Random features won't help.
- **Multiple languages** are fine.
- **Include sample inputs / a sample dataset and usage instructions** in the submission so evaluators can test faster.
- **Paid APIs not required.** Plenty of free AQI APIs exist.
- **Mobile vs desktop:** either or both; screen size doesn't matter.
- **Location coverage:** must work **across India**, not one hard-coded city. Let users pick a location or detect it; someone in Mumbai must not get Delhi's advice.
- **Indoor data:** you won't have live indoor sensor data. Base indoor advice on live **outdoor** conditions.

---

## Prompt Credits & rewards (slides, 28:44–35:36)

- **Only the top 400** on the final leaderboard earn Prompt Credits (PC). Rank 1 ≈ 5,000 PC; rank 400 ≈ 500 PC.
- PC is awarded for: valid submission, rank position, consistency streaks, exceptional documentation.
- PC can be redeemed for: prizes & swag (Swag Store), certificates & recognition, and a chance to join the in-person PromptWars event. PC also forms the basis of selection.
- Credits stack across challenges; credits earned earlier are kept even if you miss the top 400 later.
- Everyone who participates gets a participation certificate (separate from PC).
- Example on the slide: rank 20 in 6 challenges = 1,400 × 6 = 8,400; plus rank 15 in a 7th = 9,800, enough for a Desk Pad (8,275).

**Support:** support@hack2skill.com

---

## Build checklist (derived from the above)

- [ ] Live AQI / PM2.5 / PM10 from a real API (CPCB, OpenAQ, etc.), with **source + timestamp shown**
- [ ] Location selection or detection covering all of India
- [ ] User / household profile (kids, elderly, commuter, student, health conditions)
- [ ] Gemini turns live data + profile into personalised advice, **with a "why" and impact explanation**
- [ ] Low-emission routine suggestions (commute, trip-combining, activity timing)
- [ ] Indoor air-quality actions (purifier, plants, ventilation timing, etc.)
- [ ] Sustainable alternatives + impact of each choice
- [ ] Optional: morning / afternoon / evening daily planner
- [ ] Simple UI a non-technical user understands
- [ ] Code quality: tests, security (no exposed keys), accessibility, efficiency
- [ ] Deploy (e.g., Cloud Run) → app link
- [ ] Public GitHub repo with README: architecture, prompt flow, sample inputs
- [ ] Screen-recorded demo video
- [ ] LinkedIn post: tools used & why, architecture, how prompts evolved, GenAI vs human split
- [ ] Remember: **only the last of 3 attempts counts.** Submit your strongest version last.
