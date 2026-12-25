# Project format and review boundaries

`src/project.ts` is the strict, versioned schema. `examples/defined-detail.json` is a real unapproved project rather than a fake completed example.

- `brief`: audience, problem, supported promise, action, tone and public sources.
- `brand`: business-specific headline, authentic logo path, colours, one action and destination.
- `script`: character lines with performance and real timings, closing copy, delivery and pronunciation. A line with `estimated: true` was added, changed or moved in the workbench. Set its real start, end and caption from the take, then remove the marker here and in the selected concept. A narrator caption with `estimated: true` was moved by `attach-voice`. Check its times against the recording, then remove the marker.
- `voice`: casting references and the separately imported actual business recording. The recording carries its script hash.
- `assets`: local relative paths and SHA-256 hashes. Signed URLs and credentials do not belong in public manifests.
- `timeline`: independent beats, source trims, native speech region and intentional narrator space. `audioUntil` is relative to the start of that beat. Spoken beats must keep speed 1. Before a candidate is made, every line in `script.lines` must fall where a spoken video beat has sound, both in the plan and in the file. A line may run across two spoken beats. Caption times are not used for this. They are checked separately, and a caption can stay up for 1 second after its line.
- `policy`: minimum reaction and end-card space, speech-rate ceiling, narrator entry and project credit cap. Timing values are review defaults, not universal laws of comedy.
- `generation`: an optional exact tool request, workspace and current credit quote. It is null in the supplied project.
- `reviews`: explicit reviewer decisions and evidence, attached to hashes of the relevant inputs. The latest dated decision wins. Historical approvals cannot override newer feedback by being imported later.
- `delivery`: exact candidate paths and hashes; final approval includes this evidence. Each film's `inputHash` is the timing hash of the edit it was rendered from, written by `render`. Older files without it still open and keep their review history, but cannot be released until both films are rendered again.
- `preview.animaticFile`: the last draft `render` made: its format, path, SHA-256 and the timing hash of its edit. Only this file can be approved on Pacing study. `preview.animaticUrl` is an optional address to play a hosted copy, and `preview.animaticInputHash` is the edit that hosted copy was made from. Update the two together. `render` never changes them. `preview.candidates` are optional hosted copies of the finished films.

## Hash scope

Brief → brief and brand. Script → brief, brand and words. Voice → all of those, casting direction and the voice file's asset record. Timing → those inputs plus media, timeline and policy. Spend → timing inputs plus the exact request and quote. Final → those inputs plus the candidate artifacts.

This is an offline review receipt, not an identity or authentication system. Browser exports are imported with `import-review`; a receipt carries the whole decision history, so current decisions are imported, exact repeats are ignored, and the others are listed with the reason. A decision is current when it was made on these exact inputs and no later decision for that stage was made on a different version. A receipt for another project, with a future date or with nothing current is refused and changes nothing. Production agents must preserve the user's actual decisions and must never fabricate approval records.

## Media and evidence

The source repository is public. Keep local media and account data in ignored `.videobase/`. `verify-assets` resolves paths and checks bytes before rendering. A generated voice must not be accepted merely because a transcription has the right words. Listen to it dry and with the picture; inspect actual delivery, accent and brand pronunciation.

Candidate checks include decode, dimensions, duration and audio sample rate. Loudness is normalized during rendering. A technical report does not certify performance, typography, humour, lip sync or visual continuity. Human review remains explicit.


## Status

status is development, in-review, approved or rejected. The workbench shows it at the top of every step. It says approved only while the final review of these exact files is current.

When an advert is rejected, set status to rejected and write why in preview.animaticNote, starting with "Rejected". That reason is shown at the top and given when filming directions are refused. A rejected advert has no filming directions, from the workbench or prompt-pack. Its films stay on the review step. The same check refuses an acted-comedy brief whose script is caption-led or has fewer than two speakers. A caption-led script is fine when the brief does not ask for acted comedy.

## Creative development

creative records alternatives, selectionReason, service truth, continuity references, rejected-cut lessons, process/result coverage and spokenClose (businessName, service, action). The chosen dialogue must match script.lines; the complete closing copy must match script.closingCopy.

Optional authorization records an explicit agent-directed-development instruction, grantedBy=user and an ISO time. It permits development, not final creative acceptance. Missing authority retains review-first behavior. Future-dated grants cannot bypass review.

policy.maxCredits is a nonnegative integer or null. Null means no project ceiling; zero disables spend. Requests still need current quotes. A stable request identity excludes volatile quote dates. generation.takeLabel names an intentional extra performance; generation.purpose identifies scene, process or result.

Timeline shots may declare role and per-profile framing rectangles. Assets may declare scriptHash; a spoken source in a creative candidate must match dialogueHash. A creative candidate requires actual video assets for process and result. Placeholders remain draft-only.

A placeholder is a shot of kind `card` whose role is setup, process or result. The workbench builds four shots for a new business, with the IDs scene, process, result and close. It keeps them in step with the ideas page while those are the only shots. An advert whose shots were arranged by hand is never rebuilt. `attach-shot` replaces a placeholder with footage, saves the clip as the asset `shot-<shot ID>`, and writes `scriptHash` for a spoken shot. Replacing that file with `import-asset` removes its `scriptHash`. The lines each take was filmed for are also kept beside the clips, in `lines-<clip hash>.json`, so an old take is still recognised after a newer one replaces it.

Brand settings support fontFamily, a verified fontAsset and per-profile sceneLogo coordinates. Fonts remain private assets. Measured end-card bounds are written next to each generated card. Media paths keep the existing workspace boundary checks.

## Caption-led visual projects

script.format can explicitly be caption-led, with no invented character lines. script.displayCopy and display captions carry the visible words, bound to the selected concept. They do not enter the spoken VTT. Dialogue projects still need actual spoken setup video before a candidate render. Both formats require produced process and result footage, an actual script-bound brand read, and separate final human review. The visual colour project is a distinct alternative; it does not complete the blocked spoken plan.

## Exact narrator identity

voice.requireExactSelectedVoice can require the selected library identity. Candidate and release checks require matching referenceVoiceId with library or existing-recording provenance, a reportUrl for the supporting record, and a recordingSHA256 equal to the attached file's hash. `attach-voice` writes these. Evidence without recordingSHA256 does not name a file, so it cannot pass. The check compares what was recorded about the file; it does not listen to it or open the supporting record. A reference recreation remains an audition even when it has the same source voice ID. Character-scene development eligibility is unchanged; it must not silently relax this final narrator requirement.

## Performance before coverage

For acted comedy, process/result video requests require an existing spoken setup video bound to the current dialogue hash. This enforces production order, not the quality of the acting or human approval. Scene requests and reference images remain possible first.

Optional preview.performanceTakes preserves compared takes and a selected-for-edit status without creating a human approval. Optional music sets an asset, start time, gain and fades; it must enter after the dialogue and reaction. The renderer mixes it at original speed.

Short lines of five words or fewer keep their measured speech rate as a listening note. Longer lines still enforce the speech-rate policy. Do not pad speech windows to evade a rate check. Draft VTT contains only narration that has an attached recording, and the pending-narrator review label sits above the actors.
