/**
 * @fileoverview Quench integration tests for MarketShouter reactivity,
 * positioning idempotency, expand/collapse hysteresis, and renderTemplate migration.
 */

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function registerMarketShouterBatch(quench) {
    quench.registerBatch(
        "sr5marketplace.marketshouter",
        function (context) {
            const { describe, it, assert, beforeEach, afterEach } = context;

            let shouter;
            let originalSetFlag;
            let originalBasketFlag;
            let setFlagCalls = [];

            beforeEach(() => {
                shouter = foundry.applications.instances.get("marketshouter");
                setFlagCalls = [];
                originalSetFlag = game.user.setFlag.bind(game.user);
                originalBasketFlag = foundry.utils.deepClone(game.user.getFlag("sr5-marketplace", "basket"));
            });

            afterEach(async () => {
                if (originalSetFlag) {
                    game.user.setFlag = originalSetFlag;
                }
                if (shouter?.element) {
                    const container = shouter.element.querySelector(".marketshouter-container");
                    const input = shouter.element.querySelector(".marketshouter-search");
                    if (input) input.value = "";
                    shouter.searchQuery = "";
                    shouter._resultsVisible = false;
                    shouter._isHovered = false;
                    shouter._isFocused = false;
                    shouter._cancelCollapseTimer?.();
                    shouter._setExpanded?.(false);
                    container?.classList.remove("is-expanded");
                    shouter.element.querySelector(".marketshouter-results")?.classList.add("is-hidden");
                    shouter.element.querySelector(".marketshouter-clear-btn")?.classList.add("is-hidden");
                }
                if (originalBasketFlag === undefined) {
                    await game.user.unsetFlag("sr5-marketplace", "basket");
                } else {
                    await game.user.setFlag("sr5-marketplace", "basket", originalBasketFlag);
                }
                await shouter?.render?.({ force: true });
            });

            describe("MarketShouter Read-Only Context & Render Debouncing", () => {
                it("performs zero user flag writes during MarketShouter context preparation", async () => {
                    assert.isOk(shouter, "MarketShouter instance should exist");
                    game.user.setFlag = async (scope, key, value) => {
                        setFlagCalls.push({ scope, key, value });
                        return originalSetFlag(scope, key, value);
                    };

                    const count = shouter.basketService.getBasketItemCount();
                    assert.isNumber(count);
                    await shouter._prepareContext({});
                    assert.equal(setFlagCalls.length, 0, "MarketShouter must never write user flags during render/context prep");
                });

                it("skips full re-renders on unchanged state when scheduleRefresh is burst-called", async () => {
                    assert.isOk(shouter?.rendered, "MarketShouter should be rendered");
                    let renderCalls = 0;
                    const origRender = shouter.render.bind(shouter);
                    shouter.render = async (opts) => {
                        renderCalls += 1;
                        return origRender(opts);
                    };

                    try {
                        for (let i = 0; i < 10; i++) {
                            shouter.scheduleRefresh({ delayMs: 20 });
                        }
                        await wait(60);
                        assert.equal(renderCalls, 0, "Unchanged state bursts must trigger zero re-renders");
                    } finally {
                        shouter.render = origRender;
                    }
                });
            });

            describe("MarketShouter Idempotent Positioning", () => {
                it("produces zero style mutations on repeated updatePosition() calls", () => {
                    assert.isOk(shouter?.rendered, "MarketShouter should be rendered");
                    shouter.updatePosition();
                    const secondCallMutated = shouter.updatePosition();
                    const thirdCallMutated = shouter.updatePosition();
                    assert.isFalse(secondCallMutated, "Second updatePosition() with unchanged layout must not mutate DOM");
                    assert.isFalse(thirdCallMutated, "Third updatePosition() with unchanged layout must not mutate DOM");
                });
            });

            describe("MarketShouter Expand/Collapse Stability & State Preservation", () => {
                it("maintains .is-expanded across brief pointer leave/enter hysteresis and preserves search input across badge updates", async () => {
                    assert.isOk(shouter?.rendered, "MarketShouter should be rendered");
                    const container = shouter.element.querySelector(".marketshouter-container");
                    const searchInput = shouter.element.querySelector(".marketshouter-search");
                    assert.isOk(container, ".marketshouter-container should exist");
                    assert.isOk(searchInput, ".marketshouter-search should exist");

                    shouter._onPointerEnter();
                    assert.isTrue(container.classList.contains("is-expanded"), "Container should expand on pointerenter");

                    shouter._onPointerLeave();
                    await wait(30);
                    shouter._onPointerEnter();
                    assert.isTrue(container.classList.contains("is-expanded"), "Hysteresis should keep container expanded");

                    searchInput.focus();
                    searchInput.value = "ares";
                    shouter.searchQuery = "ares";

                    const currentBasket = foundry.utils.deepClone(originalBasketFlag || { shoppingCartItems: [] });
                    currentBasket.shoppingCartItems = [...(currentBasket.shoppingCartItems || []), { itemUuid: "Item.quenchTest", buyQuantity: 1 }];
                    await game.user.setFlag("sr5-marketplace", "basket", currentBasket);
                    await wait(100);

                    assert.equal(shouter.element.querySelector(".marketshouter-search")?.value, "ares", "Search query must persist across badge updates");
                    assert.isTrue(shouter.element.querySelector(".marketshouter-container")?.classList.contains("is-expanded"), "Expanded state must persist");
                });
            });

            describe("Foundry v14 renderTemplate Compatibility", () => {
                it("exposes SR5CreateActorApp on game.sr5marketplace.api without bare global renderTemplate dependency", () => {
                    assert.isFunction(foundry.applications?.handlebars?.renderTemplate, "Namespaced renderTemplate must exist");
                    assert.isFunction(game.sr5marketplace?.api?.SR5CreateActorApp, "SR5CreateActorApp must be exposed on API");
                });
            });
        },
        { displayName: "SR5 Marketplace: MarketShouter & Compatibility" }
    );
}
