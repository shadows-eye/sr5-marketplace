import test from "node:test";
import assert from "node:assert/strict";
import { installFoundryEnvironment } from "./_foundryStub.mjs";

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test("Slice 1: reading basket for MarketShouter never writes back to user flags even when shop prices differ", async () => {
    const env = installFoundryEnvironment({
        fromUuid: async (uuid) => {
            if (uuid === "Actor.shop1") {
                return {
                    uuid: "Actor.shop1",
                    name: "Fixer Shop",
                    img: "icons/shop.png",
                    findInventoryItem: (itemUuid) => [
                        "inv1",
                        { sellPrice: { value: 999 }, availability: { value: "12R" } }
                    ]
                };
            }
            return null;
        }
    });

    game.user.flags["sr5-marketplace"].basket = {
        shopActorUuid: "Actor.shop1",
        shoppingCartItems: [
            { itemUuid: "Item.1", cost: 100, availability: "4R", buyQuantity: 1 }
        ]
    };

    const { BasketService } = await import("../../scripts/services/basketService.mjs");
    const { MarketShouterApp } = await import("../../scripts/apps/marketshouter.mjs");

    const basketService = new BasketService();
    const readOnlyBasket = await basketService.getBasket(null, { readOnly: true });
    assert.equal(readOnlyBasket.shoppingCartItems.length, 1);
    assert.equal(env.setFlagCalls.length, 0, "getBasket(..., { readOnly: true }) must never call setFlag");

    assert.equal(basketService.getBasketItemCount(), 1);
    assert.equal(env.setFlagCalls.length, 0, "getBasketItemCount() must never call setFlag");

    const shouter = new MarketShouterApp();
    const ctx = await shouter._prepareContext({});
    assert.equal(ctx.itemCount, 1);
    assert.equal(env.setFlagCalls.length, 0, "MarketShouterApp._prepareContext() must never call setFlag");

    await shouter.close();
});

test("Slice 2: MarketShouter hook filters ignore other players' tokens and unrelated moves", async () => {
    installFoundryEnvironment();
    const { MarketShouterApp } = await import("../../scripts/apps/marketshouter.mjs");

    const myTokenDoc = { id: "tok-mine", actor: { type: "character" } };
    const otherPlayerTokenDoc = { id: "tok-other", actor: { type: "character" } };
    const shopTokenDoc = { id: "tok-shop", actor: { type: "sr5-marketplace.shop" } };

    canvas.tokens.controlled = [{ document: myTokenDoc }];
    canvas.scene.regions = [];

    // Scene has NO shop regions -> moving tokens should not refresh MarketShouter
    assert.equal(MarketShouterApp.shouldRefreshForTokenUpdate(myTokenDoc, { x: 100 }), false);
    assert.equal(MarketShouterApp.shouldRefreshForTokenUpdate(otherPlayerTokenDoc, { x: 200 }), false);

    // Scene has a shop region -> ignore unrelated moves and other player tokens; allow controlled/shop moves
    canvas.scene.regions = [{ flags: { "sr5-marketplace": { shopActorUuid: "Actor.shop1" } }, tokens: new Set() }];
    assert.equal(MarketShouterApp.shouldRefreshForTokenUpdate(otherPlayerTokenDoc, { x: 200 }), false);
    assert.equal(MarketShouterApp.shouldRefreshForTokenUpdate(myTokenDoc, { rotation: 45 }), false);
    assert.equal(MarketShouterApp.shouldRefreshForTokenUpdate(myTokenDoc, { x: 200 }), true);
    assert.equal(MarketShouterApp.shouldRefreshForTokenUpdate(shopTokenDoc, { y: 300 }), true);

    // Token lifecycle (create/delete) ignores other players' non-shop tokens
    assert.equal(MarketShouterApp.shouldRefreshForTokenLifecycle(otherPlayerTokenDoc), false);
    assert.equal(MarketShouterApp.shouldRefreshForTokenLifecycle(myTokenDoc), true);
    assert.equal(MarketShouterApp.shouldRefreshForTokenLifecycle(shopTokenDoc), true);

    // User flag updates: player ignores other user's basket, GM observes all baskets
    game.user.isGM = false;
    assert.equal(
        MarketShouterApp.shouldRefreshForUserUpdate({ id: "user-other" }, { flags: { "sr5-marketplace": { basket: {} } } }),
        false
    );
    assert.equal(
        MarketShouterApp.shouldRefreshForUserUpdate({ id: "user-1" }, { flags: { "sr5-marketplace": { basket: {} } } }),
        true
    );
    assert.equal(
        MarketShouterApp.shouldRefreshForUserUpdate({ id: "user-1" }, { name: "Renamed" }),
        false
    );
    game.user.isGM = true;
    assert.equal(
        MarketShouterApp.shouldRefreshForUserUpdate({ id: "user-other" }, { flags: { "sr5-marketplace": { basket: {} } } }),
        true
    );
});

