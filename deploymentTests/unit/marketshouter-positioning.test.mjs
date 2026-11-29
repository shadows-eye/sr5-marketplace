import test from "node:test";
import assert from "node:assert/strict";
import { installFoundryEnvironment } from "./_foundryStub.mjs";

const flushMicrotasks = () => new Promise((resolve) => setTimeout(resolve, 0));

test("Slice 1: updatePosition is idempotent across top-right, top-center, and bottom-left with zero redundant style writes", async () => {
    const env = installFoundryEnvironment({ position: "top-right" });
    const sidebar = env.doc.createElement("div");
    sidebar.id = "sidebar";
    sidebar.offsetWidth = 300;
    env.doc.body.appendChild(sidebar);

    const { MarketShouterApp } = await import("../../scripts/apps/marketshouter.mjs");
    const shouter = new MarketShouterApp();
    await shouter.render(true);

    const container = shouter.element.querySelector(".marketshouter-container");

    for (const pos of ["top-right", "top-center", "bottom-left"]) {
        await game.settings.set("sr5-marketplace", "marketshouterPosition", pos);
        shouter.updatePosition();
        shouter.element.styleWrites.length = 0;
        container.styleWrites.length = 0;

        for (let i = 0; i < 10; i++) {
            const mutated = shouter.updatePosition();
            assert.equal(mutated, false, `Repeated updatePosition in ${pos} must return false when unchanged`);
        }

        assert.equal(shouter.element.styleWrites.length, 0, `No redundant app style writes in ${pos}`);
        assert.equal(container.styleWrites.length, 0, `No redundant container style writes in ${pos}`);
    }

    await shouter.close();
});

test("Slice 2: schedulePositionUpdate coalesces rapid ResizeObserver and hook callbacks into one update per frame", async () => {
    const env = installFoundryEnvironment({ position: "top-right" });
    const sidebar = env.doc.createElement("div");
    sidebar.id = "sidebar";
    sidebar.offsetWidth = 300;
    env.doc.body.appendChild(sidebar);

    const { MarketShouterApp } = await import("../../scripts/apps/marketshouter.mjs");
    const shouter = new MarketShouterApp();
    await shouter.render(true);

    let updateCalls = 0;
    const origUpdate = shouter.updatePosition.bind(shouter);
    shouter.updatePosition = () => {
        updateCalls += 1;
        return origUpdate();
    };

    const container = shouter.element.querySelector(".marketshouter-container");
    container.styleWrites.length = 0;

    // Simulate 15 rapid sidebar resize events in the same frame
    for (let i = 0; i < 15; i++) {
        sidebar.offsetWidth = 32 + i;
        env.StubResizeObserver.instances.forEach((ro) => ro.trigger(sidebar));
        shouter.schedulePositionUpdate();
    }

    assert.equal(updateCalls, 0, "Position updates must be deferred/coalesced to rAF");
    env.flushAnimationFrames();
    assert.equal(updateCalls, 1, "Multiple callbacks in one frame must coalesce into a single updatePosition()");
    assert.equal(container.style.right, `${32 + 14 + 8}px`);

    await shouter.close();
});

test("Slice 3: initial render context includes exact initialPositionStyle and defers .is-positioned until next frame", async () => {
    const env = installFoundryEnvironment({ position: "top-right" });
    const sidebar = env.doc.createElement("div");
    sidebar.id = "sidebar";
    sidebar.offsetWidth = 320;
    env.doc.body.appendChild(sidebar);

    const { MarketShouterApp } = await import("../../scripts/apps/marketshouter.mjs");
    const shouter = new MarketShouterApp();
    const ctx = await shouter._prepareContext({});
    assert.match(ctx.initialPositionStyle, /right:\s*328px/, "Initial style should precompute sidebar offset before mount");

    await shouter.render(true);
    const container = shouter.element.querySelector(".marketshouter-container");
    assert.equal(container.classList.contains("is-positioned"), false, ".is-positioned must not be set on initial frame");

    env.flushAnimationFrames();
    assert.equal(container.classList.contains("is-positioned"), true, ".is-positioned enables smooth transitions after initial paint");

    await shouter.close();
});

