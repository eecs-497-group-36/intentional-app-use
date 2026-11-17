# Mindful Minutes User Guide

## Welcome

Mindful Minutes helps you look beyond a screen-time number and ask a more useful question: **Did this time support what I wanted to do?**

The application is designed to feel curious and supportive. There are no grades, diagnoses, punishment, or “bad user” labels. Pip, the panda reflection companion, will occasionally invite you to pause and check in.

> The profiles and usage records currently included in the application are simulated samples. Mindful Minutes does not monitor a phone, read browser history, block applications, or connect to personal accounts.

## Start here

You can understand the main experience in five steps:

1. Choose a sample person from the profile menu in the upper-right corner.
2. Review their Dashboard to see today, this week, leading apps, categories, and weekly change.
3. Open Apps to record what an app is for, what feels concerning, and whether a daily limit would help.
4. Select **Try check-in** or **Check in with Pip** to record a reflection.
5. Visit Journal and Weekly Review to see how that reflection changes the larger story.

## Dashboard

The Dashboard answers four questions at a glance:

- How much time was recorded today and this week?
- How does this week compare with the previous week?
- Which apps and categories received the most time?
- What did the person say about that time?

The **Intentional-use insight** is the percentage of this week's reflections marked **Yes** or **Somewhat** worthwhile. It is a simple summary of self-reported answers, not a clinical or validated score.

## Apps and purposes

Select **Apps** in the navigation to understand the context behind usage.

For any app, select **Edit details** to add:

- **What I use it for:** the activity or value the app provides.
- **What concerns me:** an optional note about a pattern the person wants to notice.
- **Tags:** short labels such as school, relaxation, work, news, or staying connected.

Purpose and concern are separate because an app can be useful and still create friction. Both fields are optional.

### Adding a custom tag

Select **Custom tag**, enter a short phrase, and save it. The new tag becomes available for that profile's app notes.

### Setting a limit

Select **Set limit** or **Edit limit**, enter the desired number of daily minutes, and save it. A limit is a reflection cue—it does not block the real application.

Select **Try check-in** to preview what happens when the sample limit is reached.

## Checking in with Pip

You can start a reflection at any time using the floating **Check in with Pip** button.

Pip will ask:

1. Which app or website were you using?
2. What were you hoping for when you opened it?
3. How do you feel about the time you spent?
4. Did it feel worthwhile?

Keep answers short and honest. A useful response can be as simple as, “I wanted a five-minute break, but I feel more distracted now.”

When a sample limit is reached, you can:

- Keep going without recording anything.
- Take an optional 30-second pause with Pip.
- Record a reflection immediately.

The pause is always skippable.

## Journal

The Journal combines dated usage records with reflections. Reflections have a green timeline marker so they are easy to distinguish from sample usage.

Select **Delete** on a reflection to remove it. Mindful Minutes asks for confirmation before deleting anything.

## Weekly Review

The Weekly Review brings together:

- Total time and change from the prior week
- Whether recent check-ins felt worthwhile
- Weekly goal progress
- App purposes and concerns
- Reflection notes

Use the prompts on the right to decide on one gentle experiment for the next week. The goal is awareness and choice—not automatically reducing every number.

## Privacy and data controls

Open **Settings** to:

- Clear one profile's simulated usage history
- Delete that profile's reflections
- Restore every sample profile to its original state

When the app is started with `python3 server.py`, changes are stored in a SQLite database on that local computer and cached in the browser for fallback use. Nothing is uploaded to an external service. If the backend is unavailable, changes remain in browser `localStorage` only.

## If something looks empty

- Confirm that the selected sample profile has usage records.
- Use **Restore sample data** in Settings if records were previously cleared.
- If a newly saved reflection is not visible, open Journal and look at the newest dated entry.

## Suggested presentation path

For a concise walkthrough, use Maya Chen's profile:

1. Explain the Dashboard and week-over-week comparison.
2. Open TikTok under Apps and discuss its purpose and concern.
3. Edit its daily limit and select **Try check-in**.
4. Show Pip's pause, skip it, and save a reflection.
5. Find the reflection in Journal and Weekly Review.
6. End in Settings by explaining local storage and restoring sample data.

