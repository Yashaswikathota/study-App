"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");

const { loadMain, windows, flush } = require("./helpers/harness");

const { youtubeVideo, vsCodeFile } = windows;


async function startSession() {
    const harness = loadMain();
    await harness.selectSubject("Java");
    await harness.start();
    return harness;
}


test("pause keeps the session and the break is not study time", async () => {
    const h = await startSession();

    await h.tick(vsCodeFile, 60);
    await h.pause();
    await h.tick(youtubeVideo("a", "Minecraft speedrun"), 300);   // on a break
    assert.equal(h.state().isDistracted, false, "nothing tracked while paused");

    await h.resume();
    await h.tick(vsCodeFile, 40);
    await h.stop();

    assert.equal(h.requestsTo("/study-sessions/start").length, 1, "same session");
    const [stop] = h.requestsTo("/study-sessions/stop");
    assert.equal(stop.body.durationSeconds, 100);
    assert.equal(stop.body.distractionSeconds, 0);
});


test("two stops at once save once and open one report", async () => {
    const h = await startSession();

    await h.tick(youtubeVideo("a", "Minecraft speedrun"), 20);
    await Promise.all([h.stop(), h.stop()]);

    assert.equal(h.requestsTo("/study-sessions/stop").length, 1);
    assert.equal(h.app.reportWindows.length, 1);
});


test("backend down: the timer is told the session did not start", async () => {
    const h = loadMain();
    h.app.backendUp = false;

    await h.selectSubject("Java");
    await h.start();

    const errors = h.app.sentToTimer.filter(([channel]) => channel === "study-session-error");
    assert.equal(errors.length, 1);
    assert.equal(h.state().isStudySessionActive, false);
});


test("quitting mid-session saves the session before the app closes", async () => {
    const h = await startSession();

    await h.tick(youtubeVideo("a", "Minecraft speedrun"), 30);
    await h.quit();

    const stops = h.requestsTo("/study-sessions/stop");
    assert.equal(stops.length, 1, "session saved on quit");
    assert.equal(stops[0].body.durationSeconds, 30);
    assert.equal(stops[0].body.distractionSeconds, 30);
    assert.equal(h.app.quitCount, 1, "app quits after saving");
    assert.equal(h.app.reportWindows.length, 0, "no report window while quitting");
});


test("quitting with no session open quits straight away", async () => {
    const h = loadMain();

    await h.quit();

    assert.equal(h.app.quitCount, 1);
    assert.equal(h.requestsTo("/study-sessions/stop").length, 0);
});


test("each report window gets its own session data", async () => {
    const h = await startSession();
    await h.tick(vsCodeFile, 20);
    await h.stop();

    await h.start();
    await h.tick(vsCodeFile, 40);
    await h.stop();

    const [first, second] = h.app.reportWindows;
    const getReport = h.app.invokeHandlers["get-session-report"];

    assert.equal(first.destroyed, true, "older report is closed");
    assert.equal(getReport({ sender: second.webContents }).durationSeconds, 40);

    // The older window closing must not clear the newer report
    await flush();
    second.events["ready-to-show"]();
    assert.equal(second.visible, true);
});
