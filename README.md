# VideoBase

A production workbench for business adverts. Develop the idea, show the service, record the actual business copy and compose the edit before treating a render as an advert.

Built around Keiron's preferred [CTN set](https://meetingai.comparethenetworks.com/ads/media/facebook-ready/index.html). The current development is [The taxi](https://meetingai.comparethenetworks.com/ads/media/defined-detail-taxi/index.html): a21-second picture cut with an actual four-turn character scene, matching physical wash/result footage and closing music. Two spoken takes were compared after three independent reviews. The exact selected Adam read remains pending; no preset or recreated narrator is mixed. See [the production record](productions/defined-detail-taxi/production.json).

## Run it

Requires Node 24 or newer. Local rendering additionally needs FFmpeg and FFprobe on PATH, or `FFMPEG_PATH` and `FFPROBE_PATH` pointing to their executables.

```sh
npm ci
npm run dev
```

The workbench has five views: ideas and service, reference comparison, voice and script, pacing study, and review decisions with the credit lock. It supports new business drafts, project imports/exports and local decision history. Existing voice previews do not incur generation credits.

The address names the project, the step and, on Review & credits, the stage, so refresh, Back, Forward and a copied link all return to the same place. A link does not carry the draft: on another device the page says it is missing and asks for the exported file. A link to one of the supplied projects opens that browser's own copy. Words typed but not saved are kept in the current tab, marked "Not saved yet", until they are saved or discarded.

The page is static. Notes stay in the current browser until exported. Export the project or download the review receipt to preserve the decision in the repository. If a saved advert cannot be opened, the others still load and the broken one is kept for download. If a save fails, the page says so and offers the file. A refused review, brief or story keeps what was typed and gives the reason beside the button. Work saved in another tab appears here too. If this tab has unsaved words for the same advert, both versions are kept. This version keeps adverts in its own store and only reads the one used before it, so going back leaves the older adverts as they were. Importing an advert you already have asks whether to keep both, replace yours or cancel. There are no account credentials, billing access or generation calls in the web app.

## The actual workflow

Business source -> alternative concepts -> selected script and service coverage -> actual branded read -> timing study -> priced takes -> assembly -> candidate -> human final review -> release.

Changing the brief invalidates downstream reviews. Changing the script invalidates its voice and edit reviews. Changing a voice file invalidates its voice review. Retiming the edit invalidates timing and spend approval. Final approval attaches to the exact candidate file hashes.

Reference selection is not approval of a new recording. The original study retains its zero-credit cap and empty review history. The featured colour-reveal project records Keiron's current instruction to improve the repo and try again without a credit ceiling. It still has no invented human approvals, and its coverage plan alone cannot pass as a finished candidate.

The review rules are workflow controls, not authenticated digital signatures. Reviewers explicitly attest to their decisions; agents must not manufacture those records. See [AGENTS.md](AGENTS.md).

## CLI

```sh
npm run vb -- audit examples/defined-detail.json
npm run vb -- plan examples/defined-detail.json
npm run vb -- review-hashes examples/defined-detail.json
npm run vb -- import-review examples/defined-detail.json downloaded-reviews.json
```

`import-review` adds the decisions made on this exact version of the advert and lists the older ones it skipped. Importing the same receipt again adds nothing. It also says when the newest decision on a stage did not reach this file. If the advert was revised in the browser, use Export project as well and import the receipt into that file.

Media stays local and outside Git. Import the source and real logo to reproduce the timing study:

```sh
npm run vb -- import-asset examples/defined-detail.json source path/to/runway-master.mp4
npm run vb -- import-asset examples/defined-detail.json logo path/to/defined-detail-logo.png
npm run vb -- verify-assets examples/defined-detail.json
npm run vb -- render examples/defined-detail.json reels draft
npm run vb -- render examples/defined-detail.json feed draft
```

The CLI verifies each media hash, renders from the edit timeline, adds captions, keeps dialogue at normal speed, produces a real brand card, fully decodes the output and checks its dimensions, duration and 48 kHz audio. Drafts are marked as timing studies. The reviewed project JSON remains the source of editorial decisions.

The renderer supports explicit per-shot Reels/Feed crops, scene-logo placement, verified font assets and measured end-card text bounds. Legacy shots retain full-frame fitting. Actual caption times belong to the performed take. A full spoken VTT is exported; the brand card supplies closing information while narration continues. Explicit caption-led projects bind their visible copy to the selected concept and do not pretend those headlines were spoken. Dialogue projects additionally require actual script-bound spoken setup video.

The ideas page starts with the business brief: audience, problem, the situation the audience recognises, promise, claims with their sources, and the closing card. It is open until it is finished and folded after that. It can be saved in parts. Below it is the selected idea, with its opening image, punchline, service connection, visible payoff, likely failure and selection reason. The other ideas are listed by title and punchline and open one at a time. The acted takes and the rejected-cut lessons are in the list below them. Anything unfinished is marked beside its part. These are editorial records, not automatic humour scores.

