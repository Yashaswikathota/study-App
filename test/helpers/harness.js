"use strict";

// Loads the app's real scripts (main.js, timer.js, report.js) with
// Electron, macOS (osascript) and the Java backend replaced by fakes,
// so the app logic can be tested with plain Node: `npm test`.

const Module = require("node:module");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const ROOT = path.join(__dirname, "..", "..");


// ========================================
// FAKE CLOCK
// ========================================
// Tests move time forward with advance(seconds) instead of waiting.

let clockOffset = 0;

const RealDate = Date;

class FakeDate extends RealDate {

    constructor(...args) {

        if (args.length) {
            super(...args);
        } else {
            super(RealDate.now() + clockOffset);
        }
    }

    static now() {
        return RealDate.now() + clockOffset;
    }
}

global.Date = FakeDate;

function advance(seconds) {
    clockOffset += seconds * 1000;
}


// Let pending promises (fake fetch, AI check) settle
function flush() {
    return new Promise(resolve => setImmediate(resolve));
}


// ========================================
// LOAD A SCRIPT WITH FAKE MODULES
// ========================================

function loadScript(file, fakeModules, extraCode = "") {

    const filename = path.join(ROOT, file);

    const source =
        fs.readFileSync(filename, "utf8") + "\n" + extraCode;

    const mod = new Module(filename, module);
    mod.filename = filename;
    mod.paths = Module._nodeModulePaths(ROOT);

    // Swap in the fakes only while the script loads
    const originalLoad = Module._load;

    Module._load = function (request, ...rest) {

        if (Object.hasOwn(fakeModules, request)) {
            return fakeModules[request];
        }

        return originalLoad.call(this, request, ...rest);
    };

    try {
        mod._compile(source, filename);
    } finally {
        Module._load = originalLoad;
    }

    return mod.exports;
}


function silenceConsole() {

    const original = {
        log: console.log,
        error: console.error
    };

    console.log = () => {};
    console.error = () => {};

    return () => Object.assign(console, original);
}


// ========================================
// WINDOWS THE FAKE macOS CAN REPORT
// ========================================

const windows = {

    vsCodeFile: {
        app: "Code",
        title: "Main.java",
        url: ""
    },

    // VS Code's process is also called "Electron" on this Mac
    vsCodeAsElectron: {
        app: "Electron",
        title: "Main.java - STUDY-APP",
        url: ""
    },

    // Clicking the character window. macOS gives no usable title.
    characterWindow: {
        app: "Electron",
        title: "",
        url: ""
    },

    youtubeVideo(id, title) {
        return {
            app: "Google Chrome",
            title: `${title} - YouTube`,
            url: `https://www.youtube.com/watch?v=${id}`
        };
    },

    youtubeShorts: {
        app: "Google Chrome",
        title: "Shorts - YouTube",
        url: "https://www.youtube.com/shorts/abc"
    }
};


// ========================================
// MAIN PROCESS (main.js)
// ========================================

