"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");

const { loadMain, windows } = require("./helpers/harness");

const { youtubeVideo, vsCodeFile, vsCodeAsElectron, characterWindow, youtubeShorts } = windows;


async function startSession(options) {
    const harness = loadMain(options);
    await harness.selectSubject("Java");
    await harness.start();
    return harness;
}


test("opening a non-matching video: confused at once, then the question", async () => {
    const h = await startSession();
    const video = youtubeVideo("a", "Minecraft speedrun");

    await h.tick(video);
    assert.equal(h.lastCharacterState(), "confused");
    assert.equal(h.state().isDistracted, true);

    await h.tick(video);
    assert.equal(h.questionShowing(), true);
    assert.equal(h.lastCharacterState(), "confused");
});


test("answering No: stays confused, whole time on the video counts", async () => {
    const h = await startSession();
    const video = youtubeVideo("a", "Minecraft speedrun");

    await h.tick(video, 1);
    await h.tick(video, 2);
    await h.tick(characterWindow, 1);           // clicking the bubble
    const before = h.characterStates().length;
    await h.answer("distraction");

    assert.equal(h.questionShowing(), false);
    assert.equal(h.state().isDistracted, true);

    await h.tick(characterWindow, 1);           // still on the character window
    await h.tick(video, 5);                     // back to watching

    assert.ok(!h.characterStates().slice(before).includes("working"),
        "character must not switch to coding after No");
    assert.equal(h.lastCharacterState(), "confused");

    await h.tick(vsCodeFile);
    assert.equal(h.lastCharacterState(), "working");
    assert.equal(h.distractionSeconds(), 10);    // 1 + 2 + 1 + 1 + 5
    assert.equal(h.requestsTo(/\/activity$/).length, 1, "one YouTube visit");
});


test("answering Yes: coding, nothing counted, no visit", async () => {
    const h = await startSession();
    const video = youtubeVideo("b", "Kafka for beginners");

    await h.tick(video, 1);
    await h.tick(video, 3);
    await h.tick(characterWindow, 1);
    await h.answer("study");

    assert.equal(h.lastCharacterState(), "working");
    assert.equal(h.state().isDistracted, false);

    await h.tick(video, 10);
    await h.tick(vsCodeFile);

    assert.equal(h.distractionSeconds(), 0);
    assert.equal(h.requestsTo(/\/activity$/).length, 0);
});


test("a title matching the subject is never a distraction", async () => {
    const h = await startSession();

    await h.tick(youtubeVideo("c", "Java Streams Tutorial"), 10);
    await h.tick(vsCodeFile);

    assert.ok(!h.characterStates().includes("confused"));
    assert.equal(h.questionShowing(), false);
    assert.equal(h.distractionSeconds(), 0);
});


test("a video answered No is a distraction next time without asking", async () => {
    const h = await startSession();
    const video = youtubeVideo("a", "Minecraft speedrun");

    await h.tick(video);
    await h.tick(video);
    await h.answer("distraction");
    await h.tick(vsCodeFile);

    const questionsBefore = h.app.sentToCharacter.filter(([c]) => c === "video-check").length;
    await h.tick(video, 4);

    assert.equal(h.lastCharacterState(), "confused");
    assert.equal(
        h.app.sentToCharacter.filter(([c]) => c === "video-check").length,
        questionsBefore,
        "must not ask again"
    );
});


test("Shorts: confused and counted, no question", async () => {
    const h = await startSession();

    await h.tick(youtubeShorts, 5);
    assert.equal(h.lastCharacterState(), "confused");
    assert.equal(h.questionShowing(), false);

    await h.tick(vsCodeFile);
    assert.equal(h.distractionSeconds(), 5);
});


test("leaving without answering counts as a distraction", async () => {
    const h = await startSession();
    const video = youtubeVideo("e", "Travel vlog");

    await h.tick(video, 1);
    await h.tick(video, 6);
    await h.tick(vsCodeFile);

    assert.equal(h.distractionSeconds(), 7);
    assert.equal(h.questionShowing(), false);
    assert.equal(h.lastCharacterState(), "working");
    assert.equal(h.requestsTo(/\/activity$/).length, 1);
});


test("VS Code (also named Electron) still means back to work", async () => {
    const h = await startSession();

    await h.tick(youtubeVideo("a", "Minecraft speedrun"), 4);
    await h.tick(vsCodeAsElectron);

    assert.equal(h.lastCharacterState(), "working");
    assert.equal(h.state().isDistracted, false);
});


test("AI says related: coding, time not counted, no question", async () => {
    const h = await startSession({ ai: title => title === "Spring Boot crash course" });
    const video = youtubeVideo("f", "Spring Boot crash course");

    await h.tick(video, 1);
    assert.equal(h.lastCharacterState(), "confused", "confused while the AI checks");

    await h.tick(video, 5);
    await h.tick(vsCodeFile);

    assert.equal(h.distractionSeconds(), 0);
    assert.equal(h.questionShowing(), false);
});


test("AI says unrelated: the user is still asked", async () => {
    const h = await startSession({ ai: () => false });
    const video = youtubeVideo("g", "Minecraft let's play");

    await h.tick(video);
    await h.tick(video);

    assert.equal(h.questionShowing(), true);
    assert.equal(h.lastCharacterState(), "confused");
});
