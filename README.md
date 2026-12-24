# Job Finder

A small tool in Google Sheets that looks for open jobs every morning, so I don't have to check every company page myself.

I had the problem and decided how the tool should work. The code was written with **Claude**, and I tested it with real job ads.

## What it does

1. Reads open jobs from more than 400 company job pages through their public feeds and APIs (Ashby, Greenhouse, Lever, Recruitee, Workable, Personio, Teamtailor, Workday) and from Arbeitnow.
2. Reads each ad and looks for the city, the years of experience, the German level and the skills it asks for.
3. Leaves out jobs that don't fit and writes down why.
4. Gives every other job points and sorts the list.
5. Shows only the new jobs of the day in one short tab.

## Example (invented data)

| Priority | Points | Company | Title | Location | Status | Why it fits | Watch out |
|---|---|---|---|---|---|---|---|
| Look first | 13 | Example GmbH | Junior Operations Analyst | Berlin | New | Make, Python, Excel | Asks for 1+ years |
| Worth a look | 8 | Sample AG | Business Analyst | Munich | New | Tableau, dashboards | German mentioned |

## How to set it up

1. Create a Google Sheet and open **Extensions > Apps Script**.
2. Paste the content of `Code.gs` and save.
3. Reload the sheet. A **Job Finder** menu appears.
4. Click **1. Set up**, then **2. Find jobs now**. **3. Run every morning** starts the daily run.

Cities, years of experience and other limits can be changed in the **Settings** tab.

## Mistakes that real ads showed

| What the ad said | What the tool understood | Fix |
|---|---|---|
| A sabbatical "after every 4 years" | 4 years of experience required | Years after "every" or "after" don't count |
| A yearly budget for AI tools | The salary | Budgets and small amounts are ignored |
| "We'll get back to you as soon as possible" | The job starts immediately | Sentences about the reply are ignored |

## Two things I learned from using it

**The first scoring was poor.** I compared it with 40 jobs that had been scored by hand after reading the ads. Of the tool's top ten, only three were really good for me. After changing the rules, it was seven.

**A longer list broke the tool.** It started with about 160 companies, and I noticed that it had missed one I wanted to see. With more than 400, a full search no longer fits into one run, and the old version would have started again and again all day. Now it remembers how many companies are left, continues by itself and stops after one round.

## Limits

- It only reads job pages that offer a public feed or API. It doesn't open LinkedIn or Indeed.
- It reads text with rules, so it can still misunderstand an ad. The final check is always mine.
- It doesn't apply for jobs.