Compile separate scene, coverage, voice and assembly directions without spending credits:

    npm run vb -- creative-audit examples/defined-detail-colour.json
    npm run vb -- prompt-pack examples/defined-detail-colour.json

Read [the creative-director brief](prompts/creative-director.md) before writing filming prompts. A generic narrator sentence cannot substitute for the actual business close. A plan cannot substitute for produced process/result footage. Changed dialogue cannot silently retain an old filming prompt or spoken-source binding.

For another business, use **New business** in the workbench. The draft opens on its brief, followed by five ideas to write. Filming directions can be exported once the brief, one idea, what the film must show and the spoken ending are written; no file editing is needed. The directions use that project's own brief, shots and delivery notes. A new draft has no narrator until you choose one on Voice & script. The closing words are written once, on Ideas & service, and shown on Voice & script. A generation request is still written in the exported project. Do not copy the Defined Detail joke into an unrelated company.

## From a new business to a film

The pacing study shows the shot list as soon as the draft exists: the scene, the service in progress, the finished result and the closing card. It follows the chosen idea and what the film must show. The narrator starts on the finished result, after the last line and a quiet reaction. The closing card is lengthened if the ending needs it. Saving more of the plan keeps your narrator entry in the same place on its shot.

Press **Export project** and render a draft. A shot with no footage plays as a card marked PLACEHOLDER. Then add each clip:

```sh
npm run vb -- render your-project.json reels draft
npm run vb -- attach-shot your-project.json scene path/to/scene.mp4
npm run vb -- attach-shot your-project.json process path/to/service.mp4
npm run vb -- attach-shot your-project.json result path/to/result.mp4
```

`attach-shot` copies the clip, measures it and puts it on the shot. The scene is used whole, with its sound. The service and result shots use their planned length, or the whole clip if it is shorter, without sound. The narrator, its captions and any music move with their shots. If the scene ends before estimated lines do, those lines are moved to fit it. Times you have set yourself are left alone.

The scene is recorded as filmed for the character lines in the file at that moment, and the command lists them. It cannot hear the words, so listen. If the lines change later, a finished film is refused and the same take cannot simply be added again. Film it again, or change the lines back. If only a name or a spelling changed and the take still says the lines, add `--same-words`.

A finished film is refused while any shot is a placeholder. Photographs, sound files, silent scenes and films rendered from an advert are not accepted as footage.

After the clips, attach the recording, render both drafts and review them as below.

## Spending

