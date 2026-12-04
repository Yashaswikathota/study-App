"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");

const { loadTimer, loadReport } = require("./helpers/harness");


const lastSent = timer => timer.sent.at(-1)?.[0];


test("a new session can start after a timer finishes", () => {
    const timer = loadTimer();

    timer.click("startTimer");
    assert.equal(lastSent(timer), "study-session-start");

    timer.runSeconds(60);
    assert.equal(timer.elements.statusText.textContent, "Session complete");
    assert.ok(timer.sent.some(([channel]) => channel === "study-session-stop"));

    timer.click("startTimer");
    assert.equal(lastSent(timer), "study-session-start", "a new session, not resume");
    assert.equal(timer.elements.timerDisplay.textContent, "01:00");

    timer.runSeconds(1);
    assert.equal(timer.elements.timerDisplay.textContent, "00:59", "did not end instantly");
});


test("Start after Pause resumes the same session", () => {
    const timer = loadTimer();

    timer.click("startTimer");
    timer.runSeconds(10);
    timer.click("pauseTimer");
    assert.equal(lastSent(timer), "study-session-pause");

    timer.click("startTimer");
    assert.equal(lastSent(timer), "study-session-resume");
    assert.equal(timer.elements.timerDisplay.textContent, "00:50");
});


test("backend error stops the countdown and shows why", () => {
    const timer = loadTimer();

    timer.click("startTimer");
    timer.runSeconds(3);
    timer.receive("study-session-error", "Backend not running. Start it, then press Start.");

    assert.equal(timer.elements.statusText.textContent, "Backend not running. Start it, then press Start.");
    assert.equal(timer.elements.timerDisplay.textContent, "01:00");

    timer.runSeconds(5);
    assert.equal(timer.elements.timerDisplay.textContent, "01:00", "countdown stopped");
});


test("report shows the session it asks for", async () => {
    const { elements } = await loadReport({
        subject: "java",
        durationSeconds: 59,
        focusedSeconds: 5,
        distractionSeconds: 54,
        youtubeVisits: 2,
        pauseCount: 3
    });

    assert.equal(elements.reportSubject.textContent, "java");
    assert.equal(elements.reportDuration.textContent, "59s");
    assert.equal(elements.reportFocused.textContent, "5s");
    assert.equal(elements.reportDistracted.textContent, "54s");
    assert.equal(elements.reportYoutube.textContent, 2);
    assert.equal(elements.focusScore.textContent, "8%");
    assert.equal(elements.reportPauses.textContent, 3);
});
