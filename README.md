# Feedback Coach

A Claude Code command that checks a manager's written feedback before it is sent. It shows what could backfire, says what to change, and keeps your own words.

## The problem

Feedback is meant to help, but a lot of it does not.

* In a review of 607 results from feedback studies (Kluger and DeNisi, 1996), feedback helped on average, but in over a third of the results it made performance worse. Most of these were controlled studies, not everyday manager feedback.
* In Gallup surveys, only about 15 in 100 managers strongly agree they are effective at giving feedback, and only 26% of employees strongly agree the feedback they get helps them do better work.

Feedback that criticizes the person, leaves out what to do next, or sounds sarcastic is linked to lower motivation and performance. Most managers were never trained in how to avoid it.

## What Feedback Coach does

You share the work and the feedback you wrote. The coach reads each of your comments and tells you which ones could land badly, why, and what you could add or change. It never rewrites your feedback for you. Your sentences stay as you wrote them, and the coach suggests additions or small replacements that you approve one by one.

## An example

This example is invented and shortened.

> **Comment 1** · Quality
>
> **Where:** Timeline section
>
> **Sam's text:**
> "We will finish the pilot in two weeks."
>
> **Your comment:**
> "The timeline doesn't work."
>
> This leaves Sam knowing something is wrong but not what to change or what a good timeline looks like. I'd add this at the end of your sentence "...doesn't work.": "Please break the two weeks into steps so we can see where the time goes."

The coach adds a way forward and keeps your judgment. It does not invent criticisms or facts for you.

## What it checks

The coach looks at six things.

* **Feedback quality.** Does each criticism say what to aim for, what is missing now, and how to fix it? Does praise say what worked?
* **Feedback delivery.** Would any comment read as sarcastic, mocking or aimed at the person instead of the work? Blunt comments about the work are fine.
* **Source credibility.** Are your comments correct about the work, and do they agree with each other?
* **Balance.** Do you say what went well as well as what needs work?
* **Source availability.** Does the feedback tell the person they can come to you for help?
* **Feedback seeking.** Does the feedback invite the person to ask questions?

## Quick start

1. Install [Claude Code](https://claude.com/claude-code) and [Node.js](https://nodejs.org) (version 16 or later, LTS is fine).
2. Download this folder. Open a terminal in it and type `npm install`. You only need to do this once.
3. Open Claude Code in this folder and type `/feedback-coach`.

A Claude subscription is needed (Pro or higher is recommended for longer sessions). It works on Sonnet or Opus, depending on the model selected in Claude Code. No API keys or other setup are needed.

## How to add your comments

You can paste your feedback as text, or put it in a Word document in any of these ways. All three are read.

* Type each comment into the document as highlighted text, on its own line.
* Type each comment into the document as coloured text, on its own line.
* Add real Word comments.

The only files it reads are Word (.docx) files.

## How a review goes

1. Type `/feedback-coach` in Claude Code. You will see a short welcome.
2. Share the work, the feedback you wrote, and the employee's name. You can attach a Word file or paste the text.
3. The coach sends all its comments in one message. Comments are grouped by quality, delivery and credibility. For each one, you see the person's text, your comment, and the coach's suggestion or question. Balance, availability and seeking come after that if they need attention. A short summary closes the message. A long document can take a couple of minutes. When the coach finds nothing to change, it says so and you can send your feedback as it is.
4. Reply to approve. If you want to change something, name the comment, for example "Comment 2, keep my wording". The coach shows that comment again and asks if anything else needs to change.
5. When you approve, you get your revised feedback. For pasted text, you get a clean text copy. For a Word file, you can choose a clean text copy or an edited copy of your Word file. Your original file is never changed.

## The two reports

**Employee Development Report.** This shows which concerns you keep raising with one person, and where they might need support. It appears on its own after your 5th, 15th, 30th and 50th review of that person, and so on. It also shows how things have changed over time for that person.

**Manager Feedback Habits Report.** This looks across all your reviews. It shows what you tend to care about, your strengths, how you phrase things, and what might help. It never names anyone. It appears on its own after your 10th, 30th, 60th and 100th review in total, and so on. It also shows how your own feedback habits have changed over time.

Each report reads all of your saved notes from the first to the latest, so it can see change over time. The wait for each report grows as your history grows. A report only appears if there is a real pattern, and a point needs at least two reviews behind it.

You can ask for either report at any time.

* `/feedback-coach report [Name]` for one person's report
* `/feedback-coach habits` for your habits report

You can also just ask for a report during a conversation. Asking for one does not change when the next one appears.

## What is saved and how to delete it

After each review where you give a name, the coach saves a short note in the `.feedback-history` folder inside this project. There is one file per person. The note lists the issues you raised, in the coach's own words, one line on how the work stood, and one line on how you gave the feedback. It never copies your comments or the person's work. The coach also keeps short running summaries that it uses to build the reports.

To delete them, ask the coach to delete the notes for one person or for everyone. It will confirm with you first.

## Privacy

Your feedback text, and the work you share, are sent to Anthropic through Claude Code. The history files stay on your own computer and are never uploaded by this tool.

## Built on research

* The Feedback Environment Scale (Steelman, Levy and Snell, 2004), which defines the qualities of a good feedback environment, including source credibility, quality, delivery, availability, and feedback seeking.
* Hattie and Timperley (2007), The Power of Feedback, on what makes feedback effective.
* Control theory, which treats feedback as information that helps a person close the gap between where they are and where they aim to be.

This tool is built on that research. Its effect on real feedback outcomes has not been tested yet.

## License

MIT. See the LICENSE file.

## Author

Built by Mohammed Othman (MASc, Industrial and Organizational Psychology, University of Waterloo).