There is deliberately no paid generation client in this version. A concrete request can be configured in the project JSON and reserved only after current brief, script, voice, timing and spend reviews. Prices must be checked within 24 hours against the connected account and provider. API and web-workspace balances are separate; do not assume one funds the other. [Runway pricing](https://docs.dev.runwayml.com/guides/pricing/) is a reference, not a promise of a fixed price.

```sh
npm run vb -- reserve examples/your-project.json
# Inspect .videobase/requests/<request-id>.json, submit once using the approved connection.
npm run vb -- record-task <request-id> <runway-task-id>
npm run vb -- record-task <request-id> <runway-task-id> <actual-credits>
```

Explicit authorization permits agent-directed development without manufacturing human reviews. A null project cap means no credit ceiling; zero still disables spend. Final release requires human approval of the exact candidate. Current prices and provider balances still apply.

Reservations use an exclusive file lock. An identical request cannot be reserved twice, even after its quote is refreshed. Purposeful extra takes need an explicit takeLabel, and reserved plus spent credits count against the project cap. Record the provider task id before moving on. The tool does not automatically retry, purchase credits or change models. A crash leaves the reservation in place so the operator investigates rather than risks a duplicate submission.

## Candidate and release

Attach the actual recording with its listening-preview URL. This imports the bytes, measures the duration and binds the recording to the current closing script. It does not approve the voice:

```sh
npm run vb -- attach-voice examples/your-project.json path/to/recording.mp3 https://your-host/recording.mp3 \
  --method library --voice-id <voice-id> --record https://your-host/recording-record.json
```

The last three options say whose voice it is: how the recording was made (`library`, `existing-recording`, `reference-recreation` or `human-recording`), the voice's ID, and a public page or file that supports it. They are saved against that exact file. A person's recording needs no voice ID. Leave all three out and the recording is attached as "Voice not confirmed". To add them later, run the command again with the same file.

Attaching a recording also moves the narrator captions to fit its length, keeping their proportions, and marks them `estimated`. If their old times are out of order or far apart, it spaces them by the length of their words instead. Check them against the recording, correct the times in the project file and remove the marker. Attaching the same file again keeps your times, unless they fall outside the recording. Moved captions change the script, so an earlier script approval needs giving again.

Attaching a different file removes the old evidence. Replacing the file with `import-asset` also removes the old preview address, length and script match, so attach it again afterwards. Voice & script shows whether the voice is not confirmed, recreated, different or a match. None of these counts as listening to it.

Listen to that exact recording and record current reviews. Candidate renders are not paid operations:

```sh
npm run vb -- render examples/your-project.json reels candidate
npm run vb -- render examples/your-project.json feed candidate
# Watch/listen to both candidates, then import final review of their hashes.
npm run vb -- release examples/your-project.json
```

A candidate is refused if any character line would be silent, and the message names the line and the moment its sound stops. It checks the planned sound (`audioUntil`), then the real sound in the filmed file after the start trim. Each line needs sound within 0.3 seconds of its start and end, so a reply that stops early is refused even if the sound track runs on. `audit` shows a problem in the plan as a note. This cannot tell whether the words are the right ones, so still listen.

A candidate is also refused if its captions would mislead someone watching without sound. The character captions together must say exactly what the lines say, ignoring capitals and punctuation but not £ or %. A line may be split over several captions. Its captions must start and finish within 0.5 seconds of it, and may stay up for 1 second after it. Narrator captions must be in order and within 0.5 seconds of the recording. Captions must be up for at least half of the speech they show. `audit` shows these as notes, so drafts and paid requests are not held up.

`release` needs one Reels and one Feed film, both rendered from the current edit. It names a film that is missing, listed twice, from an earlier edit, or without a record of its edit. After rendering one format, `render` says if the other still needs doing. Films rendered before this record existed need rendering and approving again. A logo on the closing card must be listed in `assets`, so that a different logo counts as a new edit. You can save changes to the project while a film renders: they are kept, and that film counts as from the earlier edit.

To review, import the project file into the workbench and open **Review & credits**. It starts on the first stage that is ready and not yet decided. Choose a stage and what it covers appears above the form: the words, the recording or the films. After a decision the page stays on that stage. A rejected advert opens on its rejected films. For the finished films, press **Choose the Reels film**, then do the same for Feed. The draft can be chosen here or on The pacing study. The path to each file is shown there. The page checks the file's fingerprint against the one `render` recorded and plays those exact bytes. It refuses an older render, a changed copy or the wrong format. Nothing is uploaded. A refresh forgets the file, so choose it again. A linked film still plays, but the page cannot check it, so it says so and does not accept an approval for it. The saved decision names the fingerprint of each film watched.

Both files are checked against the approved hashes before anything is copied, and the release folder appears only when it is complete. Repeating a release changes nothing. If its folder is already there with missing or different files, `release` names them and leaves the folder alone. It does not publish an advert or launch an advertising campaign.

## Checks and hosting

```sh
npm run check
npm run build
npm run test:browser
```

The browser tests cover addresses, unsaved words, the ideas page, the status shown for each advert, text size, contrast and tap height at 1440 and 390 wide, and the top bar from 320 to 1440. It uses the installed Chrome, or the one named in `CHROME_PATH`, and blocks every outside address.

The tests cover creative/script consistency, produced service coverage, branded narration, development authority, unlimited budgeting, quote-refresh duplicates, stale approvals, wrong voice scripts, rushed lines, missing reaction time, short closes, duplicate and concurrent reservations, cap enforcement, task receipts and asset boundaries. GitHub Actions runs the checks and static build on `main`. Playback review evidence counts the union of audible, visible, normal-speed intervals; looping one fragment or seeking cannot inflate coverage. Each seek, mute, speed change or hidden page starts the measuring again, and a stretch counts only if that much time really passed. A saved decision lists only what was played for its own project and stage: the business recording for voice, the pacing study for animatic, the finished films for final. It says so when the film watched is not confirmed as the current edit. It holds no media addresses.

Serve `dist/` from any static web host. Add the locally rendered study at `public/media/defined-detail-pacing-study.mp4` before building if you want the sample study to play. Video media is intentionally not redistributed in the public source repository. A build without that file still supports the comparison and editor, and clearly reports the missing study rather than pretending it played.

See [the editorial comparison](docs/defined-detail-review.md) and [the project format](docs/project-format.md).


## Reference-based voice auditions

The optional scripts/reference_voice.py creates a new labelled audition from an authorised reference on the production host. It uses an isolated Qwen TTS environment and makes no paid provider calls. It records the source hash, script, model revision, output hash and duration. It does not claim the output is the original recording or an official voice-library render.

Install the CPU PyTorch build and scripts/requirements-voice.txt in a separate environment. The current project does this work on Hermes. [Qwen's official documentation](https://github.com/QwenLM/Qwen3-TTS#voice-clone) describes the reference-audio and transcript interface. Pronunciation, delivery and voice similarity still need listening review.
