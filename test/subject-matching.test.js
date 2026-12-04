"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");

const { loadMain, windows } = require("./helpers/harness");

const { main } = loadMain();


test("subject must appear as a whole word", () => {
    assert.equal(main.matchesSubject("Java Streams Tutorial", "Java"), true);
    assert.equal(main.matchesSubject("Learn JAVA in 1 hour", "Java"), true);
    assert.equal(main.matchesSubject("JavaScript for Beginners", "Java"), false);
});

test("subjects with symbols match", () => {
    assert.equal(main.matchesSubject("C++ in 100 seconds", "C++"), true);
});

test("multi-word subject needs every word, in any order", () => {
    assert.equal(main.matchesSubject("Structures and data explained", "Data Structures"), true);
    assert.equal(main.matchesSubject("Big Data explained", "Data Structures"), false);
});

test("Shorts and the home page are distractions", () => {
    assert.equal(main.classifyActivity(windows.youtubeShorts, "Java").kind, "distraction");
    assert.equal(
        main.classifyActivity(
            { app: "Google Chrome", title: "YouTube", url: "https://www.youtube.com/" },
            "Java"
        ).kind,
        "distraction"
    );
});

test("a YouTube search for the subject counts as study", () => {
    const search = {
        app: "Google Chrome",
        title: "java streams - YouTube",
        url: "https://www.youtube.com/results?search_query=java+streams"
    };
    assert.equal(main.classifyActivity(search, "Java").kind, "study");
});

test("browsers without URL access are classified by title", () => {
    const firefox = {
        app: "Firefox",
        title: "Java OOP explained - YouTube — Mozilla Firefox",
        url: ""
    };
    assert.equal(main.classifyActivity(firefox, "Java").kind, "study");
});

test("anything that is not YouTube is focus", () => {
    assert.equal(main.classifyActivity(windows.vsCodeFile, "Java").kind, "focus");
    const googleSearch = {
        app: "Google Chrome",
        title: "java streams - Google Search",
        url: "https://www.google.com/search?q=java"
    };
    assert.equal(main.classifyActivity(googleSearch, "Java").kind, "focus");
});