// options.ai: "down" (503, like no API key) or a function
//             (title) => true/false for "related"
function loadMain(options = {}) {

    const ai = options.ai ?? "down";

    const app = {
        ipcHandlers: {},
        invokeHandlers: {},
        appListeners: {},
        sentToCharacter: [],
        sentToTimer: [],
        requests: [],
        reportWindows: [],
        quitCount: 0,
        backendUp: true,
        // Seconds since the last keyboard/mouse input (fake powerMonitor)
        idleSeconds: 0,
        front: windows.vsCodeFile
    };


    let nextContentsId = 1;

    class FakeBrowserWindow {

        constructor(opts = {}) {

            this.opts = opts;
            this.events = {};
            this.destroyed = false;
            this.visible = false;
            this.focused = false;

            const sent = [];
            this.sent = sent;

            this.webContents = {
                id: nextContentsId++,
                send: (channel, payload) => sent.push([channel, payload])
            };

            if (opts.isReport !== false) {
                app.reportWindows.push(this);
            }
        }

        static fromWebContents() {
            return null;
        }

        loadFile() {}

        once(event, handler) {
            this.events[event] = handler;
        }

        on(event, handler) {
            this.events[event] = handler;
        }

        isDestroyed() {
            return this.destroyed;
        }

        isFocused() {
            return this.focused;
        }

        isVisible() {
            return this.visible;
        }

        show() {
            this.visible = true;
        }

        hide() {
            this.visible = false;
        }

        focus() {}

        close() {
            this.destroyed = true;
            this.events.closed?.();
        }
    }


    const characterWindow = new FakeBrowserWindow({ isReport: false });
    characterWindow.webContents.send =
        (channel, payload) => app.sentToCharacter.push([channel, payload]);

    const timerWindow = new FakeBrowserWindow({ isReport: false });
    timerWindow.webContents.send =
        (channel, payload) => app.sentToTimer.push([channel, payload]);


    const electron = {

        app: {
            disableHardwareAcceleration() {},
            getPath: () => os.tmpdir(),
            whenReady: () => new Promise(() => {}),

            on(event, handler) {
                (app.appListeners[event] ??= []).push(handler);
            },

            // Like Electron: "before-quit" can cancel the quit
            quit() {

                const event = {
                    defaultPrevented: false,
                    preventDefault() {
                        this.defaultPrevented = true;
                    }
                };

                for (const handler of app.appListeners["before-quit"] ?? []) {
                    handler(event);
                }

                if (!event.defaultPrevented) {
                    app.quitCount++;
                }
            }
        },

        BrowserWindow: FakeBrowserWindow,

        screen: {
            getPrimaryDisplay: () => ({
                workArea: { x: 0, y: 0, width: 1440, height: 900 },
                workAreaSize: { width: 1440, height: 900 }
            })
        },

        ipcMain: {
            on: (channel, handler) => { app.ipcHandlers[channel] = handler; },
            handle: (channel, handler) => { app.invokeHandlers[channel] = handler; }
        },

        powerMonitor: {
            getSystemIdleTime: () => app.idleSeconds
        }
    };


    // osascript: report whichever window the test put in front
    const childProcess = {
        execFile: (_cmd, _args, _opts, callback) => {
            const w = app.front;
            callback(null, `${w.app}|||${w.title}|||${w.url}`);
        }
    };


    let nextSessionId = 100;

    global.fetch = async (url, init = {}) => {

        const body = init.body ? JSON.parse(init.body) : null;
        const route = url.replace("http://localhost:8080/api", "");

        app.requests.push({ route, body });

        if (!app.backendUp) {
            throw new TypeError("fetch failed");
        }

        const json = (status, data) => ({
            ok: status < 400,
            status,
            json: async () => data
        });

        if (route === "/video-check") {
            return ai === "down"
                ? json(503, { status: 503 })
                : json(200, { related: ai(body.title) });
        }

        if (route === "/study-sessions/start") {
            return json(200, {
                id: nextSessionId++,
                subject: body.subject,
                startedAt: new Date().toISOString()
            });
        }

        if (route === "/study-sessions/stop") {
            return json(200, {
                id: body.sessionId,
                durationSeconds: body.durationSeconds,
                distractionSeconds: body.distractionSeconds,
                focusedSeconds: body.durationSeconds - body.distractionSeconds,
                completed: true
            });
        }

        if (/^\/study-sessions\/\d+\/activity$/.test(route)) {
            return json(200, { id: Number(route.split("/")[2]) });
        }

        return json(404, {});
    };


    const restoreConsole = silenceConsole();

    let main;

    try {
        main = loadScript(
            "main.js",
            {
                electron,
                "node:child_process": childProcess
            },
            // Test access to main.js internals (not used by the app)
            `module.exports = {
                monitorStudySession,
                matchesSubject,
                classifyActivity,
                __setWindows(timer, character) {
                    timerWindow = timer;
                    totoroWindow = character;
                },
                __state() {
                    return {
                        isStudySessionActive,
                        isDistracted,
                        isSad,
                        isAway,
                        isAwaySleeping,
                        pendingVideo,
                        currentSession
                    };
                }
            };`
        );
    } finally {
        restoreConsole();
    }

    main.__setWindows(timerWindow, characterWindow);


    // ---------- helpers for tests ----------

    // Run one monitor check with `window` in front, then let
    // `seconds` pass. Clicking the character focuses its window.
    async function tick(window, seconds = 1) {

        app.front = window;
        characterWindow.focused = (window === windows.characterWindow);

        const restore = silenceConsole();

        try {
            await main.monitorStudySession();
            await flush();
        } finally {
            restore();
        }

        advance(seconds);
    }

    async function quietly(fn) {

        const restore = silenceConsole();

        try {
            const result = await fn();
            await flush();
            return result;
        } finally {
            restore();
        }
    }

    return {
        app,
        main,
        tick,

        selectSubject: subject =>
            quietly(() => app.ipcHandlers["subject-selected"]({ sender: {} }, subject)),

        start: () => quietly(() => app.ipcHandlers["study-session-start"]()),
        stop: () => quietly(() => app.ipcHandlers["study-session-stop"]()),
        pause: () => quietly(() => app.ipcHandlers["study-session-pause"]()),
        resume: () => quietly(() => app.ipcHandlers["study-session-resume"]()),
        answer: value => quietly(() => app.ipcHandlers["video-check-answer"]({}, value)),

        quit: () => quietly(async () => {
            app.quitCount = 0;
            electron.app.quit();
            // let the save on quit finish and quit again
            for (let i = 0; i < 5; i++) await flush();
        }),

        state: () => main.__state(),

        characterStates: () =>
            app.sentToCharacter
                .filter(([channel]) => channel === "character-state")
                .map(([, state]) => state),

        lastCharacterState() {
            return this.characterStates().at(-1);
        },

        // Let `seconds` pass with no keyboard/mouse input
        idle(seconds) {
            advance(seconds);
            app.idleSeconds += seconds;
        },

        // The user moves the mouse or presses a key now
        input() {
            app.idleSeconds = 0;
        },

        awayQuestionShowing() {
            const last = app.sentToCharacter
                .filter(([channel]) => channel.startsWith("away-check"))
                .at(-1);
            return last?.[0] === "away-check";
        },

        questionShowing() {
            const last = app.sentToCharacter
                .filter(([channel]) => channel.startsWith("video-check"))
                .at(-1);
            return last?.[0] === "video-check";
        },

        requestsTo: route =>
            app.requests.filter(r =>
                route instanceof RegExp ? route.test(r.route) : r.route === route),

        distractionSeconds: () => main.__state().currentSession.distractionSeconds
    };
}