test("Slice 3: rapid bursts coalesce and skip re-renders when visible state is unchanged, but update when state genuinely changes", async () => {
    installFoundryEnvironment();
    const { MarketShouterApp } = await import("../../scripts/apps/marketshouter.mjs");

    const shouter = new MarketShouterApp();
    await shouter.render(true);
    assert.equal(shouter.renderCount, 1);

    // Burst of 20 refresh triggers with identical visible state -> 0 extra renders
    for (let i = 0; i < 20; i++) {
        shouter.scheduleRefresh({ delayMs: 20 });
    }
    await wait(50);
    assert.equal(shouter.renderCount, 1, "Unchanged visible state must not re-render");

    // Burst of 20 refresh triggers ending with a genuine itemCount change -> coalesces to 1 extra render
    for (let i = 0; i < 20; i++) {
        game.user.flags["sr5-marketplace"].basket = {
            shoppingCartItems: i === 19 ? [{ itemUuid: "Item.1" }, { itemUuid: "Item.2" }] : [{ itemUuid: "Item.1" }]
        };
        shouter.scheduleRefresh({ delayMs: 20 });
    }
    await wait(50);
    assert.equal(shouter.renderCount, 2, "Rapid burst with genuine state change must coalesce to a single render");

    // Genuine factory token addition updates showItemBuilder
    canvas.tokens.placeables = [{ actor: { type: "sr5-marketplace.shop", system: { shop: { isFactory: true } } } }];
    shouter.scheduleRefresh({ delayMs: 20 });
    await wait(50);
    assert.equal(shouter.renderCount, 3, "Factory presence change must trigger render");

    // Genuine pendingCount change (GM) triggers render
    game.user.isGM = true;
    let pending = 2;
    game.sr5marketplace.api.marketplace.getPendingRequestCount = () => pending;
    shouter.scheduleRefresh({ delayMs: 20 });
    await wait(50);
    assert.equal(shouter.renderCount, 4, "GM pending count change must trigger render");

    // Genuine custom button visibility change triggers render
    let showBtn = true;
    MarketShouterApp.registeredButtons.set("test-btn", { id: "test-btn", title: "Test", visible: () => showBtn });
    shouter.scheduleRefresh({ delayMs: 20 });
    await wait(50);
    assert.equal(shouter.renderCount, 5, "Custom button visibility addition must trigger render");
    showBtn = false;
    shouter.scheduleRefresh({ delayMs: 20 });
    await wait(50);
    assert.equal(shouter.renderCount, 6, "Custom button hiding must trigger render");
    MarketShouterApp.registeredButtons.delete("test-btn");

    // Genuine shop region entry triggers render
    const controlledDoc = { id: "tok-c" };
    canvas.tokens.controlled = [{ document: controlledDoc }];
    canvas.scene.regions = [{ flags: { "sr5-marketplace": { shopActorUuid: "Actor.shop2" } }, tokens: new Set([controlledDoc]) }];
    shouter.scheduleRefresh({ delayMs: 20 });
    await wait(50);
    assert.equal(shouter.renderCount, 7, "Entering shop region must trigger render");

    await shouter.close();
});
