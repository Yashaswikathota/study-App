"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");

const { loadMain, windows } = require("./helpers/harness");

const { vsCodeFile, youtubeVideo } = windows;

const timerWindowInFront = { app: "Electron", title: "Study Timer", url: "" };


async function startSession() {
    const harness = loadMain();
    await harness.selectSubject("Java");
    await harness.start();
    await harness.tick(vsCodeFile, 0);
    return harness;
}


test("under 5 minutes without input is not away", async () => {
    const h = await startSession();

    h.idle(299);
    await h.tick(vsCodeFile, 0);

    assert.equal(h.state().isAway, false);
    assert.equal(h.awayQuestionShowing(), false);
});


test("5 minutes without input: confused and asks if you are away", async () => {
    const h = await startSession();

    h.idle(300);
    await h.tick(vsCodeFile, 0);

    assert.equal(h.state().isAway, true);
    assert.equal(h.lastCharacterState(), "confused");
    assert.equal(h.awayQuestionShowing(), true);
});


test("3 minutes after the question: sleeping", async () => {
    const h = await startSession();

    h.idle(300);
    await h.tick(vsCodeFile, 0);            // question asked

    h.idle(179);
    await h.tick(vsCodeFile, 0);
    assert.notEqual(h.lastCharacterState(), "sleeping", "not before 3 minutes");

    h.idle(1);
    await h.tick(vsCodeFile, 0);
    assert.equal(h.lastCharacterState(), "sleeping");
    assert.equal(h.state().isAwaySleeping, true);
});


test("back: all away time counts as distraction, from the last input", async () => {
    const h = await startSession();

    h.idle(300);
    await h.tick(vsCodeFile, 0);            // away
    h.idle(420);                            // 12 minutes without input in total
    await h.tick(vsCodeFile, 0);            // sleeping

    h.input();                              // back
    await h.tick(vsCodeFile, 0);

    assert.equal(h.state().isAway, false);
    assert.equal(h.awayQuestionShowing(), false, "bubble closes by itself");
    assert.equal(h.lastCharacterState(), "working");
    assert.equal(h.distractionSeconds(), 720);
});


test("walking away with the timer window in front still counts", async () => {
    const h = await startSession();

    await h.tick(timerWindowInFront, 0);
    h.idle(360);
    await h.tick(timerWindowInFront, 0);

    assert.equal(h.state().isAway, true);
});


test("watching a study video without input is not away", async () => {
    const h = await startSession();
    const tutorial = youtubeVideo("j", "Java Streams Tutorial");

    await h.tick(tutorial, 0);
    h.idle(900);
    await h.tick(tutorial, 0);

    assert.equal(h.state().isAway, false);
    assert.equal(h.distractionSeconds(), 0);
});


test("a YouTube distraction is not counted twice while idle", async () => {
    const h = await startSession();
    const video = youtubeVideo("m", "Minecraft speedrun");

    await h.tick(video, 0);
    h.idle(600);
    await h.tick(video, 0);
    assert.equal(h.state().isAway, false, "already a distraction");

    h.input();
    await h.tick(vsCodeFile, 0);
    assert.equal(h.distractionSeconds(), 600);
});


test("paused: idle time is ignored", async () => {
    const h = await startSession();

    await h.pause();
    h.idle(900);
    await h.tick(vsCodeFile, 0);

    assert.equal(h.state().isAway, false);
    assert.equal(h.distractionSeconds(), 0);
});


test("clicking Pause while away counts the away time up to the pause", async () => {
    const h = await startSession();

    h.idle(400);
    await h.tick(vsCodeFile, 0);            // away
    h.input();                              // the click on Pause
    await h.pause();

    assert.equal(h.state().isAway, false);
    assert.equal(h.awayQuestionShowing(), false);
    assert.equal(h.distractionSeconds(), 400);
});


test("timer ending while away: away time saved, bubble closed", async () => {
    const h = await startSession();

    h.idle(300);
    await h.tick(vsCodeFile, 0);
    h.idle(60);
    await h.stop();

    const [stop] = h.requestsTo("/study-sessions/stop");
    assert.equal(stop.body.distractionSeconds, 360);
    assert.equal(h.awayQuestionShowing(), false);
});


test("each Pause click is counted and saved with the session", async () => {
    const h = await startSession();

    await h.pause();
    await h.resume();
    await h.pause();
    await h.resume();
    await h.stop();

    const [stop] = h.requestsTo("/study-sessions/stop");
    assert.equal(stop.body.pauseCount, 2);

    await h.start();
    await h.stop();
    const second = h.requestsTo("/study-sessions/stop")[1];
    assert.equal(second.body.pauseCount, 0, "a new session starts at 0");
});