// ========================================
// FAKE DOM FOR timer.js / report.js
// ========================================

function fakeDocument(initialValues = {}) {

    const elements = {};

    const element = id => elements[id] ??= {
        id,
        textContent: "",
        value: initialValues[id] ?? "",
        style: {},
        classList: { add() {}, remove() {} },
        listeners: {},
        addEventListener(type, handler) {
            this.listeners[type] = handler;
        }
    };

    return {
        elements,
        document: {
            getElementById: element,
            querySelector: () => element("__root")
        }
    };
}


function loadTimer() {

    const { elements, document } = fakeDocument({ timerMinutes: "1" });

    const sent = [];
    const listeners = {};

    let intervalCallback = null;

    global.document = document;
    global.setInterval = callback => { intervalCallback = callback; return 1; };
    global.clearInterval = () => { intervalCallback = null; };

    const ipcRenderer = {
        send: (...args) => sent.push(args),
        on: (channel, handler) => { listeners[channel] = handler; }
    };

    const restore = silenceConsole();

    try {
        loadScript("timer.js", { electron: { ipcRenderer } });
    } finally {
        restore();
    }

    return {
        elements,
        sent,
        click: id => {
            const r = silenceConsole();
            try { elements[id].listeners.click(); } finally { r(); }
        },
        runSeconds: n => {
            const r = silenceConsole();
            try {
                for (let i = 0; i < n && intervalCallback; i++) intervalCallback();
            } finally { r(); }
        },
        receive: (channel, payload) => {
            const r = silenceConsole();
            try { listeners[channel]({}, payload); } finally { r(); }
        }
    };
}


async function loadReport(session) {

    const { elements, document } = fakeDocument();

    global.document = document;

    const ipcRenderer = {
        send() {},
        on() {},
        invoke: async channel =>
            channel === "get-session-report" ? session : undefined
    };

    const restore = silenceConsole();

    try {
        loadScript("report.js", { electron: { ipcRenderer } });
        await flush();
    } finally {
        restore();
    }

    return { elements };
}


module.exports = {
    advance,
    flush,
    windows,
    loadMain,
    loadTimer,
    loadReport
};