test("Slice 4: bottom-left mode never triggers self-mutating observer loops and tracks #shadows-hud-root / #players", async () => {
    const env = installFoundryEnvironment({ position: "bottom-left", innerHeight: 900 });
    const shadowsHud = env.doc.createElement("div");
    shadowsHud.id = "shadows-hud-root";
    shadowsHud._rect = { top: 700, left: 80, width: 400, height: 180, right: 480, bottom: 880 };
    env.doc.body.appendChild(shadowsHud);

    const { MarketShouterApp } = await import("../../scripts/apps/marketshouter.mjs");
    const shouter = new MarketShouterApp();
    await shouter.render(true);
    env.flushAnimationFrames();

    // Ensure no MutationObserver observes document.body with attributes: true
    const bodyAttrObservers = env.StubMutationObserver.instances.filter((obs) =>
        obs._registrations.some((r) => r.target === env.doc.body && r.options.attributes)
    );
    assert.equal(bodyAttrObservers.length, 0, "Must not attach attribute MutationObserver on document.body");

    let scheduledCount = 0;
    const origSchedule = shouter.schedulePositionUpdate.bind(shouter);
    shouter.schedulePositionUpdate = () => {
        scheduledCount += 1;
        return origSchedule();
    };

    const container = shouter.element.querySelector(".marketshouter-container");
    // Mutating MarketShouter's own inline styles or classes must NOT schedule an update
    container.style.bottom = "199px";
    shouter.element.style.zIndex = "106";
    container.classList.add("some-test-class");
    await flushMicrotasks();
    assert.equal(scheduledCount, 0, "Self-mutations must never trigger observer callbacks");

    // Mutating #shadows-hud-root class/style DOES trigger reposition
    shadowsHud._rect = { top: 840, left: 80, width: 400, height: 40, right: 480, bottom: 880 };
    shadowsHud.classList.add("minimized");
    await flushMicrotasks();
    assert.ok(scheduledCount >= 1, "Target HUD class change should schedule position update");

    env.flushAnimationFrames();
    assert.equal(container.style.bottom, `${900 - 840 + 8}px`);

    await shouter.close();
});

test("Slice 5: opening, minimizing, maximizing, and closing Marketplace/ItemBuilder coordinates z-index without layout thrashing", async () => {
    const env = installFoundryEnvironment({ position: "top-right" });
    const { MarketShouterApp } = await import("../../scripts/apps/marketshouter.mjs");
    const shouter = new MarketShouterApp();
    await shouter.render(true);
    env.flushAnimationFrames();

    assert.equal(shouter.element.style.zIndex, "1000");

    const marketWin = env.doc.createElement("div");
    marketWin.id = "inGameMarketplace";
    marketWin.className = "sr5-marketplace";
    env.doc.body.appendChild(marketWin);
    shouter.observeWindowElement("inGameMarketplace", marketWin);
    shouter.updatePosition();

    assert.equal(shouter.element.style.zIndex, "25", "Open Marketplace lowers MarketShouter z-index to 25");

    // Minimize -> z-index restores to 1000
    marketWin.classList.add("minimized");
    await flushMicrotasks();
    env.flushAnimationFrames();
    assert.equal(shouter.element.style.zIndex, "1000", "Minimized Marketplace restores MarketShouter z-index");

    // Restore -> z-index drops back to 25
    marketWin.classList.remove("minimized");
    await flushMicrotasks();
    env.flushAnimationFrames();
    assert.equal(shouter.element.style.zIndex, "25", "Restored Marketplace lowers MarketShouter z-index");

    // Repeated call with no change writes nothing
    shouter.element.styleWrites.length = 0;
    assert.equal(shouter.updatePosition(), false);
    assert.equal(shouter.element.styleWrites.length, 0);

    // Close -> restores 1000
    marketWin.remove();
    shouter.unobserveWindowElement("inGameMarketplace");
    shouter.updatePosition();
    assert.equal(shouter.element.style.zIndex, "1000");

    // Pre-mounted ItemBuilder window before MarketShouter renders is also observed automatically
    const builderWin = env.doc.createElement("div");
    builderWin.id = "itemBuilder";
    builderWin.className = "itemBuilder";
    env.doc.body.appendChild(builderWin);
    const shouter2 = new MarketShouterApp();
    await shouter2.render(true);
    env.flushAnimationFrames();
    assert.equal(shouter2.element.style.zIndex, "25", "Pre-mounted ItemBuilder lowers MarketShouter z-index");

    builderWin.classList.add("minimized");
    await flushMicrotasks();
    env.flushAnimationFrames();
    assert.equal(shouter2.element.style.zIndex, "1000", "Minimizing pre-mounted ItemBuilder restores z-index");

    await shouter2.close();
    await shouter.close();
});
